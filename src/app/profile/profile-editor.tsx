"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { setPassamCookie, buildCookieProfile } from "@/utils/cookies";
import { STUDENT_CATEGORIES, categoryToTrack } from "@/utils/constants";
import type { StudentCategory, UserTrack } from "@/types/database";
import {
  getEffectiveLowDataMode,
  mergeDemoProfileStorage,
  readDemoProfileStorage,
} from "@/utils/demo-storage";
import {
  InstitutionPicker,
  type AcademicSetupValue,
} from "@/components/institution-picker";
import { Bookmark, Sparkles, Check, Edit2, X } from "lucide-react";

const TIMEZONE_OPTIONS = [
  "Africa/Lagos",
  "Africa/Accra",
  "Africa/Nairobi",
  "UTC",
  "Europe/London",
  "America/New_York",
];

interface ProfileEditorProps {
  initialName: string;
  initialEmail: string;
  initialTrack: UserTrack;
  initialStudentCategory?: StudentCategory;
  initialInstitutionId?: string | null;
  initialProgrammeId?: string | null;
  initialUniversity: string;
  initialClassLevel: string;
  initialAcademicLevel?: string;
  initialSemester?: string;
  initialTargetExam: string;
  initialExamDate?: string;
  initialExamSubjects?: string[];
  initialTargetGpa: string;
  initialCurrentGpa: string;
  initialGpaScale: string;
  initialCompletedCredits?: number;
  initialRemainingCredits?: number;
  initialTimezone: string;
  initialLowDataMode: boolean;
  isDemo: boolean;
}

