import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

/**
 * Returns a versioned offline pack for IndexedDB storage.
 * Exam-mode packs intentionally omit `question_keys` so answers remain server-authoritative.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { supabase } = auth.session;

  const { data: quiz, error: quizErr } = await supabase
    .from("quizzes")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (quizErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to build offline pack.");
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
    return apiError(500, "INTERNAL_ERROR", "Failed to load questions for offline pack.");
  }

  let keysByQuestion: Record<string, { correct_option: number | null; sample_answer: string | null; explanation: string }> = {};
  if (quiz.mode === "practice" && questions && questions.length > 0) {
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

  return NextResponse.json({
    pack: {
      quizId: quiz.id,
      subjectId: quiz.subject_id,
      version: quiz.version,
      downloadedAt: new Date().toISOString(),
      quiz,
      questions: (questions ?? []).map((q) => ({
        ...q,
        key: quiz.mode === "practice" ? keysByQuestion[q.id] ?? null : null,
      })),
    },
  });
}
