import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { supabase, user, role } = auth.session;

  const { data: quiz, error: quizErr } = await supabase
    .from("quizzes")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (quizErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load quiz.");
  }
  if (!quiz) {
    return apiError(404, "NOT_FOUND", "Quiz not found.");
  }

  const { data: questions, error: qErr } = await supabase
    .from("questions")
    .select("id, quiz_id, topic_id, type, prompt, options, difficulty, position")
    .eq("quiz_id", id)
    .order("position", { ascending: true });

  if (qErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load quiz questions.");
  }

  // Only include answer keys in practice mode (or for admin / private draft owner)
  const canRevealKeys =
    quiz.mode === "practice" || role === "admin" || (user && quiz.owner_id === user.id);

  let keysByQuestion: Record<string, { correct_option: number | null; sample_answer: string | null; explanation: string }> = {};
  if (canRevealKeys && questions && questions.length > 0) {
    const qIds = questions.map((q) => q.id);
    const { data: keys } = await supabase
      .from("question_keys")
      .select("question_id, correct_option, sample_answer, explanation")
      .in("question_id", qIds);
    if (keys) {
      keysByQuestion = Object.fromEntries(
        keys.map((k) => [
          k.question_id,
          {
            correct_option: k.correct_option,
            sample_answer: k.sample_answer,
            explanation: k.explanation,
          },
        ])
      );
    }
  }

  const formattedQuestions = (questions ?? []).map((q) => ({
    ...q,
    ...(canRevealKeys ? { key: keysByQuestion[q.id] ?? null } : {}),
  }));

  return NextResponse.json({ quiz, questions: formattedQuestions });
}
