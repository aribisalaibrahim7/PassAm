"use client";

import { useEffect, useState } from "react";
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  SkipForward,
  Sparkles,
} from "lucide-react";
import { resolveOfflineUser } from "@/lib/offline/auth-cache";
import { buildGoogleCalendarSessionUrl, generateStudyPlanIcs } from "@/lib/calendar/ics";
import { generateDeterministicSchedule, type FreeSlot } from "@/lib/planner/scheduler";
import type { StudyPlanRow, StudySessionRow, SubjectRow, UserTrack } from "@/types/database";

interface PlanWithSessions extends StudyPlanRow {
  sessions: StudySessionRow[];
}

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DEMO_PLANS_KEY = "passam_demo_study_plans";

function defaultExamDate(): string {
  const d = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000);
  return d.toISOString().split("T")[0];
}

export default function StudyPlanPage() {
  const [isDemo, setIsDemo] = useState<boolean>(true);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [plans, setPlans] = useState<PlanWithSessions[]>([]);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [replanning, setReplanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Builder state
  const [title, setTitle] = useState("My Study Plan");
  const [track, setTrack] = useState<UserTrack>("university");
  const [examDate, setExamDate] = useState<string>(defaultExamDate);
  const [weeklyHours, setWeeklyHours] = useState(10);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 3, 5, 6]);
  const [startHour, setStartHour] = useState(18);
  const [slotDuration, setSlotDuration] = useState(60);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const identity = await resolveOfflineUser();
        const demoMode = !identity || identity.isDemo;
        if (active) setIsDemo(demoMode);

        if (navigator.onLine) {
          if (!demoMode) {
            const profileRes = await fetch("/api/v1/me", { cache: "no-store" });
            if (profileRes.ok) {
              const profileData = (await profileRes.json()) as {
                profile?: { track?: UserTrack };
              };
              if (active && profileData.profile?.track) {
                setTrack(profileData.profile.track);
              }
            }
          }

          const subRes = await fetch("/api/v1/subjects", { cache: "no-store" });
          if (subRes.ok) {
            const subData = await subRes.json();
            if (active && Array.isArray(subData.subjects)) {
              setSubjects(subData.subjects);
            }
          }
        }

        if (demoMode) {
          const raw = localStorage.getItem(DEMO_PLANS_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as PlanWithSessions[];
            if (active && Array.isArray(parsed) && parsed.length > 0) {
              setPlans(parsed);
              setActivePlanId(parsed[0].id);
            }
          }
        } else {
          const res = await fetch("/api/v1/study-plans", { cache: "no-store" });
          if (res.ok) {
            const data = await res.json();
            if (active && Array.isArray(data.plans) && data.plans.length > 0) {
              setPlans(data.plans);
              setActivePlanId(data.plans[0].id);
            }
          }
        }
      } catch (err) {
        console.error("Failed to load study plans:", err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const activePlan = plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null;

  const persistDemoPlans = (next: PlanWithSessions[]) => {
    setPlans(next);
    try {
      localStorage.setItem(DEMO_PLANS_KEY, JSON.stringify(next.slice(0, 10)));
    } catch {
      // Ignore quota errors
    }
  };

  const toggleDay = (d: number) => {
    setSelectedDays((prev) =>
      prev.includes(d) ? prev.filter((item) => item !== d) : [...prev, d].sort()
    );
  };

  const toggleSubject = (id: string) => {
    setSelectedSubjectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !examDate) return;

    setCreating(true);
    setNotice(null);

    const freeSlots: FreeSlot[] = (selectedDays.length > 0 ? selectedDays : [1, 3, 5]).map((d) => ({
      dayOfWeek: d,
      startHour,
      durationMinutes: slotDuration,
    }));

    try {
      if (isDemo) {
        const chosenSubjects = subjects.filter(
          (s) =>
            (selectedSubjectIds.length === 0 || selectedSubjectIds.includes(s.id)) &&
            (s.track === track || s.track === "both")
        );

        const topicSignals =
          chosenSubjects.length > 0
            ? chosenSubjects.map((s) => ({
                subjectId: s.id,
                subjectTitle: s.title,
                topicId: null,
                topicTitle: `${s.title} Core Revision`,
                accuracyPct: null,
                attemptsCount: 0,
              }))
            : [
                {
                  subjectId: null,
                  subjectTitle: track === "exam_prep" ? "WAEC / JAMB Prep" : "Semester Courses",
                  topicId: null,
                  topicTitle: "Active Recall & Past Questions",
                  accuracyPct: null,
                  attemptsCount: 0,
                },
              ];

        const { sessions: draftSessions, rationale } = generateDeterministicSchedule({
          examDate,
          weeklyHours,
          freeSlots,
          topics: topicSignals,
        });

        const planId = `demo-plan-${Date.now()}`;
        const now = new Date().toISOString();
        const newPlan: PlanWithSessions = {
          id: planId,
          user_id: "demo",
          title: title.trim(),
          track,
          exam_date: examDate,
          weekly_hours: weeklyHours,
          free_slots: freeSlots,
          status: "active",
          rationale,
          created_at: now,
          updated_at: now,
          sessions: draftSessions.map((s, idx) => ({
            id: `${planId}-sess-${idx}`,
            plan_id: planId,
            user_id: "demo",
            subject_id: s.subjectId,
            topic_id: s.topicId,
            title: s.title,
            session_type: s.sessionType,
            starts_at: s.startsAt,
            ends_at: s.endsAt,
            status: "scheduled",
            notes: s.notes,
            created_at: now,
          })),
        };

        persistDemoPlans([newPlan, ...plans]);
        setActivePlanId(newPlan.id);
        setNotice("Study plan generated locally!");
      } else {
        const res = await fetch("/api/v1/study-plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            track,
            exam_date: examDate,
            weekly_hours: weeklyHours,
            subject_ids: selectedSubjectIds.length > 0 ? selectedSubjectIds : undefined,
            free_slots: freeSlots,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message || "Failed to generate study plan.");
        }
        const created: PlanWithSessions = {
          ...data.plan,
          sessions: data.sessions ?? [],
        };
        setPlans((prev) => [created, ...prev]);
        setActivePlanId(created.id);
        setNotice("Personalized study plan generated and saved!");
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not generate study plan.");
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateSessionStatus = async (
    sessionId: string,
    status: "done" | "skipped" | "scheduled"
  ) => {
    if (!activePlan) return;

    const updatedPlans = plans.map((p) =>
      p.id === activePlan.id
        ? {
            ...p,
            sessions: p.sessions.map((s) => (s.id === sessionId ? { ...s, status } : s)),
          }
        : p
    );

    if (isDemo) {
      persistDemoPlans(updatedPlans);
      return;
    }

    setPlans(updatedPlans);
    try {
      const res = await fetch(
        `/api/v1/study-plans/${encodeURIComponent(activePlan.id)}/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        }
      );
      if (!res.ok) {
        throw new Error("Failed to update session.");
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not update session.");
    }
  };

  const handleReplan = async () => {
    if (!activePlan) return;
    setReplanning(true);
    setNotice(null);

    try {
      if (isDemo) {
        const { sessions: draftSessions, rationale } = generateDeterministicSchedule({
          examDate: activePlan.exam_date,
          weeklyHours: Number(activePlan.weekly_hours),
          freeSlots: activePlan.free_slots,
          topics: [
            {
              subjectId: null,
              subjectTitle: activePlan.track === "exam_prep" ? "Exam Prep" : "Coursework",
              topicId: null,
              topicTitle: "Weak Topic Focus",
              accuracyPct: 45,
              attemptsCount: 3,
            },
          ],
        });
        const kept = activePlan.sessions.filter((s) => s.status !== "scheduled");
        const regenerated: StudySessionRow[] = draftSessions.map((s, idx) => ({
          id: `${activePlan.id}-replan-${Date.now()}-${idx}`,
          plan_id: activePlan.id,
          user_id: "demo",
          subject_id: s.subjectId,
          topic_id: s.topicId,
          title: s.title,
          session_type: s.sessionType,
          starts_at: s.startsAt,
          ends_at: s.endsAt,
          status: "scheduled",
          notes: s.notes,
          created_at: new Date().toISOString(),
        }));
        persistDemoPlans(
          plans.map((p) =>
            p.id === activePlan.id
              ? { ...p, rationale, sessions: [...kept, ...regenerated] }
              : p
          )
        );
        setNotice("Schedule re-planned around remaining time slots.");
      } else {
        const res = await fetch(`/api/v1/study-plans/${encodeURIComponent(activePlan.id)}`, {
          method: "POST",
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message || "Failed to re-plan schedule.");
        }
        const refreshed: PlanWithSessions = {
          ...data.plan,
          sessions: data.sessions ?? [],
        };
        setPlans((prev) => prev.map((p) => (p.id === refreshed.id ? refreshed : p)));
        setNotice("Schedule re-planned from your latest weak-topic analytics!");
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to re-plan.");
    } finally {
      setReplanning(false);
    }
  };

  const handleDownloadIcs = () => {
    if (!activePlan) return;
    if (!isDemo) {
      const a = document.createElement("a");
      a.href = `/api/v1/study-plans/${encodeURIComponent(activePlan.id)}/export?format=ics`;
      a.download = `${activePlan.title.replace(/[^a-zA-Z0-9_-]+/g, "_")}.ics`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    const icsText = generateStudyPlanIcs(
      activePlan.title,
      activePlan.sessions.map((s) => ({
        id: s.id,
        title: s.title,
        sessionType: s.session_type,
        startsAt: s.starts_at,
        endsAt: s.ends_at,
        notes: s.notes,
      }))
    );
    const blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activePlan.title.replace(/[^a-zA-Z0-9_-]+/g, "_")}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const formatWatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleString("en-NG", {
        timeZone: "Africa/Lagos",
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto space-y-6 md:space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 print:hidden">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Deterministic Study Planner</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Weighted by weak topics and exam dates, rendered in Africa/Lagos (WAT), and exportable to any calendar.
          </p>
        </div>

        {activePlan && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleReplan}
              disabled={replanning}
              className="px-4 py-2 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={13} className={replanning ? "animate-spin" : ""} />
              Re-plan
            </button>
            <button
              type="button"
              onClick={handleDownloadIcs}
              className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5 hover:opacity-95 cursor-pointer"
            >
              <Download size={13} /> Export .ics
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer size={13} /> Print / PDF
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="p-4 rounded-2xl glass border border-primary/30 text-xs font-semibold flex items-center justify-between print:hidden">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Plan Builder Form */}
      <form
        onSubmit={handleCreatePlan}
        className="glass p-6 md:p-7 rounded-3xl border border-primary/20 bg-primary/5 space-y-5 print:hidden"
      >
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 rounded-xl bg-primary/15 text-primary">
            <CalendarPlus size={18} />
          </div>
          <div>
            <h2 className="font-extrabold text-base text-primary">Build Weekly Study Plan</h2>
            <p className="text-xs text-muted-foreground">
              Pick your exam date, weekly budget, and free time slots.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2 space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">Plan Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-xs font-semibold"
              required
            />
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">Track</label>
            <select
              value={track}
              onChange={(e) => setTrack(e.target.value as UserTrack)}
              className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-xs font-semibold dark:bg-zinc-900"
            >
              <option value="university">University / tertiary</option>
              <option value="exam_prep">Secondary school / WAEC, NECO, JAMB prep</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">Target Exam Date</label>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full bg-background border border-border rounded-xl px-3.5 py-2.5 text-xs font-semibold"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">
              Weekly Hours ({weeklyHours}h)
            </label>
            <input
              type="range"
              min={2}
              max={35}
              value={weeklyHours}
              onChange={(e) => setWeeklyHours(Number(e.target.value))}
              className="w-full accent-primary"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">Preferred Start Hour (WAT)</label>
            <select
              value={startHour}
              onChange={(e) => setStartHour(Number(e.target.value))}
              className="w-full bg-background border border-border rounded-xl px-3.5 py-2 text-xs font-semibold dark:bg-zinc-900"
            >
              {[6, 8, 10, 14, 16, 18, 19, 20, 21].map((h) => (
                <option key={h} value={h}>
                  {h}:00
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">Block Length</label>
            <select
              value={slotDuration}
              onChange={(e) => setSlotDuration(Number(e.target.value))}
              className="w-full bg-background border border-border rounded-xl px-3.5 py-2 text-xs font-semibold dark:bg-zinc-900"
            >
              <option value={45}>45 minutes</option>
              <option value={60}>60 minutes</option>
              <option value={90}>90 minutes</option>
              <option value={120}>120 minutes</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[10px] font-bold uppercase text-muted-foreground">Free Days</p>
          <div className="flex flex-wrap gap-2">
            {DAY_LABELS.map((label, idx) => (
              <button
                key={label}
                type="button"
                onClick={() => toggleDay(idx)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-all ${
                  selectedDays.includes(idx)
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-foreground/5 border-border text-muted-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {subjects.length > 0 && (
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase text-muted-foreground">
              Focus Subjects (optional — defaults to your track)
            </p>
            <div className="flex flex-wrap gap-2">
              {subjects.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => toggleSubject(sub.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                    selectedSubjectIds.includes(sub.id)
                      ? "bg-accent/20 text-accent border-accent/40"
                      : "bg-foreground/5 border-border text-muted-foreground"
                  }`}
                >
                  {sub.title}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="px-6 py-3 rounded-xl bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-95 disabled:opacity-50 cursor-pointer flex items-center gap-2"
          >
            {creating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            {creating ? "Scheduling…" : "Generate Study Plan"}
          </button>
        </div>
      </form>

      {/* Active Plan Display (Print-friendly) */}
      {loading ? (
        <div className="glass p-8 rounded-3xl text-center text-xs text-muted-foreground">
          <Loader2 size={16} className="inline animate-spin mr-2" /> Loading study plans…
        </div>
      ) : !activePlan ? (
        <div className="glass p-8 rounded-3xl border border-border/60 text-center space-y-2">
          <Calendar size={32} className="mx-auto text-muted-foreground/40" />
          <p className="text-sm font-bold">No active study plan yet</p>
          <p className="text-xs text-muted-foreground">
            Create your first schedule above to prioritize weak topics and export to your calendar.
          </p>
        </div>
      ) : (
        <section className="space-y-4">
          {plans.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1 print:hidden">
              {plans.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActivePlanId(p.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                    p.id === activePlan.id
                      ? "bg-primary text-primary-foreground"
                      : "glass border border-border text-muted-foreground"
                  }`}
                >
                  {p.title}
                </button>
              ))}
            </div>
          )}

          <div className="glass p-6 rounded-3xl border border-border/60 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-xl font-extrabold">{activePlan.title}</h2>
              <span className="text-xs font-bold text-muted-foreground">
                Exam Date: {activePlan.exam_date} · {activePlan.weekly_hours}h/week
              </span>
            </div>
            {activePlan.rationale && (
              <p className="text-xs text-muted-foreground leading-relaxed bg-foreground/5 p-3.5 rounded-2xl border border-border/40">
                {activePlan.rationale}
              </p>
            )}
          </div>

          <div className="space-y-3">
            {activePlan.sessions.map((s) => (
              <div
                key={s.id}
                className={`glass p-5 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  s.status === "done"
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : s.status === "skipped"
                      ? "border-border/40 opacity-60"
                      : "border-border/60"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-primary/15 text-primary border border-primary/20">
                      {s.session_type.replace(/_/g, " ")}
                    </span>
                    <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                      <Clock size={11} /> {formatWatTime(s.starts_at)} WAT
                    </span>
                  </div>
                  <h3 className="font-bold text-sm">{s.title}</h3>
                  {s.notes && <p className="text-xs text-muted-foreground">{s.notes}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() =>
                      void handleUpdateSessionStatus(
                        s.id,
                        s.status === "done" ? "scheduled" : "done"
                      )
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer border ${
                      s.status === "done"
                        ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/40"
                        : "bg-foreground/5 border-border hover:bg-emerald-500/10"
                    }`}
                  >
                    <CheckCircle2 size={13} /> {s.status === "done" ? "Done" : "Mark Done"}
                  </button>

                  {s.status !== "done" && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateSessionStatus(
                          s.id,
                          s.status === "skipped" ? "scheduled" : "skipped"
                        )
                      }
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-foreground/5 border border-border hover:bg-foreground/10 flex items-center gap-1 cursor-pointer"
                    >
                      <SkipForward size={13} /> {s.status === "skipped" ? "Restore" : "Skip"}
                    </button>
                  )}

                  <a
                    href={buildGoogleCalendarSessionUrl({
                      id: s.id,
                      title: s.title,
                      sessionType: s.session_type,
                      startsAt: s.starts_at,
                      endsAt: s.ends_at,
                      notes: s.notes,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20"
                  >
                    Google Cal
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
