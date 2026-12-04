import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

export async function GET(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const track = searchParams.get("track");

  let query = auth.session.supabase
    .from("subjects")
    .select("*")
    .eq("is_published", true)
    .order("position", { ascending: true });

  if (track === "university" || track === "exam_prep") {
    query = query.in("track", [track, "both"]);
  }

  const { data, error } = await query;
  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load subjects.");
  }

  return NextResponse.json({ subjects: data ?? [] });
}
