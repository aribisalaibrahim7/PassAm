import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

const uuidSchema = z.string().uuid();

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError(422, "VALIDATION_ERROR", "Attempt ID must be a valid UUID.");
  }

  const { supabase, user, role } = auth.session;

  let attemptQuery = supabase
    .from("quiz_attempts")
    .select("*")
    .eq("id", id);

  if (role !== "admin") {
    attemptQuery = attemptQuery.eq("user_id", user.id);
  }

  const { data: attempt, error: attemptErr } = await attemptQuery.maybeSingle();
  if (attemptErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load quiz attempt.");
  }
  if (!attempt) {
    return apiError(404, "NOT_FOUND", "Quiz attempt not found.");
  }

  const { data: answers, error: ansErr } = await supabase
    .from("attempt_answers")
    .select("*")
    .eq("attempt_id", id);

  if (ansErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load attempt answers.");
  }

  let questions: Array<{
    id: string;
    quiz_id: string;
    topic_id: string | null;
    type: string;
    prompt: string;
    options: unknown;
    difficulty: string;
    position: number;
  }> = [];

  if (attempt.quiz_id) {
    const { data: qRows } = await supabase
      .from("questions")
      .select("id, quiz_id, topic_id, type, prompt, options, difficulty, position")
      .eq("quiz_id", attempt.quiz_id)
      .order("position", { ascending: true });
    if (qRows) {
      questions = qRows;
    }
  }

  let keysByQuestion: Record<
    string,
    { correct_option: number | null; sample_answer: string | null; explanation: string }
  > = {};

  if (questions.length > 0) {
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

  const answerByQId = new Map(
    (answers ?? []).map((a) => [a.question_id as string, a])
  );

  const review = questions.map((q) => {
    const ans = answerByQId.get(q.id) ?? null;
    const key = keysByQuestion[q.id] ?? null;
    return {
      question_id: q.id,
      position: q.position,
      type: q.type,
      prompt: q.prompt,
      options: q.options,
      difficulty: q.difficulty,
      selected_option: ans?.selected_option ?? null,
      theory_answer: ans?.theory_answer ?? null,
      is_correct: ans?.is_correct ?? null,
      time_spent_ms: ans?.time_spent_ms ?? 0,
      ...(key ? { key } : {}),
    };
  });

  return NextResponse.json({
    attempt,
    answers: answers ?? [],
    review,
  });
}
