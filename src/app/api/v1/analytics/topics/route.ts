import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

export async function GET() {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;

  const [{ data: topics, error: topErr }, { data: masteryRows }, { data: daily, error: dayErr }] =
    await Promise.all([
      supabase
        .from("topic_performance")
        .select("*")
        .eq("user_id", user.id)
        .order("accuracy_pct", { ascending: true }),
      supabase.from("topic_mastery").select("*").eq("user_id", user.id),
      supabase
        .from("daily_activity")
        .select("*")
        .eq("user_id", user.id)
        .order("activity_day", { ascending: true })
        .limit(30),
    ]);

  if (topErr || dayErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load topic analytics.");
  }

  const merged = [...(topics ?? [])];
  const seenTitles = new Set(
    merged.map((t) => String(t.topic_title ?? "").toLowerCase().trim())
  );

  for (const m of masteryRows ?? []) {
    const key = String(m.topic_title ?? "").toLowerCase().trim();
    if (!key || seenTitles.has(key)) continue;
    seenTitles.add(key);
    merged.push({
      user_id: user.id,
      subject_id: null,
      subject_title: m.course_title || "Curriculum",
      topic_id: m.syllabus_topic_id ?? m.topic_id ?? `mastery-${m.topic_key}`,
      topic_title: m.topic_title,
      attempts_count: Number(m.attempts_count ?? 0),
      correct_count: Number(m.correct_count ?? 0),
      accuracy_pct: Number(m.mastery_score ?? 0),
      last_practiced_at: m.last_assessed_at ?? new Date().toISOString(),
    });
  }

  merged.sort((a, b) => (a.accuracy_pct ?? 0) - (b.accuracy_pct ?? 0));

  return NextResponse.json({
    topics: merged,
    dailyActivity: daily ?? [],
  });
}

