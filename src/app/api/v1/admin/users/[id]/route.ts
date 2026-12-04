import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/api/auth";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { apiError, handleZodError } from "@/lib/api/errors";
import { adminPatchUserSchema } from "@/lib/validation/schemas";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = adminPatchUserSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  if (id === user.id && (parsed.data.role === "student" || parsed.data.is_active === false)) {
    return apiError(400, "VALIDATION_ERROR", "You cannot demote or deactivate your own admin account.");
  }

  const { data: updated, error } = await supabase
    .from("profiles")
    .update({
      ...parsed.data,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", error.message);
  }
  if (!updated) {
    return apiError(404, "NOT_FOUND", "User profile not found.");
  }

  await writeAdminAuditLog(supabase, {
    actorId: user.id,
    action: "user.updated",
    entity: "profile",
    entityId: id,
    details: parsed.data,
  });

  return NextResponse.json({ user: updated });
}