export function ProfileEditor({
  initialName,
  initialEmail,
  initialTrack,
  initialStudentCategory,
  initialInstitutionId,
  initialProgrammeId,
  initialUniversity,
  initialClassLevel,
  initialAcademicLevel,
  initialSemester,
  initialTargetExam,
  initialExamDate,
  initialExamSubjects,
  initialTargetGpa,
  initialCurrentGpa,
  initialGpaScale,
  initialCompletedCredits,
  initialRemainingCredits,
  initialTimezone,
  initialLowDataMode,
  isDemo,
}: ProfileEditorProps) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(initialName);
  const [setup, setSetup] = useState<AcademicSetupValue>({
    studentCategory:
      initialStudentCategory ??
      (initialTrack === "exam_prep" ? "secondary" : "university"),
    institutionId: initialInstitutionId ?? null,
    institutionName: initialUniversity,
    programmeId: initialProgrammeId ?? null,
    academicLevel: initialAcademicLevel || initialClassLevel || "",
    semester: initialSemester || "First Semester",
    targetExam: initialTargetExam,
    examDate: initialExamDate || "",
    examSubjects: initialExamSubjects ?? [],
    gpaScale: initialGpaScale || "5.0",
    currentGpa: initialCurrentGpa || "0.00",
    targetGpa: initialTargetGpa || "0.00",
    completedCredits: initialCompletedCredits ?? 0,
    remainingCredits: initialRemainingCredits ?? 30,
  });
  const [timezone, setTimezone] = useState(initialTimezone || "Africa/Lagos");
  const [lowDataMode, setLowDataMode] = useState(initialLowDataMode);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    type: "success" | "error";
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (isDemo) {
        const stored = readDemoProfileStorage();
        if (stored.timezone) setTimezone(stored.timezone);
        setLowDataMode(getEffectiveLowDataMode());
        setSetup((prev) => ({
          ...prev,
          studentCategory: stored.studentCategory ?? prev.studentCategory,
          institutionId: stored.institutionId ?? prev.institutionId,
          institutionName: stored.university ?? prev.institutionName,
          programmeId: stored.programmeId ?? prev.programmeId,
          academicLevel: stored.academicLevel ?? stored.classLevel ?? prev.academicLevel,
          targetExam: stored.targetExam ?? prev.targetExam,
          examDate: stored.examDate ?? prev.examDate,
          examSubjects: stored.examSubjects ?? prev.examSubjects,
          gpaScale: stored.gpaScale ?? prev.gpaScale,
          currentGpa: stored.currentGpa ?? prev.currentGpa,
          targetGpa: stored.targetGpa ?? prev.targetGpa,
          completedCredits: stored.completedCredits ?? prev.completedCredits,
          remainingCredits: stored.remainingCredits ?? prev.remainingCredits,
        }));
      } else if (!initialLowDataMode) {
        const conn = (
          navigator as Navigator & { connection?: { saveData?: boolean } }
        ).connection;
        if (conn?.saveData) {
          setLowDataMode(true);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isDemo, initialLowDataMode]);

  const initials = name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .substring(0, 2);

  const derivedTrack = categoryToTrack(setup.studentCategory);
  const categoryLabel =
    STUDENT_CATEGORIES.find((c) => c.value === setup.studentCategory)?.label ??
    "University Student";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    let finalCurrentGpa = setup.currentGpa;
    let finalTargetGpa = setup.targetGpa;
    const cap = setup.gpaScale === "4.0" ? 4.0 : 5.0;
    if (Number(finalCurrentGpa) > cap) finalCurrentGpa = cap.toFixed(2);
    if (Number(finalTargetGpa) > cap) finalTargetGpa = cap.toFixed(2);

    try {
      if (isDemo) {
        const profileData = {
          name,
          track: derivedTrack,
          studentCategory: setup.studentCategory,
          institutionId: setup.institutionId ?? undefined,
          programmeId: setup.programmeId ?? undefined,
          university: setup.institutionName,
          classLevel: derivedTrack === "exam_prep" ? setup.academicLevel : "",
          academicLevel: setup.academicLevel,
          semester: setup.semester,
          targetExam: setup.targetExam,
          examDate: setup.examDate,
          examSubjects: setup.examSubjects,
          targetGpa: finalTargetGpa,
          currentGpa: finalCurrentGpa,
          gpaScale: setup.gpaScale,
          completedCredits: setup.completedCredits,
          remainingCredits: setup.remainingCredits,
          timezone,
          lowDataMode,
        };
        mergeDemoProfileStorage(profileData);
        setPassamCookie(
          "passam_demo_profile",
          JSON.stringify(buildCookieProfile(profileData)),
          7
        );
        setSetup((prev) => ({
          ...prev,
          currentGpa: finalCurrentGpa,
          targetGpa: finalTargetGpa,
        }));
        window.dispatchEvent(new Event("passam-profile-updated"));
        router.refresh();
        setMessage({ text: "Demo profile updated successfully!", type: "success" });
      } else {
        const response = await fetch("/api/v1/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: name,
            track: derivedTrack,
            student_category: setup.studentCategory,
            institution_id: setup.institutionId,
            programme_id: setup.programmeId,
            university: setup.institutionName,
            class_level: derivedTrack === "exam_prep" ? setup.academicLevel : "",
            academic_level: setup.academicLevel,
            semester: setup.semester,
            target_exam: setup.targetExam,
            exam_date: setup.examDate,
            exam_subjects: setup.examSubjects,
            timezone,
            low_data_mode: lowDataMode,
            ...(derivedTrack === "university"
              ? {
                  target_gpa: finalTargetGpa,
                  current_gpa: finalCurrentGpa,
                  gpa_scale: setup.gpaScale === "4.0" ? "4.0" : "5.0",
                  completed_credits: setup.completedCredits,
                  remaining_credits: setup.remainingCredits,
                }
              : {}),
          }),
        });

        if (!response.ok) {
          const payload = (await response.json()) as { error?: { message?: unknown } };
          throw new Error(
            typeof payload.error?.message === "string"
              ? payload.error.message
              : "Failed to save profile details."
          );
        }

        // Sync active goal record for CGPA/Exam trajectory calculations
        await fetch("/api/v1/goals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            student_category: setup.studentCategory,
            goal_type: derivedTrack === "university" ? "cgpa" : "exam_score",
            target_value:
              derivedTrack === "university" ? finalTargetGpa : setup.targetExam || "Pass",
            current_value: derivedTrack === "university" ? finalCurrentGpa : "0",
            completed_credits: setup.completedCredits,
            remaining_credits: setup.remainingCredits,
            exam_date: setup.examDate,
          }),
        }).catch(() => undefined);

        mergeDemoProfileStorage({ timezone, lowDataMode });
        setMessage({ text: "Profile updated successfully!", type: "success" });
        router.refresh();
      }
      setIsEditing(false);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Failed to save profile.";
      setMessage({ text: errMsg, type: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass p-6 md:p-8 rounded-3xl border border-border/50 hover:border-primary/20 transition-all duration-300 relative overflow-hidden">
      {message && (
        <div
          className={`mb-6 p-4 rounded-xl border text-sm font-semibold flex items-center gap-2 ${
            message.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
              : "bg-rose-500/10 border-rose-500/20 text-rose-400"
          }`}
        >
          {message.type === "success" ? <Check size={16} /> : <X size={16} />}
          <span>{message.text}</span>
        </div>
      )}

      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <div className="h-16 w-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-black text-xl">
            {initials}
          </div>
          <div className="overflow-hidden">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight">{name}</h2>
              {isDemo && (
                <span className="text-[10px] uppercase font-bold bg-primary/15 text-primary px-2 py-0.5 rounded-md flex items-center gap-1">
                  <Sparkles size={10} /> Demo
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground truncate font-medium mt-0.5">
              {initialEmail}
            </p>
          </div>
        </div>

        {!isEditing && (
          <div className="flex items-center gap-2">
            <a
              href="/survey"
              className="px-3 py-2 bg-foreground/5 hover:bg-foreground/10 rounded-xl border border-border text-xs font-semibold text-foreground whitespace-nowrap"
            >
              Retake Survey
            </a>
            <button
              onClick={() => setIsEditing(true)}
              aria-label="Edit profile"
              className="p-2.5 bg-foreground/5 hover:bg-foreground/10 rounded-xl border border-border transition-colors text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Edit2 size={16} />
            </button>
          </div>
        )}
      </div>

      {isEditing ? (
        <form onSubmit={handleSave} className="space-y-5 pt-4 border-t border-border/20">
          <div className="space-y-1.5">
            <label
              className="text-xs font-bold text-muted-foreground uppercase tracking-wider"
              htmlFor="edit-name"
            >
              Full Name
            </label>
            <input
              id="edit-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 font-medium text-foreground"
              required
            />
          </div>

          <InstitutionPicker value={setup} onChange={setSetup} />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                className="text-xs font-bold text-muted-foreground uppercase tracking-wider"
                htmlFor="edit-timezone"
              >
                Timezone
              </label>
              <select
                id="edit-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl font-medium text-foreground dark:bg-zinc-900"
              >
                {!TIMEZONE_OPTIONS.includes(timezone) && (
                  <option value={timezone}>{timezone}</option>
                )}
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between px-4 py-3 bg-foreground/5 border border-border rounded-xl">
              <div>
                <p className="text-xs font-bold text-foreground">Low-Data Mode</p>
                <p className="text-[11px] text-muted-foreground">
                  Concise AI replies &amp; minimal data use
                </p>
              </div>
              <input
                id="edit-low-data"
                type="checkbox"
                checked={lowDataMode}
                onChange={(e) => setLowDataMode(e.target.checked)}
                className="h-4 w-4 accent-primary cursor-pointer"
                aria-label="Low-Data Mode"
              />
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-3 bg-primary text-primary-foreground font-bold text-sm rounded-xl hover:bg-primary/95 flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Saving..." : "Save Profile Details"}
            </button>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="px-6 py-3 bg-foreground/5 hover:bg-foreground/10 font-bold text-sm rounded-xl border border-border cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-border/20">
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
              Student Category
            </p>
            <p className="font-bold text-sm text-foreground">{categoryLabel}</p>
          </div>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
              Institution / School
            </p>
            <p className="font-bold text-sm text-foreground">
              {setup.institutionName || "Not set"}
            </p>
          </div>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
              Level / Status
            </p>
            <p className="font-bold text-sm text-foreground">
              {setup.academicLevel || "Not set"}
            </p>
          </div>
          {derivedTrack === "exam_prep" ? (
            <>
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                  Target Exam
                </p>
                <p className="font-bold text-sm text-foreground">
                  {setup.targetExam || "Not set"}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                  Exam Date
                </p>
                <p className="font-bold text-sm text-foreground tabular-nums">
                  {setup.examDate || "Not scheduled"}
                </p>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                  Current CGPA
                </p>
                <p className="font-bold text-sm text-foreground tabular-nums">
                  {setup.currentGpa} / {setup.gpaScale === "4.0" ? "4.00" : "5.00"}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                  Target CGPA
                </p>
                <p className="font-bold text-sm text-primary flex items-center gap-1 tabular-nums">
                  {setup.targetGpa} <Bookmark size={14} className="text-accent" />
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                  Credit Progress
                </p>
                <p className="font-bold text-sm text-foreground tabular-nums">
                  {setup.completedCredits} done · {setup.remainingCredits} remaining
                </p>
              </div>
            </>
          )}
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
              Timezone &amp; Data Mode
            </p>
            <p className="font-bold text-sm text-foreground">
              {timezone} · {lowDataMode ? "Low-Data" : "Standard"}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
