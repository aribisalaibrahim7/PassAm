import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { checkRateLimit, getClientRateKey } from "@/lib/api/rate-limit";
import { enforceDailyAiQuota } from "@/lib/ai/guardrails";
import { generateAdaptiveAssessment } from "@/lib/assessments/generator";
import { storeExamSession } from "@/lib/assessments/exam-vault";
import { generateAdaptiveAssessmentSchema } from "@/lib/validation/schemas";

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;
  const rate = checkRateLimit(
    getClientRateKey(req, user?.id ?? null, "v1-exam-gen"),
    8,
    60_000
  );
  if (!rate.allowed) return rate.response;

  const quota = await enforceDailyAiQuota(supabase, user?.id ?? null);
  if (!quota.ok) return quota.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = generateAdaptiveAssessmentSchema.safeParse({
    ...(typeof body === "object" && body !== null ? body : {}),
    mode: "exam",
  });
  if (!parsed.success) return handleZodError(parsed.error);

  try {
    const assessment = await generateAdaptiveAssessment({
      mode: "exam",
      courseTitle: parsed.data.course_title,
      topicTitles: parsed.data.topic_titles,
      studentCategory: parsed.data.student_category,
      questionCount: parsed.data.question_count,
      objectivePct: parsed.data.objective_pct,
      durationMinutes: parsed.data.duration_minutes,
      difficulty: parsed.data.difficulty,
      targetExam: parsed.data.target_exam,
    });

    const examToken = crypto.randomUUID();
    storeExamSession(examToken, {
      userId: user?.id ?? "demo",
      createdAt: Date.now(),
      questions: assessment.questions,
    });

    // Strict Exam Mode answer-key isolation: omit correct_option, sample_answer, rubric_points, explanation, and hint
    return NextResponse.json({
      examToken,
      title: assessment.title,
      mode: "exam",
      sourceLabel: assessment.sourceLabel,
      durationSeconds: assessment.durationSeconds,
      provider: assessment.provider,
      questions: assessment.questions.map((q) => ({
        id: q.id,
        position: q.position,
        topic_title: q.topic_title,
        type: q.type,
        difficulty: q.difficulty,
        prompt: q.prompt,
        options: q.options,
      })),
    });
  } catch (err) {
    console.error("Exam generation error:", err);
    return apiError(500, "INTERNAL_ERROR", "Failed to generate exam simulation.");
  }
}
