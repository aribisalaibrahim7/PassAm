import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";

const patchGoalSchema = z.object({
  target_value: z.string().trim().min(1).max(40).optional(),
  current_value: z.string().trim().max(40).optional(),
  completed_credits: z.number().min(0).max(500).optional(),
  remaining_credits: z.number().min(0).max(500).optional(),
  exam_date: z.string().trim().max(20).optional(),
  weekly_hours: z.number().int().min(1).max(80).optional(),
  subject_targets: z.record(z.string(), z.string()).optional(),
  status: z.enum(["active", "achieved", "archived"]).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = patchGoalSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const { data, error } = await supabase
    .from("student_goals")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .maybeSingle();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", error.message);
  }
  if (!data) {
    return apiError(404, "NOT_FOUND", "Goal not found.");
  }

  return NextResponse.json({ goal: data });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { supabase, user } = auth.session;

  const { error } = await supabase
    .from("student_goals")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    return apiError(500, "INTERNAL_ERROR", error.message);
  }

  return NextResponse.json({ deleted: true });
}
