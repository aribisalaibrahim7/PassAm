import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { generateAdaptiveRecommendations } from "@/lib/adaptive/recommendation-engine";
import { isRevisionItemDue } from "@/lib/adaptive/revision-engine";
import {
  calculateRequiredFutureGpa,
  computeExamReadiness,
  evaluateDegreeClassification,
} from "@/lib/goals/cgpa-calculator";
import { getGradingProfileForInstitution } from "@/lib/institutions/directory";
import type {
  RevisionScheduleItem,
  StudentCategory,
  SyllabusDocumentRecord,
  SyllabusTopicRecord,
  TopicMasteryRecord,
} from "@/types/database";

export async function GET(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user, isDemo } = auth.session;
  if (isDemo || !user) {
    return NextResponse.json({
      isDemo: true,
      recommendations: [],
      dueRevisionCount: 0,
      mastery: [],
      syllabiCount: 0,
    });
  }

  let studentCategory: StudentCategory = "university";
  let institutionId: string | null = null;
  let currentGpa = 0;
  let targetGpa = 0;
  let completedCredits = 0;
  let remainingCredits = 30;
  let examDate = "";
  let syllabi: SyllabusDocumentRecord[] = [];
  let mastery: TopicMasteryRecord[] = [];
  let revisionItems: RevisionScheduleItem[] = [];

  try {
    const [profileRes, sylRes, topRes, masteryRes, revRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("syllabus_documents")
        .select("*")
        .eq("user_id", user.id)
        .neq("approval_status", "archived"),
      supabase
        .from("syllabus_topics")
        .select("*")
        .eq("user_id", user.id)
        .order("position", { ascending: true }),
      supabase.from("topic_mastery").select("*").eq("user_id", user.id),
      supabase.from("revision_schedule").select("*").eq("user_id", user.id),
    ]);

    if (profileRes.data) {
      studentCategory = (profileRes.data.student_category ?? "university") as StudentCategory;
      institutionId = profileRes.data.institution_id ?? null;
      currentGpa = Number(profileRes.data.current_gpa ?? 0) || 0;
      targetGpa = Number(profileRes.data.target_gpa ?? 0) || 0;
      completedCredits = Number(profileRes.data.completed_credits ?? 0) || 0;
      remainingCredits = Number(profileRes.data.remaining_credits ?? 30) || 30;
      examDate = String(profileRes.data.exam_date ?? "");
    }

    const topicsBySyl = new Map<string, SyllabusTopicRecord[]>();
    for (const t of topRes.data ?? []) {
      const sid = String(t.syllabus_id);
      const list = topicsBySyl.get(sid) ?? [];
      list.push(t as SyllabusTopicRecord);
      topicsBySyl.set(sid, list);
    }

    syllabi = (sylRes.data ?? []).map((d) => ({
      ...(d as SyllabusDocumentRecord),
      topics: topicsBySyl.get(String(d.id)) ?? [],
    }));
    mastery = (masteryRes.data ?? []) as TopicMasteryRecord[];
    revisionItems = (revRes.data ?? []) as RevisionScheduleItem[];
  } catch {
    // Graceful defaults if migration hasn't run yet
  }

  const now = new Date();
  const dueRevisionCount = revisionItems.filter((item) =>
    isRevisionItemDue(item, now)
  ).length;

  const recommendations = generateAdaptiveRecommendations({
    syllabi,
    mastery,
    revisionQueue: revisionItems,
    examDate,
    studentCategory,
    now,
  });

  const gradingProfile = getGradingProfileForInstitution(institutionId, studentCategory);
  const cgpaTrajectory =
    studentCategory === "secondary" || studentCategory === "external_exam"
      ? null
      : {
          ...calculateRequiredFutureGpa({
            currentCgpa: currentGpa,
            targetCgpa: targetGpa,
            completedCredits,
            remainingCredits,
            maxScale: gradingProfile.max_scale,
          }),
          currentStanding: evaluateDegreeClassification(
            currentGpa,
            gradingProfile.classifications
          ),
          gradingProfileName: gradingProfile.name,
        };

  const totalTopics = syllabi.reduce((acc, s) => acc + (s.topics?.length ?? 0), 0);
  const completedTopics = syllabi.reduce(
    (acc, s) => acc + (s.topics?.filter((t) => t.is_completed).length ?? 0),
    0
  );
  const syllabusCoveragePct =
    totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;
  const avgMastery =
    mastery.length > 0
      ? Math.round(
          mastery.reduce((acc, m) => acc + m.mastery_score, 0) / mastery.length
        )
      : 0;
  const masteredTopicsCount = mastery.filter((m) => m.is_mastered).length;

  const examReadiness = computeExamReadiness({
    avgAccuracyPct: avgMastery,
    syllabusCoveragePct,
    masteredTopicsCount,
    totalTopicsCount: Math.max(totalTopics, mastery.length),
  });

  return NextResponse.json({
    isDemo: false,
    studentCategory,
    syllabiCount: syllabi.length,
    approvedSyllabiCount: syllabi.filter((s) => s.approval_status === "approved").length,
    syllabusCoveragePct,
    dueRevisionCount,
    masteredTopicsCount,
    totalTrackedTopics: mastery.length,
    cgpaTrajectory,
    examReadiness,
    recommendations,
    mastery,
  });
}
