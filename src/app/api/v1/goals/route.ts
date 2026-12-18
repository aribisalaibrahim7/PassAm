import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { createStudentGoalSchema } from "@/lib/validation/schemas";
import {
  calculateRequiredFutureGpa,
  evaluateDegreeClassification,
} from "@/lib/goals/cgpa-calculator";
import { getGradingProfileForInstitution } from "@/lib/institutions/directory";
import type { StudentCategory, StudentGoalRecord } from "@/types/database";

function buildTrajectoryPayload(
  goal: StudentGoalRecord,
  institutionId: string | null,
  category: StudentCategory
) {
  if (goal.goal_type !== "cgpa") {
    return null;
  }
  const grading = getGradingProfileForInstitution(institutionId, category);
  const trajectory = calculateRequiredFutureGpa({
    currentCgpa: Number(goal.current_value) || 0,
    targetCgpa: Number(goal.target_value) || 0,
    completedCredits: Number(goal.completed_credits) || 0,
    remainingCredits: Number(goal.remaining_credits) || 0,
    maxScale: grading.max_scale,
  });
  return {
    ...trajectory,
    currentStanding: evaluateDegreeClassification(
      trajectory.currentCgpa,
      grading.classifications
    ),
    targetStanding: evaluateDegreeClassification(
      trajectory.targetCgpa,
      grading.classifications
    ),
    gradingProfileName: grading.name,
  };
}

export async function GET() {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;
  const institutionId =
    typeof user.user_metadata?.institution_id === "string"
      ? user.user_metadata.institution_id
      : null;
  const category = (user.user_metadata?.student_category ??
    "university") as StudentCategory;

  try {
    const { data, error } = await supabase
      .from("student_goals")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });

    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") {
        return NextResponse.json({ goals: [], trajectory: null });
      }
      return apiError(500, "INTERNAL_ERROR", error.message);
    }

    const goals = (data ?? []) as StudentGoalRecord[];
    const activeCgpa = goals.find(
      (g) => g.status === "active" && g.goal_type === "cgpa"
    );

    return NextResponse.json({
      goals,
      trajectory: activeCgpa
        ? buildTrajectoryPayload(activeCgpa, institutionId, category)
        : null,
    });
  } catch {
    return apiError(500, "INTERNAL_ERROR", "Failed to load student goals.");
  }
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

  const parsed = createStudentGoalSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const payload = parsed.data;
  const institutionId =
    typeof user.user_metadata?.institution_id === "string"
      ? user.user_metadata.institution_id
      : null;

  try {
    // Archive existing active goals of the same type before inserting new active goal
    await supabase
      .from("student_goals")
      .update({ status: "archived", updated_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("goal_type", payload.goal_type)
      .eq("status", "active");

    const { data, error } = await supabase
      .from("student_goals")
      .insert({
        user_id: user.id,
        student_category: payload.student_category,
        goal_type: payload.goal_type,
        target_value: payload.target_value,
        current_value: payload.current_value,
        completed_credits: payload.completed_credits,
        remaining_credits: payload.remaining_credits,
        exam_date: payload.exam_date,
        weekly_hours: payload.weekly_hours,
        subject_targets: payload.subject_targets,
        assumptions: payload.assumptions,
        status: "active",
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") {
        const localGoal: StudentGoalRecord = {
          id: crypto.randomUUID(),
          ...payload,
          status: "active",
        };
        return NextResponse.json(
          {
            goal: localGoal,
            trajectory: buildTrajectoryPayload(
              localGoal,
              institutionId,
              payload.student_category
            ),
            pendingMigration: true,
          },
          { status: 201 }
        );
      }
      return apiError(500, "INTERNAL_ERROR", error.message);
    }

    const goal = data as StudentGoalRecord;
    return NextResponse.json(
      {
        goal,
        trajectory: buildTrajectoryPayload(
          goal,
          institutionId,
          payload.student_category
        ),
      },
      { status: 201 }
    );
  } catch {
    return apiError(500, "INTERNAL_ERROR", "Failed to save student goal.");
  }
}
