import type { StudySessionRow, TopicMasteryRecord } from "@/types/database";

export interface ReplanSummary {
  updatedSessions: Array<{
    id: string;
    title: string;
    session_type: "study" | "quiz_checkpoint" | "weak_topic_revisit";
    starts_at: string;
    ends_at: string;
    status: "scheduled" | "rescheduled";
    notes: string;
  }>;
  skippedRecoveredCount: number;
  prioritizedTopics: string[];
  rationale: string;
}

export function buildReplannedSessions(params: {
  sessions: StudySessionRow[];
  mastery: TopicMasteryRecord[];
  weeklyHours: number;
  now?: Date;
}): ReplanSummary {
  const now = params.now ?? new Date();
  const weakTopics = [...params.mastery]
    .filter((m) => m.mastery_score < 65)
    .sort((a, b) => a.mastery_score - b.mastery_score)
    .map((m) => m.topic_title);

  const skipped = params.sessions.filter((s) => s.status === "skipped");
  const maxSessionsToCreate = Math.min(6, Math.max(2, Math.floor(params.weeklyHours / 2)));

  const targets: string[] = [];
  for (const w of weakTopics) {
    if (!targets.includes(w)) targets.push(w);
  }
  for (const sk of skipped) {
    if (!targets.includes(sk.title)) targets.push(sk.title);
  }
  if (targets.length === 0) {
    targets.push("Active Syllabus Review");
  }

  const updatedSessions: ReplanSummary["updatedSessions"] = [];
  const startBase = new Date(now.getTime() + 86_400_000); // Tomorrow
  startBase.setHours(18, 0, 0, 0);

  for (let i = 0; i < Math.min(targets.length, maxSessionsToCreate); i += 1) {
    const slotStart = new Date(startBase.getTime() + i * 86_400_000);
    const slotEnd = new Date(slotStart.getTime() + 60 * 60_000);
    const topicTitle = targets[i];
    const isWeak = weakTopics.includes(topicTitle);

    updatedSessions.push({
      id: skipped[i]?.id ?? crypto.randomUUID(),
      title: isWeak ? `Weak-Topic Revisit: ${topicTitle}` : `Catch-up Session: ${topicTitle}`,
      session_type: isWeak ? "weak_topic_revisit" : "study",
      starts_at: slotStart.toISOString(),
      ends_at: slotEnd.toISOString(),
      status: skipped[i] ? "rescheduled" : "scheduled",
      notes: isWeak
        ? "Automatically prioritized due to < 65% mastery score."
        : "Rescheduled automatically after missed study block.",
    });
  }

  return {
    updatedSessions,
    skippedRecoveredCount: skipped.length,
    prioritizedTopics: targets.slice(0, maxSessionsToCreate),
    rationale: `Replanned ${updatedSessions.length} session(s) prioritizing ${weakTopics.length} weak topic(s) and ${skipped.length} missed session(s).`,
  };
}
