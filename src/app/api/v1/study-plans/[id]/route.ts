import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";
import { generateDeterministicSchedule } from "@/lib/planner/scheduler";
import { loadUserTopicSignals } from "@/lib/planner/topic-signals";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { supabase, user } = auth.session;

  const { data: plan, error } = await supabase
    .from("study_plans")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) return apiError(500, "INTERNAL_ERROR", "Failed to load study plan.");
  if (!plan) return apiError(404, "NOT_FOUND", "Study plan not found.");

  const { data: sessions } = await supabase
    .from("study_sessions")
    .select("*")
    .eq("plan_id", id)
    .order("starts_at", { ascending: true });

  return NextResponse.json({ plan, sessions: sessions ?? [] });
}

/**
 * Re-plans upcoming scheduled sessions deterministically using the student's
 * latest weak-topic analytics and completed/skipped session history.
 */
export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { supabase, user } = auth.session;

  const { data: plan, error } = await supabase
    .from("study_plans")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) return apiError(500, "INTERNAL_ERROR", "Failed to load study plan.");
  if (!plan) return apiError(404, "NOT_FOUND", "Study plan not found.");

  // Remove uncompleted scheduled & skipped sessions before regenerating (keeps done sessions intact)
  await supabase
    .from("study_sessions")
    .delete()
    .eq("plan_id", id)
    .eq("user_id", user.id)
    .in("status", ["scheduled", "skipped"]);

  const topics = await loadUserTopicSignals(supabase, user.id, plan.track);
  const { sessions: draftSessions, rationale } = generateDeterministicSchedule({
    examDate: plan.exam_date,
    weeklyHours: Number(plan.weekly_hours),
    freeSlots: Array.isArray(plan.free_slots) ? plan.free_slots : [],
    topics,
  });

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

  await supabase.from("study_sessions").insert(rowsToInsert);
  const { data: updatedPlan } = await supabase
    .from("study_plans")
    .update({ rationale, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();

  const { data: sessions } = await supabase
    .from("study_sessions")
    .select("*")
    .eq("plan_id", id)
    .order("starts_at", { ascending: true });

  return NextResponse.json({ plan: updatedPlan ?? plan, sessions: sessions ?? [] });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { supabase, user } = auth.session;

  await supabase
    .from("study_sessions")
    .delete()
    .eq("plan_id", id)
    .eq("user_id", user.id);

  const { error } = await supabase
    .from("study_plans")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to delete study plan.");
  }

  return NextResponse.json({ deleted: true });
}

