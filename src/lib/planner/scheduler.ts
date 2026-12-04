export interface FreeSlot {
  /** 0 = Sunday .. 6 = Saturday */
  dayOfWeek: number;
  /** Hour in 24h local time (0..23) */
  startHour: number;
  /** Duration in minutes (30..240) */
  durationMinutes: number;
}

export interface TopicSignal {
  subjectId: string | null;
  subjectTitle: string;
  topicId: string | null;
  topicTitle: string;
  /** Null if the student has not attempted this topic yet */
  accuracyPct: number | null;
  attemptsCount: number;
}

export interface PlannedSessionDraft {
  subjectId: string | null;
  topicId: string | null;
  title: string;
  sessionType: "study" | "quiz_checkpoint" | "weak_topic_revisit";
  startsAt: string;
  endsAt: string;
  notes: string;
}

export interface ScheduleInput {
  startDate?: Date;
  examDate: string;
  weeklyHours: number;
  freeSlots?: FreeSlot[];
  topics: TopicSignal[];
  /** Offset from UTC in minutes. Defaults to +60 (Africa/Lagos, WAT). */
  tzOffsetMinutes?: number;
}

const DEFAULT_SLOTS: FreeSlot[] = [
  { dayOfWeek: 1, startHour: 18, durationMinutes: 60 }, // Mon 6pm
  { dayOfWeek: 3, startHour: 18, durationMinutes: 60 }, // Wed 6pm
  { dayOfWeek: 5, startHour: 17, durationMinutes: 60 }, // Fri 5pm
  { dayOfWeek: 6, startHour: 10, durationMinutes: 90 }, // Sat 10am
];

/**
 * Computes a deterministic priority score for a topic based on weakness and exam proximity.
 */
export function scoreTopicPriority(topic: TopicSignal, daysUntilExam: number): number {
  const weakness =
    topic.accuracyPct === null || topic.attemptsCount === 0
      ? 55
      : Math.max(10, 100 - topic.accuracyPct);
  const urgencyMultiplier = daysUntilExam <= 14 ? 1.4 : daysUntilExam <= 30 ? 1.2 : 1.0;
  return Math.round(weakness * urgencyMultiplier * 10) / 10;
}

/**
 * Deterministically schedules study blocks, spaced weak-topic revisits, and
 * weekly quiz checkpoints across the student's free slots.
 */
