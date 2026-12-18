import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { checkRateLimit, getClientRateKey } from "@/lib/api/rate-limit";
import { enforceDailyAiQuota } from "@/lib/ai/guardrails";
import { generateAdaptiveAssessment } from "@/lib/assessments/generator";
import { generateAdaptiveAssessmentSchema } from "@/lib/validation/schemas";

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;
  const rate = checkRateLimit(
    getClientRateKey(req, user?.id ?? null, "v1-diag-gen"),
    10,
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
    mode: "diagnostic",
    objective_pct: 100,
    theory_pct: 0,
  });
  if (!parsed.success) return handleZodError(parsed.error);

  try {
    const assessment = await generateAdaptiveAssessment({
      mode: "diagnostic",
      courseTitle: parsed.data.course_title,
      topicTitles: parsed.data.topic_titles,
      studentCategory: parsed.data.student_category,
      questionCount: parsed.data.question_count,
      objectivePct: 100,
      difficulty: "adaptive",
      targetExam: parsed.data.target_exam,
    });

    return NextResponse.json(assessment);
  } catch (err) {
    console.error("Diagnostic generation error:", err);
    return apiError(500, "INTERNAL_ERROR", "Failed to generate diagnostic assessment.");
  }
}
