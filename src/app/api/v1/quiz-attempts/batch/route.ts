import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { batchAttemptsSchema } from "@/lib/validation/schemas";

export async function POST(req: Request) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = batchAttemptsSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase } = auth.session;
  const results = [];

  for (const attempt of parsed.data.attempts) {
    const { data, error } = await supabase.rpc("submit_quiz_attempt", {
      p_client_attempt_id: attempt.client_attempt_id,
      p_quiz_id: attempt.quiz_id,
      p_started_at: attempt.started_at,
      p_submitted_at: attempt.submitted_at,
      p_answers: attempt.answers,
    });

    if (error) {
      results.push({
        client_attempt_id: attempt.client_attempt_id,
        status: "rejected" as const,
        error: error.message,
      });
    } else {
      results.push({
        client_attempt_id: attempt.client_attempt_id,
        status: data?.duplicate ? ("duplicate" as const) : ("created" as const),
        result: data,
      });
    }
  }

  return NextResponse.json({ results });
}
