import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

export async function GET() {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;

  const [
    { data: attempts, error: attErr },
    { data: topics },
    { data: masteryRows },
    { data: syllabusDocs },
    { data: revisionRows },
    { data: profile },
  ] = await Promise.all([
    supabase
      .from("quiz_attempts")
      .select("id, score, total, total_questions, percentage, type, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("topic_performance").select("*").eq("user_id", user.id),
    supabase.from("topic_mastery").select("*").eq("user_id", user.id),
    supabase.from("syllabus_documents").select("id").eq("user_id", user.id),
    supabase.from("revision_queue").select("id, due_at").eq("user_id", user.id),
    supabase
      .from("profiles")
      .select("study_streak, cards_mastered")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  if (attErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load analytics summary.");
  }

  const rows = attempts ?? [];
  const totalAttempts = rows.length;
  const averageAccuracy =
    totalAttempts > 0
      ? Math.round(
          rows.reduce((sum, r) => sum + (typeof r.percentage === "number" ? r.percentage : 0), 0) /
            totalAttempts
        )
      : (masteryRows ?? []).length > 0
        ? Math.round(
            (masteryRows ?? []).reduce((sum, m) => sum + Number(m.mastery_score ?? 0), 0) /
              (masteryRows ?? []).length
          )
        : 0;

  // Standardized weak-topic threshold across API & UI: < 70%
  const weakFromPerf = (topics ?? []).filter((t) => (t.accuracy_pct ?? 0) < 70).length;
  const weakFromMastery = (masteryRows ?? []).filter((m) => Number(m.mastery_score ?? 0) < 70).length;
  const weakTopicsCount = (topics ?? []).length > 0 ? weakFromPerf : weakFromMastery;

  let totalTopicsCount = 0;
  let completedTopicsCount = 0;
  const sylIds = (syllabusDocs ?? []).map((d) => d.id);
  if (sylIds.length > 0) {
    const { data: sylTopics } = await supabase
      .from("syllabus_topics")
      .select("is_completed")
      .in("syllabus_id", sylIds);
    totalTopicsCount = (sylTopics ?? []).length;
    completedTopicsCount = (sylTopics ?? []).filter((t) => t.is_completed).length;
  }

  const syllabusCoveragePct =
    totalTopicsCount > 0 ? Math.round((completedTopicsCount / totalTopicsCount) * 100) : 0;
  const masteredTopicsCount = (masteryRows ?? []).filter((m) => Boolean(m.is_mastered)).length;
  const nowMs = Date.now();
  const dueRevisionCount = (revisionRows ?? []).filter((r) => {
    const dueMs = Date.parse(String(r.due_at ?? ""));
    return !Number.isFinite(dueMs) || dueMs <= nowMs;
  }).length;

  const modeCounts: Record<string, { count: number; totalPct: number }> = {
    diagnostic: { count: 0, totalPct: 0 },
    practice: { count: 0, totalPct: 0 },
    exam: { count: 0, totalPct: 0 },
  };
  for (const r of rows) {
    const rawType = String(r.type ?? "").toLowerCase();
    const mKey = rawType.includes("diag")
      ? "diagnostic"
      : rawType.includes("exam")
        ? "exam"
        : "practice";
    modeCounts[mKey].count += 1;
    modeCounts[mKey].totalPct += typeof r.percentage === "number" ? r.percentage : 0;
  }

  const modeBreakdown = (["diagnostic", "practice", "exam"] as const).map((mode) => ({
    mode,
    count: modeCounts[mode].count,
    avgPct:
      modeCounts[mode].count > 0
        ? Math.round(modeCounts[mode].totalPct / modeCounts[mode].count)
        : 0,
  }));

  return NextResponse.json({
    summary: {
      totalAttempts,
      averageAccuracy,
      studyStreak: profile?.study_streak ?? user.user_metadata?.study_streak ?? 0,
      cardsMastered: profile?.cards_mastered ?? user.user_metadata?.cards_mastered ?? 0,
      weakTopicsCount,
      syllabusCoveragePct,
      masteredTopicsCount,
      totalTopicsCount,
      dueRevisionCount,
      modeBreakdown,
    },
  });
}

