import type { SupabaseClient } from "@supabase/supabase-js";
import type { TopicSignal } from "./scheduler";
import type { UserTrack } from "@/types/database";

/**
 * Loads curriculum topics and merges them with the student's SQL `topic_performance`
 * analytics so the deterministic scheduler prioritizes weak or unattempted topics.
 */
export async function loadUserTopicSignals(
  supabase: SupabaseClient,
  userId: string,
  track: UserTrack,
  subjectIds?: string[]
): Promise<TopicSignal[]> {
  let subjectsQuery = supabase
    .from("subjects")
    .select("id, title, track")
    .eq("is_published", true)
    .in("track", [track, "both"]);

  if (subjectIds && subjectIds.length > 0) {
    subjectsQuery = subjectsQuery.in("id", subjectIds);
  }

  const [{ data: subjects }, { data: perfRows }] = await Promise.all([
    subjectsQuery,
    supabase.from("topic_performance").select("*").eq("user_id", userId),
  ]);

  const perfByTopicId = new Map<
    string,
    { accuracy_pct: number; attempts_count: number }
  >();
  for (const row of perfRows ?? []) {
    if (row.topic_id) {
      perfByTopicId.set(row.topic_id, {
        accuracy_pct: row.accuracy_pct ?? 0,
        attempts_count: row.attempts_count ?? 0,
      });
    }
  }

  const signals: TopicSignal[] = [];
  if (subjects && subjects.length > 0) {
    const subIds = subjects.map((s) => s.id);
    const subjectTitleById = new Map(subjects.map((s) => [s.id, s.title]));

    const { data: topics } = await supabase
      .from("topics")
      .select("id, subject_id, title")
      .in("subject_id", subIds)
      .order("position", { ascending: true });

    for (const t of topics ?? []) {
      const perf = perfByTopicId.get(t.id);
      signals.push({
        subjectId: t.subject_id,
        subjectTitle: subjectTitleById.get(t.subject_id) ?? "Course",
        topicId: t.id,
        topicTitle: t.title,
        accuracyPct: perf ? perf.accuracy_pct : null,
        attemptsCount: perf ? perf.attempts_count : 0,
      });
    }
  }

  // Fallback to performance rows if no published curriculum topics match yet
  if (signals.length === 0 && perfRows && perfRows.length > 0) {
    for (const row of perfRows) {
      signals.push({
        subjectId: row.subject_id,
        subjectTitle: row.subject_title || "General",
        topicId: row.topic_id,
        topicTitle: row.topic_title || "Revision",
        accuracyPct: row.accuracy_pct ?? 0,
        attemptsCount: row.attempts_count ?? 0,
      });
    }
  }

  return signals;
}
