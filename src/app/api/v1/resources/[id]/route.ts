import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { data, error } = await auth.session.supabase
    .from("resources")
    .select("*")
    .eq("id", id)
    .eq("is_published", true)
    .maybeSingle();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to fetch resource.");
  }
  if (!data) {
    return apiError(404, "NOT_FOUND", "Resource not found.");
  }

  return NextResponse.json({ resource: data });
}
