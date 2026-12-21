"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlarmClockPlus,
  BookOpen,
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
  Trash2,
} from "lucide-react";
import { useNotifications } from "@/components/notification-provider";
import { resolveOfflineUser } from "@/lib/offline/auth-cache";
import { buildGoogleCalendarSessionUrl, generateStudyPlanIcs } from "@/lib/calendar/ics";
import {
  generateDeterministicSchedule,
  type FreeSlot,
  type TopicSignal,
} from "@/lib/planner/scheduler";
import { buildReplannedSessions } from "@/lib/goals/replan-engine";
import {
  readDemoProfileStorage,
  readDemoStudyPlans,
  readDemoSurveyStorage,
  readLocalAlarms,
  readLocalSyllabi,
  readLocalTopicMastery,
  writeDemoStudyPlans,
  writeLocalAlarms,
  type StoredStudyPlan,
} from "@/utils/demo-storage";
import type {
  StudyAlarmItem,
  StudySessionRow,
  SubjectRow,
  SyllabusDocumentRecord,
  UserTrack,
} from "@/types/database";

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function defaultExamDate(): string {
  const d = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000);
  return d.toISOString().split("T")[0];
}

function buildLocalTopicSignals(params: {
  syllabi: SyllabusDocumentRecord[];
  selectedSyllabusIds: string[];
  subjects: SubjectRow[];
  selectedSubjectIds: string[];
  track: UserTrack;
}): TopicSignal[] {
  const mastery = readLocalTopicMastery();
  const masteryByTitle = new Map(
    mastery.map((m) => [m.topic_title.toLowerCase().trim(), m])
  );

  const signals: TopicSignal[] = [];

  const chosenSyllabi = params.syllabi.filter(
    (s) =>
      s.approval_status === "approved" &&
      (params.selectedSyllabusIds.length === 0 || params.selectedSyllabusIds.includes(s.id))
  );

  for (const syl of chosenSyllabi) {
    for (const topic of syl.topics ?? []) {
      if (topic.is_completed) continue;
      const m = masteryByTitle.get(topic.title.toLowerCase().trim());
      signals.push({
        subjectId: null,
        subjectTitle: syl.course_title,
        topicId: null,
        topicTitle: topic.title,
        accuracyPct: m ? m.mastery_score : topic.verification?.bestPercentage ?? null,
        attemptsCount: m ? m.attempts_count : topic.verification?.attemptsCount ?? 0,
      });
    }
  }

  const chosenSubjects = params.subjects.filter(
    (s) =>
      (params.selectedSubjectIds.length === 0 || params.selectedSubjectIds.includes(s.id)) &&
      (s.track === params.track || s.track === "both")
  );

  if (params.selectedSubjectIds.length > 0 || signals.length === 0) {
    for (const s of chosenSubjects) {
      const m = masteryByTitle.get(`${s.title} core revision`.toLowerCase());
      signals.push({
        subjectId: s.id,
        subjectTitle: s.title,
        topicId: null,
        topicTitle: `${s.title} Core Revision`,
        accuracyPct: m ? m.mastery_score : null,
        attemptsCount: m ? m.attempts_count : 0,
      });
    }
  }

  if (signals.length === 0) {
    signals.push(
      {
        subjectId: null,
        subjectTitle: params.track === "exam_prep" ? "Exam Prep" : "Coursework",
        topicId: null,
        topicTitle: "Core Concepts & Active Recall",
        accuracyPct: null,
        attemptsCount: 0,
      },
      {
        subjectId: null,
        subjectTitle: params.track === "exam_prep" ? "Exam Prep" : "Coursework",
        topicId: null,
        topicTitle: "Past Questions & Timed Practice",
        accuracyPct: null,
        attemptsCount: 0,
      }
    );
  }

  return signals;
}

