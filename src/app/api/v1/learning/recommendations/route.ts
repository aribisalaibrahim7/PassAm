import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { generateAdaptiveRecommendations } from "@/lib/adaptive/recommendation-engine";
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
      recommendations: generateAdaptiveRecommendations({
        syllabi: [],
        mastery: [],
        revisionQueue: [],
        studentCategory: "university",
      }),
    });
  }

  let syllabi: SyllabusDocumentRecord[] = [];
  let mastery: TopicMasteryRecord[] = [];
  let revisionQueue: RevisionScheduleItem[] = [];
  let examDate = "";
  let studentCategory: StudentCategory = "university";

  try {
    const [sylRes, topRes, masteryRes, revRes, profileRes] = await Promise.all([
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
      supabase
        .from("profiles")
        .select("student_category, exam_date")
        .eq("id", user.id)
        .maybeSingle(),
    ]);

    const topicsBySyl = new Map<string, SyllabusTopicRecord[]>();
    for (const t of topRes.data ?? []) {
      const sid = String(t.syllabus_id);
      const arr = topicsBySyl.get(sid) ?? [];
      arr.push(t as SyllabusTopicRecord);
      topicsBySyl.set(sid, arr);
    }

    syllabi = (sylRes.data ?? []).map((doc) => ({
      ...(doc as SyllabusDocumentRecord),
      topics: topicsBySyl.get(String(doc.id)) ?? [],
    }));
    mastery = (masteryRes.data ?? []) as TopicMasteryRecord[];
    revisionQueue = (revRes.data ?? []) as RevisionScheduleItem[];

    if (profileRes.data) {
      if (typeof profileRes.data.exam_date === "string") {
        examDate = profileRes.data.exam_date;
      }
      if (typeof profileRes.data.student_category === "string") {
        studentCategory = profileRes.data.student_category as StudentCategory;
      }
    }
  } catch {
    // Use empty defaults if migration hasn't been applied
  }

  const recommendations = generateAdaptiveRecommendations({
    syllabi,
    mastery,
    revisionQueue,
    examDate,
    studentCategory,
  });

  return NextResponse.json({ recommendations });
}
