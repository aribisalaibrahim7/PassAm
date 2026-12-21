import type { SupabaseClient } from "@supabase/supabase-js";
import type { TopicSignal } from "./scheduler";
import type { UserTrack } from "@/types/database";

/**
 * Loads approved student curricula + published subjects and merges them with
 * `topic_performance` and `topic_mastery` so the deterministic scheduler
 * prioritizes weak or uncompleted topics.
 */
export async function loadUserTopicSignals(
  supabase: SupabaseClient,
  userId: string,
  track: UserTrack,
  subjectIds?: string[],
  syllabusIds?: string[]
): Promise<TopicSignal[]> {
  let subjectsQuery = supabase
    .from("subjects")
    .select("id, title, track")
    .eq("is_published", true)
    .in("track", [track, "both"]);

  if (subjectIds && subjectIds.length > 0) {
    subjectsQuery = subjectsQuery.in("id", subjectIds);
  }

  let syllabiQuery = supabase
    .from("syllabus_documents")
    .select("id, course_title, approval_status")
    .eq("user_id", userId)
    .eq("approval_status", "approved");

  if (syllabusIds && syllabusIds.length > 0) {
    syllabiQuery = syllabiQuery.in("id", syllabusIds);
  }

  const [{ data: subjects }, { data: perfRows }, { data: syllabi }, { data: masteryRows }] =
    await Promise.all([
      subjectsQuery,
      supabase.from("topic_performance").select("*").eq("user_id", userId),
      syllabiQuery,
      supabase.from("topic_mastery").select("*").eq("user_id", userId),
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

  const masteryByTitle = new Map<string, { score: number; attempts: number }>();
  for (const row of masteryRows ?? []) {
    if (row.topic_title) {
      masteryByTitle.set(String(row.topic_title).toLowerCase().trim(), {
        score: Number(row.mastery_score ?? 0),
        attempts: Number(row.attempts_count ?? 0),
      });
    }
  }

  const signals: TopicSignal[] = [];

  // 1. Prioritize student's approved custom syllabi topics
  if (syllabi && syllabi.length > 0) {
    const sylIds = syllabi.map((s) => s.id);
    const titleBySylId = new Map(syllabi.map((s) => [s.id, s.course_title]));

    const { data: sylTopics } = await supabase
      .from("syllabus_topics")
      .select("id, syllabus_id, title, is_completed")
      .in("syllabus_id", sylIds)
      .order("position", { ascending: true });

    for (const t of sylTopics ?? []) {
      if (t.is_completed) continue;
      const m = masteryByTitle.get(String(t.title).toLowerCase().trim());
      signals.push({
        subjectId: null,
        subjectTitle: titleBySylId.get(t.syllabus_id) ?? "Course",
        topicId: null,
        topicTitle: t.title,
        accuracyPct: m ? m.score : null,
        attemptsCount: m ? m.attempts : 0,
      });
    }
  }

  // 2. Include published subjects if explicitly selected or when no syllabus signals exist
  if (
    subjects &&
    subjects.length > 0 &&
    ((subjectIds && subjectIds.length > 0) || signals.length === 0)
  ) {
    const subIds = subjects.map((s) => s.id);
    const subjectTitleById = new Map(subjects.map((s) => [s.id, s.title]));

    const { data: topics } = await supabase
      .from("topics")
      .select("id, subject_id, title")
      .in("subject_id", subIds)
      .order("position", { ascending: true });

    for (const t of topics ?? []) {
      const perf = perfByTopicId.get(t.id);
      const m = masteryByTitle.get(String(t.title).toLowerCase().trim());
      signals.push({
        subjectId: t.subject_id,
        subjectTitle: subjectTitleById.get(t.subject_id) ?? "Course",
        topicId: t.id,
        topicTitle: t.title,
        accuracyPct: perf ? perf.accuracy_pct : m ? m.score : null,
        attemptsCount: perf ? perf.attempts_count : m ? m.attempts : 0,
      });
    }
  }

  // 3. Fallback to performance or mastery rows if no topics matched yet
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

  if (signals.length === 0 && masteryRows && masteryRows.length > 0) {
    for (const row of masteryRows) {
      signals.push({
        subjectId: null,
        subjectTitle: row.course_title || "General",
        topicId: null,
        topicTitle: row.topic_title || "Revision",
        accuracyPct: Number(row.mastery_score ?? 0),
        attemptsCount: Number(row.attempts_count ?? 0),
      });
    }
  }

  return signals;
}

