import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { checkRateLimit, getClientRateKey } from "@/lib/api/rate-limit";
import { enforceDailyAiQuota } from "@/lib/ai/guardrails";
import { generateStructuredWithFallback } from "@/lib/ai/provider";
import { generateQuizSchema } from "@/lib/validation/schemas";

const aiQuizDraftSchema = z.object({
  title: z.string(),
  questions: z.array(
    z.object({
      q: z.string(),
      type: z.enum(["objective", "theory"]),
      options: z.array(z.string()).max(5).nullable().optional(),
      answer: z.number().int().nullable().optional(),
      sampleAnswer: z.string().nullable().optional(),
      explanation: z.string(),
    })
  ),
});

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user, isDemo } = auth.session;
  const rate = checkRateLimit(getClientRateKey(req, user?.id ?? null, "v1-quiz-gen"), 10, 60_000);
  if (!rate.allowed) return rate.response;

  const quota = await enforceDailyAiQuota(supabase, user?.id ?? null);
  if (!quota.ok) return quota.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = generateQuizSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { topic, subject_id, topic_id, mode, format, count, save_draft } = parsed.data;
  const questionCount =
    format === "Test"
      ? Math.min(Math.max(count, 5), 10)
      : format === "Exam"
        ? Math.min(Math.max(count, 20), 60)
        : Math.min(Math.max(count, 5), 20);

  let formatInstruction = `Generate exactly ${questionCount} multiple-choice ('objective') questions on "${topic}".`;
  if (format === "Test") {
    formatInstruction = `Generate exactly ${questionCount} written short-answer ('theory') questions on "${topic}" with a clear sampleAnswer and null options/answer.`;
  } else if (format === "Exam") {
    const theoryCount = Math.round(questionCount * 0.4);
    const objCount = questionCount - theoryCount;
    formatInstruction = `Generate exactly ${questionCount} mixed questions on "${topic}": ${objCount} 'objective' and ${theoryCount} 'theory'.`;
  }

  try {
    const { object, provider } = await generateStructuredWithFallback({
      schema: aiQuizDraftSchema,
      prompt: `You are an expert Nigerian academic examiner (University & WAEC/NECO/JAMB level).
${formatInstruction}
Provide academic explanations for every question.`,
    });

    const normalizedQuestions = object.questions.map((item, idx) =>
      item.type === "objective"
        ? {
            position: idx,
            type: "objective" as const,
            prompt: item.q,
            options: item.options && item.options.length >= 2 ? item.options : ["Option A", "Option B"],
            correct_option: typeof item.answer === "number" ? item.answer : 0,
            sample_answer: null,
            explanation: item.explanation,
          }
        : {
            position: idx,
            type: "theory" as const,
            prompt: item.q,
            options: [],
            correct_option: null,
            sample_answer: item.sampleAnswer ?? "Review the explanation.",
            explanation: item.explanation,
          }
    );

    let savedQuizId: string | null = null;
    if (!isDemo && user && save_draft) {
      const { data: quizRow, error: quizErr } = await supabase
        .from("quizzes")
        .insert({
          title: object.title,
          subject_id: subject_id ?? null,
          topic_id: topic_id ?? null,
          mode,
          status: "draft",
          source: "ai",
          owner_id: user.id,
          duration_seconds: format === "Test" ? questionCount * 120 : null,
        })
        .select("id")
        .single();

      if (!quizErr && quizRow) {
        savedQuizId = quizRow.id;
        for (const q of normalizedQuestions) {
          const { data: qRow } = await supabase
            .from("questions")
            .insert({
              quiz_id: quizRow.id,
              topic_id: topic_id ?? null,
              type: q.type,
              prompt: q.prompt,
              options: q.options,
              position: q.position,
            })
            .select("id")
            .single();

          if (qRow) {
            await supabase.from("question_keys").insert({
              question_id: qRow.id,
              correct_option: q.correct_option,
              sample_answer: q.sample_answer,
              explanation: q.explanation,
            });
          }
        }
      }
    }

    return NextResponse.json(
      {
        provider,
        quiz_id: savedQuizId,
        mode,
        title: object.title,
        questions: normalizedQuestions.map((q) => ({
          position: q.position,
          type: q.type,
          prompt: q.prompt,
          options: q.options,
          ...(mode === "practice"
            ? {
                correct_option: q.correct_option,
                sample_answer: q.sample_answer,
                explanation: q.explanation,
              }
            : {}),
        })),
      },
      { status: savedQuizId ? 201 : 200 }
    );
  } catch (err) {
    console.error("v1 quiz generation error:", err);
    return apiError(500, "INTERNAL_ERROR", "Failed to generate quiz draft.");
  }
}
