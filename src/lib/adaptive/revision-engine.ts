import type { RevisionScheduleItem } from "@/types/database";

/**
 * Deterministic SM-2 spaced repetition scheduler.
 * Quality scale:
 *   0-2: Again / Hard miss (resets repetition counter, schedules 1 day)
 *   3: Hard recall (passes, modest growth)
 *   4: Good recall
 *   5: Easy recall
 */
export function computeNextRevision(
  item: RevisionScheduleItem,
  quality: number,
  now = new Date()
): RevisionScheduleItem {
  const q = Math.max(0, Math.min(5, Math.round(quality)));
  let ease = item.ease_factor || 2.5;
  let repetitions = item.repetitions || 0;
  let intervalDays = item.interval_days || 1;
  let missedCount = item.missed_count || 0;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
    missedCount += 1;
  } else {
    repetitions += 1;
    if (repetitions === 1) {
      intervalDays = 1;
    } else if (repetitions === 2) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * ease));
    }
  }

  ease = ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  ease = Math.max(1.3, Math.round(ease * 100) / 100);

  const dueDate = new Date(now.getTime() + intervalDays * 86_400_000);

  return {
    ...item,
    ease_factor: ease,
    interval_days: intervalDays,
    repetitions,
    missed_count: missedCount,
    due_at: dueDate.toISOString(),
    last_reviewed_at: now.toISOString(),
  };
}

export function isRevisionItemDue(
  item: RevisionScheduleItem,
  now = new Date()
): boolean {
  const dueMs = Date.parse(item.due_at);
  if (!Number.isFinite(dueMs)) return true;
  return dueMs <= now.getTime();
}

export function createMissedQuestionRevisionItem(params: {
  topic_key: string;
  title: string;
  front_text: string;
  back_text: string;
  now?: Date;
}): RevisionScheduleItem {
  const now = params.now ?? new Date();
  return {
    id: crypto.randomUUID(),
    item_type: "missed_question",
    topic_key: params.topic_key,
    title: params.title,
    front_text: params.front_text,
    back_text: params.back_text,
    ease_factor: 2.3,
    interval_days: 1,
    repetitions: 0,
    missed_count: 1,
    due_at: now.toISOString(),
    last_reviewed_at: null,
  };
}
