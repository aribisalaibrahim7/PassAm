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
  recoveredSkippedIds: string[];
  skippedRecoveredCount: number;
  prioritizedTopics: string[];
  rationale: string;
}

export function buildReplannedSessions(params: {
  sessions: StudySessionRow[];
  mastery: TopicMasteryRecord[];
  weeklyHours: number;
  syllabusTopicTitles?: string[];
  now?: Date;
}): ReplanSummary {
  const now = params.now ?? new Date();
  const weakTopics = [...params.mastery]
    .filter((m) => m.mastery_score < 70)
    .sort((a, b) => a.mastery_score - b.mastery_score)
    .map((m) => m.topic_title);

  const skipped = params.sessions.filter((s) => s.status === "skipped");
  const pendingScheduled = params.sessions.filter((s) => s.status === "scheduled");
  const maxSessionsToCreate = Math.min(8, Math.max(2, Math.floor(params.weeklyHours / 1.5)));

  const targets: string[] = [];
  const pushUnique = (label: string) => {
    const clean = label.trim();
    if (!clean) return;
    if (!targets.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      targets.push(clean);
    }
  };

  for (const w of weakTopics) pushUnique(w);
  for (const sk of skipped) pushUnique(sk.title.replace(/^(Catch-up Session|Weak-Topic Revisit):\s*/i, ""));
  for (const st of params.syllabusTopicTitles ?? []) pushUnique(st);
  for (const ps of pendingScheduled) pushUnique(ps.title);

  if (targets.length === 0) {
    targets.push("Active Syllabus Review");
  }

  const updatedSessions: ReplanSummary["updatedSessions"] = [];
  const startBase = new Date(now.getTime() + 86_400_000); // Tomorrow
  startBase.setHours(18, 0, 0, 0);

  const count = Math.min(targets.length, maxSessionsToCreate);
  for (let i = 0; i < count; i += 1) {
    const slotStart = new Date(startBase.getTime() + i * 86_400_000);
    const slotEnd = new Date(slotStart.getTime() + 60 * 60_000);
    const topicTitle = targets[i];
    const isWeak = weakTopics.some((w) => w.toLowerCase() === topicTitle.toLowerCase());
    const recoveredSkip = skipped[i];
    const isCheckpoint = !isWeak && i > 0 && (i + 1) % 3 === 0;

    updatedSessions.push({
      id: recoveredSkip?.id ?? crypto.randomUUID(),
      title: isWeak
        ? `Weak-Topic Revisit: ${topicTitle}`
        : recoveredSkip
          ? `Catch-up Session: ${topicTitle}`
          : topicTitle,
      session_type: isWeak ? "weak_topic_revisit" : isCheckpoint ? "quiz_checkpoint" : "study",
      starts_at: slotStart.toISOString(),
      ends_at: slotEnd.toISOString(),
      status: recoveredSkip ? "rescheduled" : "scheduled",
      notes: isWeak
        ? "Automatically prioritized due to < 70% mastery score."
        : recoveredSkip
          ? "Rescheduled automatically after missed study block."
          : isCheckpoint
            ? "Quiz checkpoint to verify topic retention."
            : "Scheduled from your active curriculum.",
    });
  }

  return {
    updatedSessions,
    recoveredSkippedIds: skipped.map((s) => s.id),
    skippedRecoveredCount: skipped.length,
    prioritizedTopics: targets.slice(0, count),
    rationale: `Replanned ${updatedSessions.length} session(s) cleanly without duplicates — prioritizing ${weakTopics.length} weak topic(s) (< 70%) and ${skipped.length} missed session(s).`,
  };
}

