import type { QuestionDifficulty, TopicMasteryRecord } from "@/types/database";

export interface TopicResultSignal {
  topic_key: string;
  topic_title: string;
  course_title: string;
  syllabus_topic_id?: string | null;
  topic_id?: string | null;
  correct: boolean;
  confidence?: number; // 1..5
  misconception_note?: string;
}

export function recommendNextDifficulty(
  masteryScore: number,
  fallback: QuestionDifficulty = "medium"
): QuestionDifficulty {
  if (!Number.isFinite(masteryScore)) return fallback;
  if (masteryScore < 50) return "easy";
  if (masteryScore < 80) return "medium";
  return "hard";
}

export function updateTopicMasteryRecord(
  existing: TopicMasteryRecord | null,
  signals: TopicResultSignal[],
  nowIso = new Date().toISOString()
): TopicMasteryRecord {
  const first = signals[0];
  const base: TopicMasteryRecord = existing ?? {
    topic_key: first.topic_key,
    syllabus_topic_id: first.syllabus_topic_id ?? null,
    topic_id: first.topic_id ?? null,
    topic_title: first.topic_title,
    course_title: first.course_title,
    mastery_score: 0,
    attempts_count: 0,
    correct_count: 0,
    evidence_sessions: 0,
    avg_confidence: 0,
    current_difficulty: "medium",
    is_mastered: false,
    misconceptions: [],
    last_assessed_at: null,
  };

  const sessionAttempts = signals.length;
  const sessionCorrect = signals.filter((s) => s.correct).length;
  const sessionAccuracy =
    sessionAttempts > 0 ? Math.round((sessionCorrect / sessionAttempts) * 100) : 0;

  const confidenceSignals = signals
    .map((s) => s.confidence)
    .filter((c): c is number => typeof c === "number" && c >= 1 && c <= 5);

  const sessionAvgConfidence =
    confidenceSignals.length > 0
      ? confidenceSignals.reduce((a, b) => a + b, 0) / confidenceSignals.length
      : base.avg_confidence || 3;

  const nextAttempts = base.attempts_count + sessionAttempts;
  const nextCorrect = base.correct_count + sessionCorrect;
  const nextSessions = base.evidence_sessions + 1;

  // Weight recent session strongly (55%) while keeping cumulative history (45%)
  const cumulativeAccuracy = nextAttempts > 0 ? (nextCorrect / nextAttempts) * 100 : 0;
  const blended =
    base.evidence_sessions === 0
      ? sessionAccuracy
      : Math.round(base.mastery_score * 0.4 + sessionAccuracy * 0.45 + cumulativeAccuracy * 0.15);

  // Calibrate slight penalty for high-confidence wrong answers (overconfidence gap)
  const overconfidentMisses = signals.filter(
    (s) => !s.correct && (s.confidence ?? 0) >= 4
  ).length;
  const adjustedScore = Math.max(0, Math.min(100, blended - overconfidentMisses * 3));

  const nextConfidence =
    base.avg_confidence > 0
      ? Math.round((base.avg_confidence * 0.6 + sessionAvgConfidence * 0.4) * 100) / 100
      : Math.round(sessionAvgConfidence * 100) / 100;

  const newNotes = signals
    .map((s) => s.misconception_note?.trim())
    .filter((n): n is string => Boolean(n));
  const mergedMisconceptions = Array.from(
    new Set([...newNotes, ...base.misconceptions])
  ).slice(0, 8);

  // Mastery gating: requires at least 2 distinct assessment sessions AND >= 80% mastery
  const isMastered = nextSessions >= 2 && adjustedScore >= 80;

  return {
    ...base,
    topic_title: first.topic_title || base.topic_title,
    course_title: first.course_title || base.course_title,
    mastery_score: adjustedScore,
    attempts_count: nextAttempts,
    correct_count: nextCorrect,
    evidence_sessions: nextSessions,
    avg_confidence: nextConfidence,
    current_difficulty: recommendNextDifficulty(adjustedScore, base.current_difficulty),
    is_mastered: isMastered,
    misconceptions: mergedMisconceptions,
    last_assessed_at: nowIso,
  };
}

export function batchApplyMasterySignals(
  existingList: TopicMasteryRecord[],
  signals: TopicResultSignal[],
  nowIso = new Date().toISOString()
): TopicMasteryRecord[] {
  const byKey = new Map<string, TopicMasteryRecord>();
  for (const item of existingList) {
    byKey.set(item.topic_key, item);
  }

  const grouped = new Map<string, TopicResultSignal[]>();
  for (const sig of signals) {
    const arr = grouped.get(sig.topic_key) ?? [];
    arr.push(sig);
    grouped.set(sig.topic_key, arr);
  }

  for (const [key, group] of grouped.entries()) {
    const updated = updateTopicMasteryRecord(byKey.get(key) ?? null, group, nowIso);
    byKey.set(key, updated);
  }

  return Array.from(byKey.values());
}
