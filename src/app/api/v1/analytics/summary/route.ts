import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

export async function GET() {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;

  const [{ data: attempts, error: attErr }, { data: topics }, { data: profile }] = await Promise.all([
    supabase
      .from("quiz_attempts")
      .select("id, score, total, total_questions, percentage, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("topic_performance").select("*").eq("user_id", user.id),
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
      : 0;

  const weakTopicsCount = (topics ?? []).filter((t) => (t.accuracy_pct ?? 0) < 60).length;

  return NextResponse.json({
    summary: {
      totalAttempts,
      averageAccuracy,
      studyStreak: profile?.study_streak ?? user.user_metadata?.study_streak ?? 0,
      cardsMastered: profile?.cards_mastered ?? user.user_metadata?.cards_mastered ?? 0,
      weakTopicsCount,
    },
  });
}
