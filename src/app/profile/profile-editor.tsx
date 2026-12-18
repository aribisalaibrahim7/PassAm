"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { setPassamCookie, buildCookieProfile } from "@/utils/cookies";
import { EXAM_PREP_TARGETS, SECONDARY_CLASS_LEVELS } from "@/utils/constants";
import type { UserTrack } from "@/types/database";
import {
  getEffectiveLowDataMode,
  mergeDemoProfileStorage,
  readDemoProfileStorage,
} from "@/utils/demo-storage";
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
  initialUniversity: string;
  initialClassLevel: string;
  initialTargetExam: string;
  initialTargetGpa: string;
  initialCurrentGpa: string;
  initialGpaScale: string;
  initialTimezone: string;
  initialLowDataMode: boolean;
  isDemo: boolean;
}

export function ProfileEditor({
  initialName,
  initialEmail,
  initialTrack,
  initialUniversity,
  initialClassLevel,
  initialTargetExam,
  initialTargetGpa,
  initialCurrentGpa,
  initialGpaScale,
  initialTimezone,
  initialLowDataMode,
  isDemo,
}: ProfileEditorProps) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(initialName);
  const [track, setTrack] = useState<UserTrack>(initialTrack);
  const [university, setUniversity] = useState(initialUniversity);
  const [classLevel, setClassLevel] = useState(initialClassLevel);
  const [targetExam, setTargetExam] = useState(initialTargetExam);
  const [targetGpa, setTargetGpa] = useState(initialTargetGpa);
  const [currentGpa, setCurrentGpa] = useState(initialCurrentGpa);
  const [gpaScale, setGpaScale] = useState(initialGpaScale || "5.0");
  const [timezone, setTimezone] = useState(initialTimezone || "Africa/Lagos");
  const [lowDataMode, setLowDataMode] = useState(initialLowDataMode);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (isDemo) {
        const stored = readDemoProfileStorage();
        if (stored.timezone) setTimezone(stored.timezone);
        setLowDataMode(getEffectiveLowDataMode());
      } else if (!initialLowDataMode) {
        const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    // Final boundary check before saving
    let finalCurrentGpa = currentGpa;
    let finalTargetGpa = targetGpa;
    if (gpaScale === "4.0") {
      if (Number(finalCurrentGpa) > 4.0) finalCurrentGpa = "4.00";
      if (Number(finalTargetGpa) > 4.0) finalTargetGpa = "4.00";
    } else {
      if (Number(finalCurrentGpa) > 5.0) finalCurrentGpa = "5.00";
      if (Number(finalTargetGpa) > 5.0) finalTargetGpa = "5.00";
    }

    try {
      if (isDemo) {
        // Merge profile fields into localStorage so streak/cardsMastered/goals are preserved
        const profileData = {
          name,
          track,
          university,
          classLevel,
          targetExam,
          targetGpa: finalTargetGpa,
          currentGpa: finalCurrentGpa,
          gpaScale,
          timezone,
          lowDataMode,
        };
        mergeDemoProfileStorage(profileData);
        // Cookie stores identity only (abbreviated keys ≈ 150 B) — no runtime metrics
        setPassamCookie("passam_demo_profile", JSON.stringify(buildCookieProfile(profileData)), 7);
        setCurrentGpa(finalCurrentGpa);
        setTargetGpa(finalTargetGpa);

        window.dispatchEvent(new Event("passam-profile-updated"));
        router.refresh();
        setMessage({ text: "Demo profile updated successfully!", type: "success" });
      } else {
        const response = await fetch("/api/v1/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: name,
            track,
            university,
            class_level: track === "exam_prep" ? classLevel : "",
            target_exam: track === "exam_prep" ? targetExam : "",
            timezone,
            low_data_mode: lowDataMode,
            ...(track === "university"
              ? {
                  target_gpa: finalTargetGpa,
                  current_gpa: finalCurrentGpa,
                  gpa_scale: gpaScale,
                }
              : {}),
          }),
        });

        if (!response.ok) {
          const payload = (await response.json()) as { error?: { message?: unknown } };
          const apiMessage = payload.error?.message;
          throw new Error(
            typeof apiMessage === "string" ? apiMessage : "Failed to save profile details."
          );
        }

        mergeDemoProfileStorage({ timezone, lowDataMode });
        setMessage({ text: "Profile updated successfully!", type: "success" });
        router.refresh();
      }
      setIsEditing(false);
    } catch (err: unknown) {
      console.error("Profile save error:", err);
      const errMsg = err instanceof Error ? err.message : "Failed to save profile.";
      setMessage({ text: errMsg, type: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass p-6 md:p-8 rounded-3xl border border-border/50 hover:border-primary/20 transition-all duration-300 relative overflow-hidden">
      <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-2xl pointer-events-none"></div>
      
      {message && (
        <div
          className={`mb-6 p-4 rounded-xl border text-sm font-semibold flex items-center gap-2 animate-in slide-in-from-top-2 duration-300 ${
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
          <div className="h-16 w-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-black text-xl glow-primary">
            {initials}
          </div>
          <div className="overflow-hidden">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight">{name}</h2>
              {isDemo && (
                <span className="text-[9px] uppercase font-black bg-primary/20 text-primary border border-primary/30 px-2 py-0.5 rounded-full flex items-center gap-0.5">
                  <Sparkles size={8} /> Demo
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground truncate font-medium mt-0.5">{initialEmail}</p>
          </div>
        </div>

        {!isEditing && (
          <button
            onClick={() => setIsEditing(true)}
            className="p-2 bg-foreground/5 hover:bg-foreground/10 rounded-lg border border-border transition-colors text-muted-foreground hover:text-foreground"
          >
            <Edit2 size={16} />
          </button>
        )}
      </div>

      {isEditing ? (
        <form onSubmit={handleSave} className="space-y-4 pt-4 border-t border-border/20">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="edit-name">
              Full Name
            </label>
            <input
              id="edit-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 transition-colors font-medium text-foreground"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="edit-track">
              Education level
            </label>
            <select
              id="edit-track"
              value={track}
              onChange={(e) => setTrack(e.target.value as UserTrack)}
              className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 transition-colors font-medium text-foreground dark:bg-zinc-900"
              required
            >
              <option value="university">University / tertiary</option>
              <option value="exam_prep">Secondary school / exam preparation</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="edit-university">
              School / institution
            </label>
            <input
              id="edit-university"
              type="text"
              value={university}
              onChange={(e) => setUniversity(e.target.value)}
              maxLength={160}
              className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 transition-colors font-medium text-foreground"
              required
            />
          </div>

          {track === "exam_prep" && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="edit-class-level">
                  Class / year
                </label>
                <select
                  id="edit-class-level"
                  value={classLevel}
                  onChange={(e) => setClassLevel(e.target.value)}
                  className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 transition-colors font-medium text-foreground dark:bg-zinc-900"
                  required
                >
                  <option value="">Choose your class or year</option>
                  {SECONDARY_CLASS_LEVELS.map((level) => (
                    <option key={level} value={level}>{level}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="edit-target-exam">
                  Main exam goal
                </label>
                <select
                  id="edit-target-exam"
                  value={targetExam}
                  onChange={(e) => setTargetExam(e.target.value)}
                  className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 transition-colors font-medium text-foreground dark:bg-zinc-900"
                >
                  <option value="">Choose later</option>
                  {EXAM_PREP_TARGETS.map((exam) => (
                    <option key={exam} value={exam}>{exam}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          {track === "university" && <div className="space-y-1.5">
            <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="edit-gpa-scale">
              GPA Scale
            </label>
            <select
              id="edit-gpa-scale"
              value={gpaScale}
              onChange={(e) => {
                const newScale = e.target.value;
                setGpaScale(newScale);
                // Cap value immediately to prevent boundary validation errors on save
                if (newScale === "4.0") {
                  if (Number(currentGpa) > 4.0) setCurrentGpa("4.00");
                  if (Number(targetGpa) > 4.0) setTargetGpa("4.00");
                }
              }}
              className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 transition-colors font-medium text-foreground dark:bg-zinc-900"
              required
            >
              <option value="5.0" className="bg-card text-foreground">5.0 (Standard Nigerian Scale)</option>
              <option value="4.0" className="bg-card text-foreground">4.0 (US / Private Scale)</option>
            </select>
          </div>}

          {track === "university" && <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="edit-current-gpa">
                Current CGPA
              </label>
              <input
                id="edit-current-gpa"
                type="number"
                step="0.01"
                min="0.00"
                max={gpaScale === "4.0" ? "4.00" : "5.00"}
                value={currentGpa}
                onChange={(e) => setCurrentGpa(e.target.value)}
                className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 transition-colors font-medium text-foreground"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="edit-gpa">
                Target CGPA
              </label>
              <input
                id="edit-gpa"
                type="number"
                step="0.01"
                min="0.00"
                max={gpaScale === "4.0" ? "4.00" : "5.00"}
                value={targetGpa}
                onChange={(e) => setTargetGpa(e.target.value)}
                className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 transition-colors font-medium text-foreground"
                required
              />
            </div>
          </div>}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="edit-timezone">
                Timezone
              </label>
              <select
                id="edit-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-4 py-3 bg-foreground/5 border border-border rounded-xl focus:outline-none focus:border-primary/50 transition-colors font-medium text-foreground dark:bg-zinc-900"
              >
                {!TIMEZONE_OPTIONS.includes(timezone) && (
                  <option value={timezone}>{timezone}</option>
                )}
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between px-4 py-3 bg-foreground/5 border border-border rounded-xl">
              <div>
                <p className="text-xs font-bold text-foreground">Low-Data Mode</p>
                <p className="text-[11px] text-muted-foreground">Concise AI replies &amp; minimal data use</p>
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
              className="flex-1 py-3 bg-primary text-primary-foreground font-bold text-sm rounded-xl transition-transform active:scale-95 hover:bg-primary/95 flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {loading ? "Saving..." : "Save Profile Details"}
            </button>
            <button
              type="button"
              onClick={() => {
                setName(initialName);
                setTrack(initialTrack);
                setUniversity(initialUniversity);
                setClassLevel(initialClassLevel);
                setTargetExam(initialTargetExam);
                setTargetGpa(initialTargetGpa);
                setCurrentGpa(initialCurrentGpa);
                setGpaScale(initialGpaScale);
                setTimezone(initialTimezone || "Africa/Lagos");
                setLowDataMode(initialLowDataMode);
                setIsEditing(false);
              }}
              className="px-6 py-3 bg-foreground/5 hover:bg-foreground/10 font-bold text-sm rounded-xl transition-colors border border-border"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className={`grid grid-cols-1 ${track === "university" ? "md:grid-cols-3" : "md:grid-cols-3"} gap-6 pt-6 border-t border-border/20`}>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">School / institution</p>
            <p className="font-bold text-sm text-foreground">{university}</p>
          </div>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Education level</p>
            <p className="font-bold text-sm text-foreground">
              {track === "university" ? "University / tertiary" : "Secondary school / exam prep"}
            </p>
          </div>
          {track === "exam_prep" ? (
            <>
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Class / year</p>
                <p className="font-bold text-sm text-foreground">{classLevel || "Not set"}</p>
              </div>
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Main exam goal</p>
                <p className="font-bold text-sm text-foreground">{targetExam || "Not set"}</p>
              </div>
            </>
          ) : <>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">GPA Scale</p>
            <p className="font-bold text-sm text-foreground">{gpaScale === "4.0" ? "4.0 (US/Private)" : "5.0 (Nigerian)"}</p>
          </div>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Current CGPA</p>
            <p className="font-bold text-sm text-foreground">{currentGpa} / {gpaScale === "4.0" ? "4.00" : "5.00"}</p>
          </div>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Target CGPA</p>
            <p className="font-bold text-sm text-primary flex items-center gap-1">
              {targetGpa} <Bookmark size={14} className="text-accent" />
            </p>
          </div>
          </>}
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Timezone</p>
            <p className="font-bold text-sm text-foreground">{timezone}</p>
          </div>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Low-Data Mode</p>
            <p className="font-bold text-sm text-foreground">{lowDataMode ? "Enabled" : "Standard"}</p>
          </div>
        </div>
      )}
    </div>
  );
}
