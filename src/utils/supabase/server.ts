import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { UserTrack } from "@/types/database";
import { createMockSupabaseClient, isSupabaseConfigured } from "./mock";

export async function createClient() {
  if (!isSupabaseConfigured()) {
    return createMockSupabaseClient();
  }

  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Ignored from Server Components
          }
        },
      },
    }
  );
}

export async function getAuthenticatedUser() {
  const supabase = await createClient();
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const track: UserTrack =
        user.user_metadata?.track === "exam_prep" ? "exam_prep" : "university";

      let timezone =
        typeof user.user_metadata?.timezone === "string" && user.user_metadata.timezone
          ? user.user_metadata.timezone
          : "Africa/Lagos";
      let lowDataMode = Boolean(user.user_metadata?.low_data_mode);

      let studentCategory:
        | "university"
        | "secondary"
        | "external_exam"
        | "polytechnic"
        | "college_of_education" =
        user.user_metadata?.student_category === "secondary" ||
        user.user_metadata?.student_category === "external_exam" ||
        user.user_metadata?.student_category === "polytechnic" ||
        user.user_metadata?.student_category === "college_of_education"
          ? user.user_metadata.student_category
          : track === "exam_prep"
            ? "secondary"
            : "university";
      let institutionId: string | null =
        typeof user.user_metadata?.institution_id === "string"
          ? user.user_metadata.institution_id
          : null;
      let programmeId: string | null =
        typeof user.user_metadata?.programme_id === "string"
          ? user.user_metadata.programme_id
          : null;
      let academicLevel =
        typeof user.user_metadata?.academic_level === "string"
          ? user.user_metadata.academic_level
          : "";
      let semester =
        typeof user.user_metadata?.semester === "string" ? user.user_metadata.semester : "";
      let completedCredits = Number(user.user_metadata?.completed_credits ?? 0);
      let remainingCredits = Number(user.user_metadata?.remaining_credits ?? 30);
      let targetStanding =
        typeof user.user_metadata?.target_standing === "string"
          ? user.user_metadata.target_standing
          : "";
      let examDate =
        typeof user.user_metadata?.exam_date === "string" ? user.user_metadata.exam_date : "";
      let examSubjects: string[] = Array.isArray(user.user_metadata?.exam_subjects)
        ? user.user_metadata.exam_subjects.filter((s): s is string => typeof s === "string")
        : [];

      try {
        const { data: profileRow } = await supabase
          .from("profiles")
          .select(
            "timezone, low_data_mode, student_category, institution_id, programme_id, academic_level, semester, completed_credits, remaining_credits, target_standing, exam_date, exam_subjects"
          )
          .eq("id", user.id)
          .maybeSingle();
        if (profileRow) {
          if (typeof profileRow.timezone === "string" && profileRow.timezone) {
            timezone = profileRow.timezone;
          }
          if (typeof profileRow.low_data_mode === "boolean") {
            lowDataMode = profileRow.low_data_mode;
          }
          if (typeof profileRow.student_category === "string") {
            studentCategory = profileRow.student_category as typeof studentCategory;
          }
          if (typeof profileRow.institution_id === "string") {
            institutionId = profileRow.institution_id;
          }
          if (typeof profileRow.programme_id === "string") {
            programmeId = profileRow.programme_id;
          }
          if (typeof profileRow.academic_level === "string") {
            academicLevel = profileRow.academic_level;
          }
          if (typeof profileRow.semester === "string") {
            semester = profileRow.semester;
          }
          if (typeof profileRow.completed_credits === "number") {
            completedCredits = profileRow.completed_credits;
          }
          if (typeof profileRow.remaining_credits === "number") {
            remainingCredits = profileRow.remaining_credits;
          }
          if (typeof profileRow.target_standing === "string") {
            targetStanding = profileRow.target_standing;
          }
          if (typeof profileRow.exam_date === "string") {
            examDate = profileRow.exam_date;
          }
          if (Array.isArray(profileRow.exam_subjects)) {
            examSubjects = profileRow.exam_subjects.filter(
              (s): s is string => typeof s === "string"
            );
          }
        }
      } catch {
        // Fallback to user_metadata defaults
      }

      return {
        email: user.email || "",
        name: user.user_metadata?.name || user.email?.split("@")[0] || "Student",
        track,
        studentCategory,
        institutionId,
        programmeId,
        university: user.user_metadata?.university || "",
        classLevel: typeof user.user_metadata?.class_level === "string" ? user.user_metadata.class_level : "",
        targetExam: typeof user.user_metadata?.target_exam === "string" ? user.user_metadata.target_exam : "",
        academicLevel,
        semester,
        targetGpa: user.user_metadata?.target_gpa || "0.00",
        currentGpa: user.user_metadata?.current_gpa || "0.00",
        gpaScale: user.user_metadata?.gpa_scale || "5.0",
        completedCredits,
        remainingCredits,
        targetStanding,
        examDate,
        examSubjects,
        timezone,
        lowDataMode,
        hasTakenSurvey: user.user_metadata?.has_taken_survey || false,
        surveyProfile: user.user_metadata?.survey_profile || null,
        academicGoals: user.user_metadata?.academic_goals || null,
        
        // Live student tracker metrics
        studyStreak: user.user_metadata?.study_streak ?? 0,
        lastStudyDate: user.user_metadata?.last_study_date || "",
        cardsMastered: user.user_metadata?.cards_mastered ?? 0,
        recentSessions: [], // Loaded client-side from dedicated tables
        quizAttempts: [], // Loaded client-side from dedicated tables
        upcomingEvents: [], // Loaded client-side from dedicated tables
        
        isDemo: false,
      };
    }
  } catch (err) {
    console.error("Supabase user fetch failed, checking demo cookie...", err);
  }

  const cookieStore = await cookies();
  const isDemo = cookieStore.get("passam_demo_session")?.value === "true";
  if (isDemo) {
    // Survey flag — full surveyProfile loads from localStorage client-side
    const hasTakenSurvey = !!cookieStore.get("passam_demo_survey")?.value;

    // Profile cookie uses abbreviated keys to stay under 200 B:
    //   n=name, t=track, u=school, cl=classLevel, te=targetExam
    //   tg=targetGpa, cg=currentGpa, gs=gpaScale
    // Also supports legacy full-key format for backward compat.
    const profileCookie = cookieStore.get("passam_demo_profile")?.value;

    let customName  = "Demo Student";
    let customTrack: "university" | "exam_prep" = "university";
    let customUni   = "";
    let customClassLevel = "";
    let customTargetExam = "";
    let customGpa   = "0.00";
    let targetGpa   = "0.00";
    let gpaScale    = "5.0";

    if (profileCookie) {
      try {
        const p = JSON.parse(decodeURIComponent(profileCookie));
        // Abbreviated keys first, fall back to legacy full keys
        if (p.n  || p.name)        customName = p.n  || p.name;
        if (p.t === "exam_prep" || p.track === "exam_prep") customTrack = "exam_prep";
        if (p.u  || p.university)  customUni  = p.u  || p.university;
        if (p.cl || p.classLevel) customClassLevel = p.cl || p.classLevel;
        if (p.te || p.targetExam) customTargetExam = p.te || p.targetExam;
        if (p.tg || p.targetGpa)   targetGpa  = p.tg || p.targetGpa;
        if (p.cg || p.currentGpa)  customGpa  = p.cg || p.currentGpa;
        if (p.gs || p.gpaScale)    gpaScale   = p.gs || p.gpaScale;
      } catch {
        // Ignored — defaults remain
      }
    }

    // Runtime metrics (studyStreak, cardsMastered, etc.) and arrays
    // (recentSessions, quizAttempts, upcomingEvents) are loaded
    // client-side from localStorage / Supabase tables — NOT from cookies.
    return {
      email:          "student@passam.app",
      name:           customName,
      track:          customTrack,
      studentCategory: (customTrack === "exam_prep" ? "secondary" : "university") as
        | "university"
        | "secondary"
        | "external_exam"
        | "polytechnic"
        | "college_of_education",
      institutionId:  null as string | null,
      programmeId:    null as string | null,
      university:     customUni,
      classLevel:     customClassLevel,
      targetExam:     customTargetExam,
      academicLevel:  customClassLevel || "200L",
      semester:       "First Semester",
      targetGpa,
      currentGpa:     customGpa,
      gpaScale,
      completedCredits: 30,
      remainingCredits: 30,
      targetStanding: "",
      examDate:       "",
      examSubjects:   [] as string[],
      timezone:       "Africa/Lagos",
      lowDataMode:    false,
      hasTakenSurvey,
      surveyProfile:  null,   // Loaded client-side from localStorage
      academicGoals:  null,   // Loaded client-side from localStorage
      studyStreak:    0,
      lastStudyDate:  "",
      cardsMastered:  0,
      recentSessions: [],
      quizAttempts:   [],
      upcomingEvents: [],
      isDemo: true,
    };
  }

  return null;
}

