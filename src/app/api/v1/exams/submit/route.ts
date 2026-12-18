import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { getStoredExamSession } from "@/lib/assessments/exam-vault";

const submitExamSchema = z.object({
  examToken: z.string().uuid(),
  answers: z.array(
    z.object({
      questionId: z.string(),
      selectedOption: z.number().int().nullable().optional(),
      theoryAnswer: z.string().max(8000).optional(),
    })
  ),
});

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = submitExamSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const stored = getStoredExamSession(parsed.data.examToken);
  if (!stored) {
    return apiError(404, "NOT_FOUND", "Exam session expired or not found.");
  }

  const expectedOwner = auth.session.user?.id ?? "demo";
  if (stored.userId !== expectedOwner) {
    return apiError(403, "FORBIDDEN", "You cannot submit another user's exam.");
  }

  const answerById = new Map(
    parsed.data.answers.map((a) => [a.questionId, a])
  );

  let score = 0;
  const gradedQuestions = stored.questions.map((q) => {
    const ans = answerById.get(q.id);
    if (q.type === "objective") {
      const correct = ans?.selectedOption === q.correct_option;
      if (correct) score += 1;
      return {
        ...q,
        selectedOption: ans?.selectedOption ?? null,
        isCorrect: correct,
      };
    }

    const words = (ans?.theoryAnswer ?? "").trim().split(/\s+/).filter(Boolean);
    const provisional = words.length > 4;
    if (provisional) score += 1;
    return {
      ...q,
      theoryAnswer: ans?.theoryAnswer ?? "",
      isCorrect: provisional,
    };
  });

  const total = stored.questions.length;
  const percentage = total > 0 ? Math.round((score / total) * 100) : 0;

  return NextResponse.json({
    score,
    total,
    percentage,
    questions: gradedQuestions,
  });
}
