import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { generateDeterministicSchedule } from "@/lib/planner/scheduler";
import { loadUserTopicSignals } from "@/lib/planner/topic-signals";
import { createStudyPlanSchema } from "@/lib/validation/schemas";

export async function GET() {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;
  const { data: plans, error } = await supabase
    .from("study_plans")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load study plans.");
  }

  const planList = plans ?? [];
  let sessionsByPlan: Record<string, unknown[]> = {};
  if (planList.length > 0) {
    const planIds = planList.map((p) => p.id);
    const { data: sessions } = await supabase
      .from("study_sessions")
      .select("*")
      .in("plan_id", planIds)
      .order("starts_at", { ascending: true });

    sessionsByPlan = {};
    for (const s of sessions ?? []) {
      if (!sessionsByPlan[s.plan_id]) sessionsByPlan[s.plan_id] = [];
      sessionsByPlan[s.plan_id].push(s);
    }
  }

  return NextResponse.json({
    plans: planList.map((p) => ({
      ...p,
      sessions: sessionsByPlan[p.id] ?? [],
    })),
  });
}

export async function POST(req: Request) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = createStudyPlanSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const { title, track, exam_date, weekly_hours, subject_ids, syllabus_ids, free_slots } =
    parsed.data;

  const topics = await loadUserTopicSignals(supabase, user.id, track, subject_ids, syllabus_ids);
  const { sessions: draftSessions, rationale } = generateDeterministicSchedule({
    examDate: exam_date,
    weeklyHours: weekly_hours,
    freeSlots: free_slots,
    topics,
  });

  const { data: plan, error: planErr } = await supabase
    .from("study_plans")
    .insert({
      user_id: user.id,
      title,
      track,
      exam_date,
      weekly_hours,
      free_slots: free_slots ?? [],
      status: "active",
      rationale,
    })
    .select("*")
    .single();

  if (planErr || !plan) {
    return apiError(500, "INTERNAL_ERROR", planErr?.message ?? "Failed to create study plan.");
  }

  const rowsToInsert = draftSessions.map((s) => ({
    plan_id: plan.id,
    user_id: user.id,
    subject_id: s.subjectId,
    topic_id: s.topicId,
    title: s.title,
    session_type: s.sessionType,
    starts_at: s.startsAt,
    ends_at: s.endsAt,
    status: "scheduled",
    notes: s.notes,
  }));

  const { data: insertedSessions, error: sessErr } = await supabase
    .from("study_sessions")
    .insert(rowsToInsert)
    .select("*")
    .order("starts_at", { ascending: true });

  if (sessErr) {
    return apiError(500, "INTERNAL_ERROR", sessErr.message);
  }

  return NextResponse.json(
    { plan, sessions: insertedSessions ?? [] },
    { status: 201 }
  );
}
