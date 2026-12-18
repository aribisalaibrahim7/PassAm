import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { patchProfileExtendedSchema } from "@/lib/validation/schemas";

export async function GET() {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to fetch profile.");
  }

  if (profile) {
    return NextResponse.json({ profile });
  }

  // Fallback for users registered before profiles migration
  return NextResponse.json({
    profile: {
      id: user.id,
      email: user.email ?? "",
      full_name: user.user_metadata?.name ?? user.email?.split("@")[0] ?? "Student",
      track: user.user_metadata?.track === "exam_prep" ? "exam_prep" : "university",
      student_category: user.user_metadata?.student_category ?? "university",
      institution_id: user.user_metadata?.institution_id ?? null,
      programme_id: user.user_metadata?.programme_id ?? null,
      university: user.user_metadata?.university ?? "",
      class_level: user.user_metadata?.class_level ?? "",
      target_exam: user.user_metadata?.target_exam ?? "",
      academic_level: user.user_metadata?.academic_level ?? "",
      semester: user.user_metadata?.semester ?? "",
      gpa_scale: user.user_metadata?.gpa_scale ?? "5.0",
      current_gpa: user.user_metadata?.current_gpa ?? "0.00",
      target_gpa: user.user_metadata?.target_gpa ?? "0.00",
      completed_credits: Number(user.user_metadata?.completed_credits ?? 0),
      remaining_credits: Number(user.user_metadata?.remaining_credits ?? 30),
      target_standing: user.user_metadata?.target_standing ?? "",
      exam_date: user.user_metadata?.exam_date ?? "",
      exam_subjects: Array.isArray(user.user_metadata?.exam_subjects)
        ? user.user_metadata.exam_subjects
        : [],
      timezone: "Africa/Lagos",
      role: "student",
      low_data_mode: false,
      study_streak: user.user_metadata?.study_streak ?? 0,
      last_study_date: user.user_metadata?.last_study_date ?? "",
      cards_mastered: user.user_metadata?.cards_mastered ?? 0,
      survey_profile: user.user_metadata?.survey_profile ?? null,
      academic_goals: user.user_metadata?.academic_goals ?? null,
    },
  });
}

export async function PATCH(req: Request) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = patchProfileExtendedSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const updates = parsed.data;

  // Upsert into profiles table
  const { data: profile, error } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        email: user.email ?? "",
        ...updates,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (error) {
    return apiError(500, "INTERNAL_ERROR", error.message);
  }

  // Keep auth.user_metadata slimly synced for existing SSR server components
  await supabase.auth.updateUser({
    data: {
      ...(updates.full_name ? { name: updates.full_name } : {}),
      ...(updates.track ? { track: updates.track } : {}),
      ...(updates.student_category ? { student_category: updates.student_category } : {}),
      ...(updates.institution_id !== undefined ? { institution_id: updates.institution_id } : {}),
      ...(updates.programme_id !== undefined ? { programme_id: updates.programme_id } : {}),
      ...(updates.university !== undefined ? { university: updates.university } : {}),
      ...(updates.class_level !== undefined ? { class_level: updates.class_level } : {}),
      ...(updates.target_exam !== undefined ? { target_exam: updates.target_exam } : {}),
      ...(updates.academic_level !== undefined ? { academic_level: updates.academic_level } : {}),
      ...(updates.semester !== undefined ? { semester: updates.semester } : {}),
      ...(updates.gpa_scale ? { gpa_scale: updates.gpa_scale } : {}),
      ...(updates.current_gpa ? { current_gpa: updates.current_gpa } : {}),
      ...(updates.target_gpa ? { target_gpa: updates.target_gpa } : {}),
      ...(updates.completed_credits !== undefined
        ? { completed_credits: updates.completed_credits }
        : {}),
      ...(updates.remaining_credits !== undefined
        ? { remaining_credits: updates.remaining_credits }
        : {}),
      ...(updates.target_standing !== undefined
        ? { target_standing: updates.target_standing }
        : {}),
      ...(updates.exam_date !== undefined ? { exam_date: updates.exam_date } : {}),
      ...(updates.exam_subjects !== undefined ? { exam_subjects: updates.exam_subjects } : {}),
      ...(updates.timezone ? { timezone: updates.timezone } : {}),
      ...(updates.low_data_mode !== undefined ? { low_data_mode: updates.low_data_mode } : {}),
      ...(updates.academic_goals ? { academic_goals: updates.academic_goals } : {}),
    },
  });

  return NextResponse.json({ profile });
}
