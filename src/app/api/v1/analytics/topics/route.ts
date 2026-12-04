import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

export async function GET() {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;

  const [{ data: topics, error: topErr }, { data: daily, error: dayErr }] = await Promise.all([
    supabase
      .from("topic_performance")
      .select("*")
      .eq("user_id", user.id)
      .order("accuracy_pct", { ascending: true }),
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

  return NextResponse.json({
    topics: topics ?? [],
    dailyActivity: daily ?? [],
  });
}