export function generateDeterministicSchedule(input: ScheduleInput): {
  sessions: PlannedSessionDraft[];
  rankedTopics: Array<TopicSignal & { priority: number }>;
  rationale: string;
} {
  const tzOffsetMinutes = input.tzOffsetMinutes ?? 60;
  const startBase = input.startDate ? new Date(input.startDate.getTime()) : new Date();
  const examTs = Date.parse(`${input.examDate}T23:59:59Z`);
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysUntilExam = Number.isFinite(examTs)
    ? Math.min(Math.max(Math.ceil((examTs - startBase.getTime()) / msPerDay), 1), 90)
    : 14;

  const horizonDays = Math.min(daysUntilExam, 14);
  const slots =
    input.freeSlots && input.freeSlots.length > 0 ? input.freeSlots : DEFAULT_SLOTS;

  const fallbackTopics: TopicSignal[] =
    input.topics.length > 0
      ? input.topics
      : [
          {
            subjectId: null,
            subjectTitle: "Core Revision",
            topicId: null,
            topicTitle: "Active Recall & Past Questions",
            accuracyPct: null,
            attemptsCount: 0,
          },
        ];

  const rankedTopics = [...fallbackTopics]
    .map((t) => ({
      ...t,
      priority: scoreTopicPriority(t, daysUntilExam),
    }))
    .sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      const subCmp = a.subjectTitle.localeCompare(b.subjectTitle);
      if (subCmp !== 0) return subCmp;
      return a.topicTitle.localeCompare(b.topicTitle);
    });

  // Build candidate concrete UTC timestamps matching local (WAT) slots
  const candidateOccurrences: Array<{ startsAt: Date; endsAt: Date }> = [];
  const localNow = new Date(startBase.getTime() + tzOffsetMinutes * 60_000);

  for (let d = 0; d < horizonDays; d++) {
    const localDay = new Date(
      Date.UTC(
        localNow.getUTCFullYear(),
        localNow.getUTCMonth(),
        localNow.getUTCDate() + d,
        0,
        0,
        0
      )
    );
    const dayOfWeek = localDay.getUTCDay();

    const matchingSlots = slots
      .filter((s) => s.dayOfWeek === dayOfWeek)
      .sort((a, b) => a.startHour - b.startHour);

    for (const slot of matchingSlots) {
      const startLocalMs =
        localDay.getTime() + slot.startHour * 3_600_000;
      const startUtc = new Date(startLocalMs - tzOffsetMinutes * 60_000);
      if (startUtc.getTime() <= startBase.getTime()) continue;
      if (Number.isFinite(examTs) && startUtc.getTime() > examTs) continue;

      const durationMs = Math.min(Math.max(slot.durationMinutes, 30), 240) * 60_000;
      candidateOccurrences.push({
        startsAt: startUtc,
        endsAt: new Date(startUtc.getTime() + durationMs),
      });
    }
  }

  // If user chose an exam date today/tomorrow with no matching weekday slot, create one today +2h
  if (candidateOccurrences.length === 0) {
    const fallbackStart = new Date(startBase.getTime() + 2 * 3_600_000);
    candidateOccurrences.push({
      startsAt: fallbackStart,
      endsAt: new Date(fallbackStart.getTime() + 60 * 60_000),
    });
  }

  const weeksInHorizon = Math.max(horizonDays / 7, 1);
  const targetMinutes = Math.max(input.weeklyHours, 1) * 60 * weeksInHorizon;

  const sessions: PlannedSessionDraft[] = [];
  let accumulatedMinutes = 0;
  let topicCursor = 0;

  // Build weighted topic ring so weaker topics appear more often
  const topicRing: typeof rankedTopics = [];
  rankedTopics.forEach((t, idx) => {
    const weightSlots = idx === 0 ? 3 : idx === 1 ? 2 : 1;
    for (let k = 0; k < weightSlots; k++) topicRing.push(t);
  });

  for (let i = 0; i < candidateOccurrences.length; i++) {
    if (accumulatedMinutes >= targetMinutes && sessions.length >= 2) break;

    const occ = candidateOccurrences[i];
    const durationMins = Math.round((occ.endsAt.getTime() - occ.startsAt.getTime()) / 60_000);
    accumulatedMinutes += durationMins;

    const isFinalSlot = i === candidateOccurrences.length - 1 || accumulatedMinutes >= targetMinutes;
    const isCheckpoint = isFinalSlot && sessions.length >= 1;
    const isWeakRevisit = !isCheckpoint && i > 0 && i % 3 === 2;

    if (isCheckpoint) {
      const top = rankedTopics[0];
      sessions.push({
        subjectId: top.subjectId,
        topicId: top.topicId,
        title: `Weekly Checkpoint Quiz: ${top.subjectTitle}`,
        sessionType: "quiz_checkpoint",
        startsAt: occ.startsAt.toISOString(),
        endsAt: occ.endsAt.toISOString(),
        notes: `Timed self-test covering ${rankedTopics.slice(0, 3).map((t) => t.topicTitle).join(", ")}.`,
      });
    } else if (isWeakRevisit) {
      const weakest = rankedTopics[0];
      sessions.push({
        subjectId: weakest.subjectId,
        topicId: weakest.topicId,
        title: `Spaced Revisit: ${weakest.topicTitle}`,
        sessionType: "weak_topic_revisit",
        startsAt: occ.startsAt.toISOString(),
        endsAt: occ.endsAt.toISOString(),
        notes:
          weakest.accuracyPct !== null
            ? `Prioritized revisit (current accuracy ${weakest.accuracyPct}%). Review notes and retry missed questions.`
            : `Spaced repetition pass for ${weakest.topicTitle}.`,
      });
    } else {
      const chosen = topicRing[topicCursor % topicRing.length];
      topicCursor += 1;
      sessions.push({
        subjectId: chosen.subjectId,
        topicId: chosen.topicId,
        title: `${chosen.subjectTitle}: ${chosen.topicTitle}`,
        sessionType: "study",
        startsAt: occ.startsAt.toISOString(),
        endsAt: occ.endsAt.toISOString(),
        notes:
          chosen.accuracyPct !== null
            ? `Focused study block (accuracy ${chosen.accuracyPct}% across ${chosen.attemptsCount} question(s)).`
            : `Initial deep-dive session for ${chosen.topicTitle}.`,
      });
    }
  }

  const rationale = buildDeterministicRationale(rankedTopics, input.weeklyHours, input.examDate, sessions.length);

  return { sessions, rankedTopics, rationale };
}

export function buildDeterministicRationale(
  rankedTopics: Array<TopicSignal & { priority: number }>,
  weeklyHours: number,
  examDate: string,
  sessionsCount: number
): string {
  const weakest = rankedTopics
    .slice(0, 2)
    .map((t) =>
      t.accuracyPct !== null ? `${t.topicTitle} (${t.accuracyPct}%)` : `${t.topicTitle} (unattempted)`
    )
    .join(" and ");

  return `Scheduled ${sessionsCount} study block(s) across ${weeklyHours}h/week leading up to ${examDate}. Highest priority was assigned to ${weakest || "your core syllabus topics"}, paired with spaced revisits and a checkpoint quiz.`;
}
