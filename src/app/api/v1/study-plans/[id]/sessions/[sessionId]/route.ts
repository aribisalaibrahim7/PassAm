import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { patchStudySessionSchema } from "@/lib/validation/schemas";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string; sessionId: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id, sessionId } = await context.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = patchStudySessionSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const { data: session, error } = await supabase
    .from("study_sessions")
    .update(parsed.data)
    .eq("id", sessionId)
    .eq("plan_id", id)
    .eq("user_id", user.id)
    .select("*")
    .maybeSingle();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", error.message);
  }
  if (!session) {
    return apiError(404, "NOT_FOUND", "Study session not found.");
  }

  return NextResponse.json({ session });
}
