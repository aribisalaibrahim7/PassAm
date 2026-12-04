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
    .from("topics")
    .select("*")
    .eq("subject_id", id)
    .order("position", { ascending: true });

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load topics.");
  }

  return NextResponse.json({ topics: data ?? [] });
}
