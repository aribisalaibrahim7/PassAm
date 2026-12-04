import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";
import { generateStudyPlanIcs } from "@/lib/calendar/ics";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") ?? "ics";
  if (format !== "ics") {
    return apiError(400, "VALIDATION_ERROR", "Only format=ics is currently supported on this endpoint.");
  }

  const { id } = await context.params;
  const { supabase, user } = auth.session;

  const { data: plan } = await supabase
    .from("study_plans")
    .select("id, title")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!plan) {
    return apiError(404, "NOT_FOUND", "Study plan not found.");
  }

  const { data: sessions } = await supabase
    .from("study_sessions")
    .select("id, title, session_type, starts_at, ends_at, notes")
    .eq("plan_id", id)
    .order("starts_at", { ascending: true });

  const icsText = generateStudyPlanIcs(
    plan.title,
    (sessions ?? []).map((s) => ({
      id: s.id,
      title: s.title,
      sessionType: s.session_type,
      startsAt: s.starts_at,
      endsAt: s.ends_at,
      notes: s.notes,
    }))
  );

  const safeFileName = plan.title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 50) || "passam_plan";

  return new NextResponse(icsText, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeFileName}.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
