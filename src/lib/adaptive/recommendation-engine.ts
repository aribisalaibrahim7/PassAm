import type {
  LearningRecommendationRecord,
  RevisionScheduleItem,
  StudentCategory,
  SyllabusDocumentRecord,
  TopicMasteryRecord,
} from "@/types/database";
import { isRevisionItemDue } from "./revision-engine";

export function generateAdaptiveRecommendations(params: {
  syllabi: SyllabusDocumentRecord[];
  mastery: TopicMasteryRecord[];
  revisionQueue: RevisionScheduleItem[];
  examDate?: string;
  studentCategory?: StudentCategory;
  now?: Date;
}): LearningRecommendationRecord[] {
  const now = params.now ?? new Date();
  const recommendations: LearningRecommendationRecord[] = [];
  const masteryByKey = new Map<string, TopicMasteryRecord>();
  for (const m of params.mastery) {
    masteryByKey.set(m.topic_key, m);
  }

  // 1. Due spaced repetition items get top urgency
  const dueItems = params.revisionQueue.filter((item) => isRevisionItemDue(item, now));
  if (dueItems.length > 0) {
    recommendations.push({
      id: "rec-due-revision",
      topic_key: dueItems[0].topic_key,
      action_type: "spaced_revision",
      title: `Clear ${dueItems.length} due revision ${dueItems.length === 1 ? "item" : "items"}`,
      reason: `Spaced repetition keeps missed concepts fresh (${dueItems[0].title} is due now).`,
      priority: 100,
      estimated_minutes: Math.min(25, Math.max(5, dueItems.length * 4)),
      status: "pending",
    });
  }

  // 2. Weak assessed topics (< 65% mastery)
  const weakTopics = [...params.mastery]
    .filter((m) => m.attempts_count > 0 && m.mastery_score < 65)
    .sort((a, b) => a.mastery_score - b.mastery_score)
    .slice(0, 2);

  for (const weak of weakTopics) {
    recommendations.push({
      id: `rec-weak-${weak.topic_key}`,
      topic_key: weak.topic_key,
      action_type: weak.mastery_score < 45 ? "guided_lesson" : "practice_quiz",
      title:
        weak.mastery_score < 45
          ? `Review ${weak.topic_title} step by step`
          : `Practice ${weak.topic_title} (${weak.current_difficulty})`,
      reason: `${Math.round(weak.mastery_score)}% mastery across ${weak.evidence_sessions} session(s) — targeted reinforcement needed.`,
      priority: 92 - Math.round(weak.mastery_score * 0.2),
      estimated_minutes: 20,
      status: "pending",
    });
  }

  // 3. Approved syllabus without diagnostic baseline yet
  const approvedSyllabi = params.syllabi.filter((s) => s.approval_status === "approved");
  for (const syl of approvedSyllabi.slice(0, 2)) {
    const topics = syl.topics ?? [];
    const assessedCount = topics.filter((t) => {
      const m = masteryByKey.get(`syllabus:${syl.id}:${t.id}`);
      return m && m.attempts_count > 0;
    }).length;

    if (topics.length > 0 && assessedCount === 0) {
      recommendations.push({
        id: `rec-diag-${syl.id}`,
        topic_key: `syllabus:${syl.id}`,
        action_type: "practice_quiz",
        title: `Run Diagnostic Baseline for ${syl.course_code || syl.course_title}`,
        reason: `${topics.length} approved syllabus topics have no baseline score yet.`,
        priority: 86,
        estimated_minutes: 15,
        status: "pending",
      });
    } else if (topics.length > 0) {
      const unmastered = topics.find((t) => {
        const m = masteryByKey.get(`syllabus:${syl.id}:${t.id}`);
        return !m || !m.is_mastered;
      });
      if (unmastered) {
        recommendations.push({
          id: `rec-next-${unmastered.id}`,
          topic_key: `syllabus:${syl.id}:${unmastered.id}`,
          action_type: "practice_quiz",
          title: `Advance ${unmastered.title}`,
          reason: `Requires >= 80% across 2 sessions in ${syl.course_code || syl.course_title} to unlock full mastery.`,
          priority: 74,
          estimated_minutes: 20,
          status: "pending",
        });
      }
    }
  }

  // 4. Draft syllabus waiting verification
  const draftSyllabus = params.syllabi.find((s) => s.approval_status === "draft");
  if (draftSyllabus) {
    recommendations.push({
      id: `rec-approve-${draftSyllabus.id}`,
      topic_key: `syllabus:${draftSyllabus.id}`,
      action_type: "prerequisite_review",
      title: `Verify & approve ${draftSyllabus.course_code || draftSyllabus.course_title} outline`,
      reason: "Confirming your syllabus topics unlocks tailored notes, diagnostics, and exam simulations.",
      priority: 82,
      estimated_minutes: 5,
      status: "pending",
    });
  }

  // 5. Exam proximity timed mock
  if (params.examDate) {
    const daysLeft = Math.ceil((Date.parse(params.examDate) - now.getTime()) / 86_400_000);
    if (Number.isFinite(daysLeft) && daysLeft >= 0 && daysLeft <= 45) {
      recommendations.push({
        id: "rec-timed-exam",
        topic_key: "exam-simulation",
        action_type: "timed_exam",
        title: `Take a timed exam mock (${daysLeft} days left)`,
        reason: `Exam date is ${daysLeft} day(s) away — build pacing under timed conditions.`,
        priority: daysLeft <= 14 ? 95 : 78,
        estimated_minutes: 35,
        status: "pending",
      });
    }
  }

  // Fallback starter if user has no syllabi and no mastery history yet
  if (recommendations.length === 0) {
    const examLabel =
      params.studentCategory === "external_exam"
        ? "WAEC / JAMB syllabus"
        : params.studentCategory === "secondary"
          ? "class subject outline"
          : "first course syllabus";
    recommendations.push(
      {
        id: "rec-upload-syllabus",
        topic_key: "curriculum-onboarding",
        action_type: "prerequisite_review",
        title: `Upload or paste your ${examLabel}`,
        reason: "PassAm adapts diagnostics, notes, and revision queues directly to your approved syllabus.",
        priority: 90,
        estimated_minutes: 5,
        status: "pending",
      },
      {
        id: "rec-first-diagnostic",
        topic_key: "baseline-diagnostic",
        action_type: "practice_quiz",
        title: "Take a quick Diagnostic Quiz",
        reason: "Establishes your starting mastery level so study sessions target real gaps.",
        priority: 80,
        estimated_minutes: 10,
        status: "pending",
      }
    );
  }

  return recommendations
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 5);
}