export default function StudyPlanPage() {
  const { notify, openPanel } = useNotifications();
  const [isDemo, setIsDemo] = useState<boolean>(true);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [syllabi, setSyllabi] = useState<SyllabusDocumentRecord[]>([]);
  const [plans, setPlans] = useState<StoredStudyPlan[]>([]);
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
  const [selectedSyllabusIds, setSelectedSyllabusIds] = useState<string[]>([]);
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

        // Seed preferences from survey blueprint & demo profile
        const survey = readDemoSurveyStorage().surveyProfile;
        const demoProf = readDemoProfileStorage();
        if (active) {
          if (demoProf.track) setTrack(demoProf.track);
          if (demoProf.examDate && /^\d{4}-\d{2}-\d{2}$/.test(demoProf.examDate)) {
            setExamDate(demoProf.examDate);
          }
          if (survey?.sessionMinutes) {
            const snapped = [45, 60, 90, 120].reduce((best, val) =>
              Math.abs(val - survey.sessionMinutes!) < Math.abs(best - survey.sessionMinutes!)
                ? val
                : best
            );
            setSlotDuration(snapped);
          }
          if (survey?.defaultAlarmTime) {
            const hour = Number.parseInt(survey.defaultAlarmTime.split(":")[0] ?? "", 10);
            if (Number.isFinite(hour) && hour >= 5 && hour <= 22) {
              setStartHour(hour);
            }
          }
        }

        // Load local approved syllabi immediately
        const localSyllabi = readLocalSyllabi();
        if (active && localSyllabi.length > 0) {
          setSyllabi(localSyllabi);
        }

        // Load cached local study plans immediately for instant UX / offline resilience
        const cachedPlans = readDemoStudyPlans();
        if (active && cachedPlans.length > 0) {
          setPlans(cachedPlans);
          setActivePlanId(cachedPlans[0].id);
        }

        if (navigator.onLine) {
          if (!demoMode) {
            const [profileRes, sylRes] = await Promise.all([
              fetch("/api/v1/me", { cache: "no-store" }),
              fetch("/api/v1/syllabi", { cache: "no-store" }),
            ]);
            if (profileRes.ok) {
              const profileData = (await profileRes.json()) as {
                profile?: { track?: UserTrack; exam_date?: string };
              };
              if (active && profileData.profile?.track) {
                setTrack(profileData.profile.track);
              }
              if (
                active &&
                profileData.profile?.exam_date &&
                /^\d{4}-\d{2}-\d{2}$/.test(profileData.profile.exam_date)
              ) {
                setExamDate(profileData.profile.exam_date);
              }
            }
            if (sylRes.ok) {
              const sylData = await sylRes.json();
              if (active && Array.isArray(sylData.syllabi) && sylData.syllabi.length > 0) {
                const seen = new Set(sylData.syllabi.map((d: SyllabusDocumentRecord) => d.id));
                setSyllabi([
                  ...sylData.syllabi,
                  ...localSyllabi.filter((ls) => !seen.has(ls.id)),
                ]);
              }
            }
          }

          try {
            const subRes = await fetch("/api/v1/subjects", { cache: "no-store" });
            if (subRes.ok) {
              const subData = await subRes.json();
              if (active && Array.isArray(subData.subjects)) {
                setSubjects(subData.subjects);
              }
            }
          } catch {
            // Optional published subjects
          }
        }

        if (!demoMode && navigator.onLine) {
          try {
            const res = await fetch("/api/v1/study-plans", { cache: "no-store" });
            if (res.ok) {
              const data = await res.json();
              if (active && Array.isArray(data.plans) && data.plans.length > 0) {
                setPlans(data.plans);
                setActivePlanId(data.plans[0].id);
                writeDemoStudyPlans(data.plans);
              }
            }
          } catch {
            // Keep local cached plans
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
  const approvedSyllabi = syllabi.filter((s) => s.approval_status === "approved");

  const persistLocalPlans = (next: StoredStudyPlan[]) => {
    setPlans(next);
    writeDemoStudyPlans(next);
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

  const toggleSyllabus = (id: string) => {
    setSelectedSyllabusIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const createLocalPlan = (freeSlots: FreeSlot[], reasonPrefix?: string) => {
    const topicSignals = buildLocalTopicSignals({
      syllabi,
      selectedSyllabusIds,
      subjects,
      selectedSubjectIds,
      track,
    });

    const { sessions: draftSessions, rationale } = generateDeterministicSchedule({
      examDate,
      weeklyHours,
      freeSlots,
      topics: topicSignals,
    });

    const planId = `local-plan-${Date.now()}`;
    const now = new Date().toISOString();
    const newPlan: StoredStudyPlan = {
      id: planId,
      user_id: isDemo ? "demo" : "local",
      title: title.trim(),
      track,
      exam_date: examDate,
      weekly_hours: weeklyHours,
      free_slots: freeSlots,
      status: "active",
      rationale: reasonPrefix ? `${reasonPrefix} ${rationale}` : rationale,
      created_at: now,
      updated_at: now,
      sessions: draftSessions.map((s, idx) => ({
        id: `${planId}-sess-${idx}`,
        plan_id: planId,
        user_id: isDemo ? "demo" : "local",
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

    persistLocalPlans([newPlan, ...plans]);
    setActivePlanId(newPlan.id);
    return newPlan;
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
      if (isDemo || !navigator.onLine) {
        createLocalPlan(freeSlots);
        const msg = "Study plan generated from your active courses and saved on this device!";
        setNotice(msg);
        notify({ title: "Study plan ready", body: msg, category: "achievement" });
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
            syllabus_ids: selectedSyllabusIds.length > 0 ? selectedSyllabusIds : undefined,
            free_slots: freeSlots,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          // Graceful offline/local fallback if remote DB tables aren't migrated yet
          createLocalPlan(freeSlots, "Saved locally (offline fallback).");
          const fallbackMsg =
            "Study plan created locally on this device so you can start right away.";
          setNotice(fallbackMsg);
          notify({ title: "Saved locally", body: fallbackMsg, category: "info" });
          return;
        }
        const created: StoredStudyPlan = {
          ...data.plan,
          sessions: data.sessions ?? [],
        };
        const nextPlans = [created, ...plans];
        persistLocalPlans(nextPlans);
        setActivePlanId(created.id);
        setNotice("Personalized study plan generated and saved!");
        notify({
          title: "Study plan created",
          body: `${created.sessions.length} sessions scheduled for "${created.title}".`,
          category: "achievement",
        });
      }
    } catch {
      createLocalPlan(freeSlots);
      const msg = "Study plan created locally while offline.";
      setNotice(msg);
      notify({ title: "Plan saved locally", body: msg, category: "info" });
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

    persistLocalPlans(updatedPlans);

    if (isDemo || activePlan.id.startsWith("local-plan-") || !navigator.onLine) {
      return;
    }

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
        throw new Error("Could not sync status update to server.");
      }
    } catch (err) {
      notify({
        title: "Saved locally",
        body: err instanceof Error ? err.message : "Status updated on this device.",
        category: "warning",
        persist: false,
      });
    }
  };

  const handleReplan = async () => {
    if (!activePlan) return;
    setReplanning(true);
    setNotice(null);

    const runLocalReplan = () => {
      const mastery = readLocalTopicMastery();
      const syllabusTopics = approvedSyllabi.flatMap((s) =>
        (s.topics ?? []).filter((t) => !t.is_completed).map((t) => t.title)
      );
      const replan = buildReplannedSessions({
        sessions: activePlan.sessions,
        mastery,
        weeklyHours: Number(activePlan.weekly_hours) || 10,
        syllabusTopicTitles: syllabusTopics,
      });
      // Keep ONLY completed sessions so replanning NEVER duplicates scheduled or skipped blocks
      const completedSessions = activePlan.sessions.filter((s) => s.status === "done");
      const regenerated: StudySessionRow[] = replan.updatedSessions.map((s) => ({
        id: s.id,
        plan_id: activePlan.id,
        user_id: activePlan.user_id,
        subject_id: null,
        topic_id: null,
        title: s.title,
        session_type: s.session_type,
        starts_at: s.starts_at,
        ends_at: s.ends_at,
        status: s.status,
        notes: s.notes,
        created_at: new Date().toISOString(),
      }));
      persistLocalPlans(
        plans.map((p) =>
          p.id === activePlan.id
            ? { ...p, rationale: replan.rationale, sessions: [...completedSessions, ...regenerated] }
            : p
        )
      );
      setNotice(replan.rationale);
      notify({
        title: "Schedule re-planned",
        body: replan.rationale,
        category: "achievement",
      });
    };

    try {
      if (isDemo || activePlan.id.startsWith("local-plan-") || !navigator.onLine) {
        runLocalReplan();
      } else {
        const res = await fetch(
          `/api/v1/study-plans/${encodeURIComponent(activePlan.id)}`,
          { method: "POST" }
        );
        if (!res.ok) {
          runLocalReplan();
          return;
        }
        const data = await res.json();
        const updatedPlan: StoredStudyPlan = {
          ...data.plan,
          sessions: Array.isArray(data.sessions) ? data.sessions : [],
        };
        persistLocalPlans(
          plans.map((p) => (p.id === activePlan.id ? updatedPlan : p))
        );
        const msg = updatedPlan.rationale || "Schedule re-planned around weak topics cleanly!";
        setNotice(msg);
        notify({ title: "Schedule re-planned", body: msg, category: "achievement" });
      }
    } catch {
      runLocalReplan();
    } finally {
      setReplanning(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    const remaining = plans.filter((p) => p.id !== planId);
    persistLocalPlans(remaining);
    if (activePlanId === planId) {
      setActivePlanId(remaining[0]?.id ?? null);
    }
    notify({
      title: "Study plan removed",
      body: "The selected plan has been deleted.",
      category: "info",
      persist: false,
    });
    if (!isDemo && !planId.startsWith("local-plan-") && navigator.onLine) {
      try {
        await fetch(`/api/v1/study-plans/${encodeURIComponent(planId)}`, {
          method: "DELETE",
        });
      } catch {
        // Already removed locally
      }
    }
  };

  const handleAddAlarmForSession = (session: StudySessionRow) => {
    const dt = new Date(session.starts_at);
    const hh = String(dt.getHours()).padStart(2, "0");
    const mm = String(dt.getMinutes()).padStart(2, "0");
    const day = dt.getDay();

    const alarm: StudyAlarmItem = {
      id: `alarm-sess-${session.id}`,
      label: session.title,
      timeOfDay: `${hh}:${mm}`,
      daysOfWeek: [day],
      enabled: true,
      leadMinutes: 15,
      soundEnabled: true,
      targetHref: "/study-plan",
      createdAt: new Date().toISOString(),
    };

    const existing = readLocalAlarms().filter((a) => a.id !== alarm.id);
    writeLocalAlarms([alarm, ...existing]);
    window.dispatchEvent(new Event("passam-alarms-updated"));

    notify({
      title: "Study alarm set",
      body: `Reminder set for ${hh}:${mm} (${DAY_LABELS[day]}) for "${session.title}".`,
      category: "alarm",
      actionHref: "/study-plan",
      actionLabel: "Open Planner",
    });
  };

  const handleDownloadIcs = () => {
    if (!activePlan) return;
    if (!isDemo && !activePlan.id.startsWith("local-plan-") && navigator.onLine) {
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
        leadMinutes: 15,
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
    notify({
      title: "Calendar exported",
      body: "Downloaded .ics file with 15-minute study reminders.",
      category: "achievement",
      persist: false,
    });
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
          <h1 className="text-3xl font-extrabold tracking-tight">Study Planner</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Builds weekly study blocks from your approved curricula and weak topics, with study-time
            alarms and .ics calendar reminders.
          </p>
        </div>

        {activePlan && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleReplan}
              disabled={replanning}
              className="px-4 py-2 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw size={13} className={replanning ? "animate-spin" : ""} />
              Re-plan
            </button>
            <button
              type="button"
              onClick={handleDownloadIcs}
              className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5 hover:opacity-95 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download size={13} /> Export .ics
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer size={13} /> Print / PDF
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="p-4 rounded-2xl glass border border-primary/30 text-xs font-semibold flex items-center justify-between gap-3 print:hidden">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer text-primary font-bold shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Plan Builder Form */}
      <form
        onSubmit={handleCreatePlan}
        className="glass p-6 md:p-7 rounded-3xl border border-primary/20 bg-primary/5 space-y-5 print:hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-primary/15 text-primary">
              <CalendarPlus size={18} />
            </div>
            <div>
              <h2 className="font-extrabold text-base text-primary">Build Weekly Study Plan</h2>
              <p className="text-xs text-muted-foreground">
                Pick your courses, exam date, weekly hours, and preferred study days.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openPanel("alarms")}
            className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <AlarmClockPlus size={14} /> Manage Alarms
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2 space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">
              Plan Title
            </label>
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
            <label className="text-[10px] font-bold uppercase text-muted-foreground">
              Target Exam Date
            </label>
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
            <label className="text-[10px] font-bold uppercase text-muted-foreground tabular-nums">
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
            <label className="text-[10px] font-bold uppercase text-muted-foreground">
              Preferred Start Hour (WAT)
            </label>
            <select
              value={startHour}
              onChange={(e) => setStartHour(Number(e.target.value))}
              className="w-full bg-background border border-border rounded-xl px-3.5 py-2 text-xs font-semibold dark:bg-zinc-900"
            >
              {[5, 6, 7, 8, 10, 12, 14, 16, 17, 18, 19, 20, 21, 22].map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:00
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">
              Block Length
            </label>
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

        {approvedSyllabi.length > 0 ? (
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase text-muted-foreground">
              Include Your Curriculum Courses (optional — defaults to all approved)
            </p>
            <div className="flex flex-wrap gap-2">
              {approvedSyllabi.map((syl) => (
                <button
                  key={syl.id}
                  type="button"
                  onClick={() => toggleSyllabus(syl.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border ${
                    selectedSyllabusIds.includes(syl.id)
                      ? "bg-primary/20 text-primary border-primary/40"
                      : "bg-foreground/5 border-border text-muted-foreground"
                  }`}
                >
                  <BookOpen size={12} />
                  {syl.course_code ? `${syl.course_code} · ` : ""}
                  {syl.course_title}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2">
            <span>Tip: Add a course in Curriculum so PassAm schedules your exact topics.</span>
            <Link href="/curriculum" className="text-primary font-bold hover:underline">
              Open Curriculum →
            </Link>
          </div>
        )}

        {subjects.length > 0 && (
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase text-muted-foreground">
              Extra Library Subjects (optional)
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
            className="px-6 py-3 rounded-xl bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-95 disabled:opacity-50 cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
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
            Create your first schedule above to prioritize weak topics and set study-time alarms.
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
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold">{activePlan.title}</h2>
                <p className="text-xs font-semibold text-muted-foreground mt-0.5 tabular-nums">
                  Exam Date: {activePlan.exam_date} · {activePlan.weekly_hours}h/week ·{" "}
                  {activePlan.sessions.filter((s) => s.status === "done").length}/
                  {activePlan.sessions.length} done
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleDeletePlan(activePlan.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border/60 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-destructive hover:border-destructive/40 cursor-pointer print:hidden whitespace-nowrap shrink-0"
              >
                <Trash2 size={13} /> Delete Plan
              </button>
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
                      ? "border-border/40 opacity-65"
                      : "border-border/60"
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                    <span className="font-bold uppercase text-primary">
                      {s.session_type.replace(/_/g, " ")}
                    </span>
                    <span>·</span>
                    <span className="font-semibold flex items-center gap-1 tabular-nums">
                      <Clock size={12} /> {formatWatTime(s.starts_at)} WAT
                    </span>
                    {s.status === "rescheduled" && (
                      <>
                        <span>·</span>
                        <span className="font-bold text-amber-400">Rescheduled</span>
                      </>
                    )}
                  </div>
                  <h3 className="font-bold text-sm text-foreground">{s.title}</h3>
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
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer border whitespace-nowrap shrink-0 ${
                      s.status === "done"
                        ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/40"
                        : "bg-foreground/5 border-border hover:bg-emerald-500/10"
                    }`}
                  >
                    <CheckCircle2 size={13} /> {s.status === "done" ? "Done" : "Mark Done"}
                  </button>

                  {s.status !== "done" && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAddAlarmForSession(s)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-foreground/5 border border-border hover:border-primary/40 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <AlarmClockPlus size={13} className="text-primary" /> Set Alarm
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateSessionStatus(
                            s.id,
                            s.status === "skipped" ? "scheduled" : "skipped"
                          )
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-foreground/5 border border-border hover:bg-foreground/10 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <SkipForward size={13} /> {s.status === "skipped" ? "Restore" : "Skip"}
                      </button>
                    </>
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
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 whitespace-nowrap shrink-0"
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
