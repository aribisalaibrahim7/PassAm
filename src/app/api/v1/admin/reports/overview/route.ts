import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

export async function GET() {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  const { supabase } = auth.session;
  const today = new Date().toISOString().split("T")[0];

  const [
    { count: totalUsers, error: userErr },
    { count: totalAttempts },
    { count: publishedQuizzes },
    { data: aiUsageToday },
    { data: answerRows },
    { data: auditLogs },
  ] = await Promise.all([
    supabase.from("profiles").select("*", { count: "exact", head: true }),
    supabase.from("quiz_attempts").select("*", { count: "exact", head: true }),
    supabase.from("quizzes").select("*", { count: "exact", head: true }).eq("status", "published"),
    supabase.from("ai_usage").select("requests, tokens").eq("day", today),
    supabase
      .from("attempt_answers")
      .select("question_id, is_correct, questions(prompt)")
      .not("is_correct", "is", null)
      .limit(500),
    supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (userErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load admin overview report.");
  }

  // Compute hardest questions from recent answer logs
  const questionStats = new Map<
    string,
    { question_id: string; prompt: string; total: number; correct: number }
  >();
  for (const row of answerRows ?? []) {
    const qId = row.question_id as string;
    const qObj = Array.isArray(row.questions) ? row.questions[0] : row.questions;
    const prompt = (qObj as { prompt?: string } | null)?.prompt ?? "Question";
    const entry = questionStats.get(qId) ?? { question_id: qId, prompt, total: 0, correct: 0 };
    entry.total += 1;
    if (row.is_correct) entry.correct += 1;
    questionStats.set(qId, entry);
  }

  const hardestQuestions = [...questionStats.values()]
    .map((q) => ({
      ...q,
      accuracy_pct: q.total > 0 ? Math.round((q.correct / q.total) * 100) : 0,
    }))
    .sort((a, b) => a.accuracy_pct - b.accuracy_pct)
    .slice(0, 8);

  const aiRequestsToday = (aiUsageToday ?? []).reduce(
    (sum, r) => sum + (r.requests ?? 0),
    0
  );

  return NextResponse.json({
    overview: {
      totalUsers: totalUsers ?? 0,
      totalAttempts: totalAttempts ?? 0,
      publishedQuizzes: publishedQuizzes ?? 0,
      aiRequestsToday,
    },
    hardestQuestions,
    auditLogs: auditLogs ?? [],
  });
}
