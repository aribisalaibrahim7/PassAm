"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/utils/supabase/client";
import {
  Target,
  TrendingUp,
  Clock,
  ArrowRight,
  GraduationCap,
  Sparkles,
  BrainCircuit,
  CalendarPlus,
  Check,
  CheckCircle2,
  Circle,
  BookOpenCheck,
  RotateCcw,
  X,
  Download,
  Flame,
  MessageSquare,
} from "lucide-react";
import Link from "next/link";
import { useNotifications } from "@/components/notification-provider";
import { calculateStreakUpdate } from "@/utils/streak";
import { migrateLegacyMetadata } from "@/utils/supabase/migrator";
import { setPassamCookie, buildCookieProfile, readCookieProfile } from "@/utils/cookies";
import {
  readDemoProfileStorage,
  mergeDemoProfileStorage,
  readDemoArraysStorage,
  mergeDemoArraysStorage,
  readDemoSurveyStorage,
  parseOfflineChatSessions,
  readLocalSyllabi,
  readLocalTopicMastery,
  readLocalRevisionQueue,
  readTodayDoneTasks,
  toggleTodayDoneTask,
  type DemoArraysStorage,
  type OfflineChatSession,
  type SurveyProfile,
} from "@/utils/demo-storage";
import {
  getOnlineStatusServerSnapshot,
  getOnlineStatusSnapshot,
  subscribeToOnlineStatus,
} from "@/utils/browser-state";
import { generateAdaptiveRecommendations } from "@/lib/adaptive/recommendation-engine";
import { isRevisionItemDue } from "@/lib/adaptive/revision-engine";
import {
  calculateRequiredFutureGpa,
  computeExamReadiness,
  evaluateDegreeClassification,
} from "@/lib/goals/cgpa-calculator";
import { getGradingProfileForInstitution } from "@/lib/institutions/directory";
import type { LearningRecommendationRecord, StudentCategory } from "@/types/database";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface DashboardClientProps {
  user: {
    email: string;
    name: string;
    track: "university" | "exam_prep";
    studentCategory?: StudentCategory;
    institutionId?: string | null;
    university: string;
    classLevel: string;
    targetExam: string;
    targetGpa: string;
    currentGpa: string;
    gpaScale: string;
    completedCredits?: number;
    remainingCredits?: number;
    examDate?: string;
    examSubjects?: string[];
    hasTakenSurvey: boolean;
    surveyProfile: SurveyProfile | null;
    studyStreak: number;
    lastStudyDate?: string;
    cardsMastered: number;
    recentSessions: NonNullable<DemoArraysStorage["recentSessions"]>;
    quizAttempts: NonNullable<DemoArraysStorage["quizAttempts"]>;
    upcomingEvents: NonNullable<DemoArraysStorage["upcomingEvents"]>;
    isDemo: boolean;
  };
}

type DashboardEvent = NonNullable<DemoArraysStorage["upcomingEvents"]>[number];
type DashboardSession = NonNullable<DemoArraysStorage["recentSessions"]>[number];

interface DashboardOverviewState {
  studentCategory: StudentCategory;
  syllabiCount: number;
  syllabusCoveragePct: number;
  dueRevisionCount: number;
  masteredTopicsCount: number;
  recommendations: LearningRecommendationRecord[];
  requiredFutureGpa: number | null;
  trajectoryFeasible: boolean;
  trajectoryStatus: string;
  trajectorySummary: string;
  currentStanding: string;
  maxScale: number;
  readinessPct: number;
  readinessBand: string;
  examDate: string;
}

function getRecommendationHref(rec: LearningRecommendationRecord): string {
  switch (rec.action_type) {
    case "spaced_revision":
      return "/revision";
    case "prerequisite_review":
      return "/curriculum";
    case "timed_exam":
      return "/assessments?mode=exam";
    case "guided_lesson":
      return `/study?topic=${encodeURIComponent(rec.title)}`;
    case "practice_quiz":
    default:
      return rec.id.startsWith("rec-diag-") || rec.id === "rec-first-diagnostic"
        ? "/assessments?mode=diagnostic"
        : "/assessments?mode=practice";
  }
}
function subscribeToNotificationPermission(callback: () => void): () => void {
  window.addEventListener("notification-permission-change", callback);
  document.addEventListener("visibilitychange", callback);
  return () => {
    window.removeEventListener("notification-permission-change", callback);
    document.removeEventListener("visibilitychange", callback);
  };
}

function getNotificationPermissionSnapshot(): NotificationPermission {
  return "Notification" in window ? Notification.permission : "default";
}

function getNotificationPermissionServerSnapshot(): NotificationPermission {
  return "default";
}

export function DashboardClient({ user }: DashboardClientProps) {
  const supabase = createClient();
  const { notify, openPanel } = useNotifications();

  // Live states synced from initial user (and localStorage for demo mode)
  const [upcomingEvents, setUpcomingEvents] = useState<DashboardEvent[]>(user.upcomingEvents);
  const [currentGpa, setCurrentGpa] = useState(user.currentGpa);
  const [targetGpa, setTargetGpa] = useState(user.targetGpa);
  const [studyStreak, setStudyStreak] = useState(user.studyStreak);
  const [cardsMastered, setCardsMastered] = useState(user.cardsMastered);
  const [hasTakenSurvey, setHasTakenSurvey] = useState(user.hasTakenSurvey);
  const [surveyProfile, setSurveyProfile] = useState<SurveyProfile | null>(user.surveyProfile);
  const [recentSessions, setRecentSessions] = useState<DashboardSession[]>(user.recentSessions);
  const [chatHistory, setChatHistory] = useState<OfflineChatSession[]>([]);
  const [nowTs] = useState<number>(() => Date.now());
  const isOnline = useSyncExternalStore(
    subscribeToOnlineStatus,
    getOnlineStatusSnapshot,
    getOnlineStatusServerSnapshot
  );
  const notificationPermission = useSyncExternalStore(
    subscribeToNotificationPermission,
    getNotificationPermissionSnapshot,
    getNotificationPermissionServerSnapshot
  );

  // Form States for Scheduling
  const [isAddingEvent, setIsAddingEvent] = useState(false);
  const [eventTitle, setEventTitle] = useState("");
  const [eventType, setEventType] = useState<"Test" | "Exam" | "Reading Session">("Reading Session");
  const [eventTime, setEventTime] = useState("");
  const [eventDuration, setEventDuration] = useState("60");
  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Push Notifications and Progress Report States
  const [emailHtml, setEmailHtml] = useState<string>("");
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [isLoadingEmail, setIsLoadingEmail] = useState(false);

  // PWA Install Prompt State
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [pwaPlatformTab, setPwaPlatformTab] = useState<"android" | "ios">("android");

  // Adaptive Overview & Today's Focus State
  const initialCategory: StudentCategory =
    user.studentCategory ?? (user.track === "exam_prep" ? "secondary" : "university");
  const initialScale =
    Number(user.gpaScale) > 0
      ? Number(user.gpaScale)
      : initialCategory === "polytechnic"
        ? 4.0
        : 5.0;
  const [todayDoneMap, setTodayDoneMap] = useState<Record<string, string>>({});
  const [overview, setOverview] = useState<DashboardOverviewState>(() => {
    const initialTrajectory = calculateRequiredFutureGpa({
      currentCgpa: Number(user.currentGpa) || 0,
      targetCgpa: Number(user.targetGpa) || 0,
      completedCredits: user.completedCredits ?? 30,
      remainingCredits: user.remainingCredits ?? 30,
      maxScale: initialScale,
    });
    const profile = getGradingProfileForInstitution(user.institutionId, initialCategory);
    return {
      studentCategory: initialCategory,
      syllabiCount: 0,
      syllabusCoveragePct: 0,
      dueRevisionCount: 0,
      masteredTopicsCount: 0,
      recommendations: generateAdaptiveRecommendations({
        syllabi: [],
        mastery: [],
        revisionQueue: [],
        examDate: user.examDate,
        studentCategory: initialCategory,
      }),
      requiredFutureGpa: initialTrajectory.requiredFutureGpa,
      trajectoryFeasible: initialTrajectory.feasible,
      trajectoryStatus: initialTrajectory.status,
      trajectorySummary: initialTrajectory.summary,
      currentStanding: evaluateDegreeClassification(
        Number(user.currentGpa) || 0,
        profile.classifications
      ),
      maxScale: profile.max_scale,
      readinessPct: 0,
      readinessBand: "Early Stage",
      examDate: user.examDate ?? "",
    };
  });

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
  }, []);

  const handleRequestNotificationPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      notify({
        title: "Browser alerts unsupported",
        body: "Use PassAm's in-app study alarms and .ics calendar reminders instead.",
        category: "warning",
      });
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      window.dispatchEvent(new Event("notification-permission-change"));

      if (permission === "granted") {
        notify({
          title: "Browser notifications enabled",
          body: "PassAm will alert you about study alarms, assessments, and daily goals.",
          category: "achievement",
        });
        new Notification("PassAm Alerts Enabled", {
          body: "You'll now receive study session alerts and assessment reminders.",
        });
      } else {
        notify({
          title: "Notifications paused",
          body: "In-app toast alerts and study-time alarm popups remain active.",
          category: "info",
        });
      }
    } catch {
      notify({
        title: "Could not request permission",
        body: "Open browser settings to allow notifications, or rely on in-app alarms.",
        category: "warning",
      });
    }
  };

  const triggerBrowserNotification = () => {
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      new Notification("Streak Maintained!", {
        body: `Keep it up, ${user.name}! Your current study streak is at ${studyStreak} days.`,
      });
    }
  };

  const handleSendProgressEmail = async () => {
    setIsLoadingEmail(true);
    const isSchoolOrExam =
      overview.studentCategory === "secondary" ||
      overview.studentCategory === "external_exam" ||
      user.track === "exam_prep";
    try {
      const res = await fetch("/api/daily-reminder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: user.name,
          email: user.email,
          ...(isSchoolOrExam
            ? { track: "exam_prep" }
            : {
                track: "university",
                gpa: currentGpa,
                targetGpa: targetGpa,
                gpaScale: user.gpaScale || "5.0",
              }),
          classLevel: user.classLevel,
          targetExam: user.targetExam,
          studyStreak: studyStreak,
          cardsMastered: cardsMastered,
          upcomingEvents: upcomingEvents,
        }),
      });
      const data = await res.json();
      if (res.ok && data.html) {
        setEmailHtml(data.html);
        setIsEmailModalOpen(true);
        triggerBrowserNotification();
      } else {
        notify({
          title: "Digest failed",
          body: data.error || "Failed to compile progress report.",
          category: "warning",
          persist: false,
        });
      }
    } catch {
      notify({
        title: "Could not load digest",
        body: "Check your connection and try again.",
        category: "warning",
        persist: false,
      });
    } finally {
      setIsLoadingEmail(false);
    }
  };

  const handleInstallPwa = async () => {
    if (installPromptEvent) {
      try {
        await installPromptEvent.prompt();
        const choice = await installPromptEvent.userChoice;
        if (choice.outcome === "accepted") {
          setInstallPromptEvent(null);
          return;
        }
      } catch (err) {
        console.error("PWA install prompt failed:", err);
      }
    }
    setIsInstallModalOpen(true);
  };

  // Auto-check and update calendar-day study streak on dashboard mount
  useEffect(() => {
    async function checkDailyStreak() {
      // For demo users, hydrate from localStorage FIRST so streak isn't reset to 1
      const demoStored = user.isDemo ? readDemoProfileStorage() : null;
      const baseStreak = user.isDemo ? (demoStored?.studyStreak ?? 0) : user.studyStreak;
      const baseLastDate = user.isDemo ? (demoStored?.lastStudyDate ?? "") : user.lastStudyDate;

      if (user.isDemo && demoStored) {
        if (demoStored.cardsMastered !== undefined) setCardsMastered(demoStored.cardsMastered);
        if (demoStored.currentGpa) setCurrentGpa(demoStored.currentGpa);
        if (demoStored.targetGpa) setTargetGpa(demoStored.targetGpa);
      }

      const { streak: updatedStreak, lastStudyDate: updatedDate, shouldUpdate } = calculateStreakUpdate(
        baseStreak,
        baseLastDate
      );

      setStudyStreak(updatedStreak);

      if (shouldUpdate) {
        try {
          if (user.isDemo) {
            mergeDemoProfileStorage({
              studyStreak: updatedStreak,
              lastStudyDate: updatedDate,
            });
            const existing = readCookieProfile();
            setPassamCookie("passam_demo_profile", JSON.stringify(buildCookieProfile(existing)), 7);
          } else {
            const { error } = await supabase.auth.updateUser({
              data: {
                study_streak: updatedStreak,
                last_study_date: updatedDate,
              }
            });
            if (error) throw error;
          }
        } catch (err) {
          console.error("Failed to update daily usage streak:", err);
        }
      }
    }

    checkDailyStreak();
  }, [user.isDemo, user.studyStreak, user.lastStudyDate, supabase]);

  // Fetch upcoming events, recent sessions, survey profile, chat history & adaptive overview on mount
  useEffect(() => {
    async function loadDashboardData() {
      setTodayDoneMap(readTodayDoneTasks());

      const computeLocalOverview = (override?: {
        category?: StudentCategory;
        institutionId?: string | null;
        curGpa?: number;
        tarGpa?: number;
        completedCr?: number;
        remainingCr?: number;
        examDt?: string;
      }): DashboardOverviewState => {
        const demoProf = user.isDemo ? readDemoProfileStorage() : {};
        const category: StudentCategory =
          override?.category ?? demoProf.studentCategory ?? initialCategory;
        const instId = override?.institutionId ?? demoProf.institutionId ?? user.institutionId ?? null;
        const curGpaVal = override?.curGpa ?? (Number(demoProf.currentGpa ?? user.currentGpa) || 0);
        const tarGpaVal = override?.tarGpa ?? (Number(demoProf.targetGpa ?? user.targetGpa) || 0);
        const compCr = override?.completedCr ?? demoProf.completedCredits ?? user.completedCredits ?? 30;
        const remCr = override?.remainingCr ?? demoProf.remainingCredits ?? user.remainingCredits ?? 30;
        const examDt = override?.examDt ?? demoProf.examDate ?? user.examDate ?? "";

        const syllabi = readLocalSyllabi();
        const mastery = readLocalTopicMastery();
        const revQueue = readLocalRevisionQueue();
        const now = new Date();
        const dueRevisionCount = revQueue.filter((item) => isRevisionItemDue(item, now)).length;
        const recommendations = generateAdaptiveRecommendations({
          syllabi,
          mastery,
          revisionQueue: revQueue,
          examDate: examDt,
          studentCategory: category,
          now,
        });

        const totalTopics = syllabi.reduce((acc, s) => acc + (s.topics?.length ?? 0), 0);
        const completedTopics = syllabi.reduce(
          (acc, s) => acc + (s.topics?.filter((t) => t.is_completed).length ?? 0),
          0
        );
        const syllabusCoveragePct =
          totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;
        const avgMastery =
          mastery.length > 0
            ? Math.round(mastery.reduce((acc, m) => acc + m.mastery_score, 0) / mastery.length)
            : 0;
        const masteredTopicsCount = mastery.filter((m) => m.is_mastered).length;
        const readiness = computeExamReadiness({
          avgAccuracyPct: avgMastery,
          syllabusCoveragePct,
          masteredTopicsCount,
          totalTopicsCount: Math.max(totalTopics, mastery.length),
        });

        const grading = getGradingProfileForInstitution(instId, category);
        const traj = calculateRequiredFutureGpa({
          currentCgpa: curGpaVal,
          targetCgpa: tarGpaVal,
          completedCredits: compCr,
          remainingCredits: remCr,
          maxScale: grading.max_scale,
        });

        return {
          studentCategory: category,
          syllabiCount: syllabi.length,
          syllabusCoveragePct,
          dueRevisionCount,
          masteredTopicsCount,
          recommendations,
          requiredFutureGpa: traj.requiredFutureGpa,
          trajectoryFeasible: traj.feasible,
          trajectoryStatus: traj.status,
          trajectorySummary: traj.summary,
          currentStanding: evaluateDegreeClassification(curGpaVal, grading.classifications),
          maxScale: grading.max_scale,
          readinessPct: readiness.readinessPct,
          readinessBand: readiness.band,
          examDate: examDt,
        };
      };

      if (user.isDemo) {
        try {
          const parsed = readDemoArraysStorage();
          if (parsed.upcomingEvents) setUpcomingEvents(parsed.upcomingEvents);
          if (parsed.recentSessions) setRecentSessions(parsed.recentSessions);

          const demoSurvey = readDemoSurveyStorage();
          if (demoSurvey.hasTakenSurvey) {
            setHasTakenSurvey(true);
            setSurveyProfile(demoSurvey.surveyProfile);
          }

          const rawChats = localStorage.getItem("passam_chat_sessions");
          if (rawChats) {
            setChatHistory(parseOfflineChatSessions(JSON.parse(rawChats)));
          }
          setOverview(computeLocalOverview());
        } catch (e) {
          console.error("Failed to load demo arrays:", e);
        }
      } else {
        try {
          // 1. Run migration if user has legacy bloated metadata
          const { data: { user: authUser } } = await supabase.auth.getUser();
          if (authUser) {
            await migrateLegacyMetadata(authUser, supabase);
          }

          // 2. Fetch events from dedicated table
          const { data: dbEvents, error: eventsErr } = await supabase
            .from("upcoming_events")
            .select("*")
            .order("time", { ascending: true });

          if (dbEvents && !eventsErr) {
            setUpcomingEvents(
              dbEvents.map((ev) => ({
                id: ev.id,
                title: ev.title,
                type: ev.type,
                time: ev.time,
                duration: ev.duration,
              }))
            );
          }

          // 3. Fetch recent sessions from dedicated table
          const { data: dbSessions, error: sessionsErr } = await supabase
            .from("recent_sessions")
            .select("*")
            .order("created_at", { ascending: false });

          if (dbSessions && !sessionsErr) {
            setRecentSessions(dbSessions);
          }

          // 4. Fetch chat sessions from dedicated table
          const { data: dbChats, error: chatsErr } = await supabase
            .from("chat_sessions")
            .select("id, title, messages, created_at")
            .order("created_at", { ascending: false })
            .limit(5);

          if (dbChats && !chatsErr) {
            setChatHistory(parseOfflineChatSessions(dbChats));
          }

          // 5. Fetch adaptive dashboard overview (with offline fallback)
          if (navigator.onLine) {
            const ovRes = await fetch("/api/v1/dashboard/overview", { cache: "no-store" });
            if (ovRes.ok) {
              const ov = await ovRes.json();
              setOverview({
                studentCategory: ov.studentCategory ?? initialCategory,
                syllabiCount: ov.syllabiCount ?? 0,
                syllabusCoveragePct: ov.syllabusCoveragePct ?? 0,
                dueRevisionCount: ov.dueRevisionCount ?? 0,
                masteredTopicsCount: ov.masteredTopicsCount ?? 0,
                recommendations: Array.isArray(ov.recommendations)
                  ? ov.recommendations
                  : computeLocalOverview().recommendations,
                requiredFutureGpa: ov.cgpaTrajectory?.requiredFutureGpa ?? null,
                trajectoryFeasible: ov.cgpaTrajectory?.feasible ?? true,
                trajectoryStatus: ov.cgpaTrajectory?.status ?? "on_track",
                trajectorySummary: ov.cgpaTrajectory?.summary ?? "",
                currentStanding: ov.cgpaTrajectory?.currentStanding ?? "",
                maxScale: ov.cgpaTrajectory?.maxScale ?? initialScale,
                readinessPct: ov.examReadiness?.readinessPct ?? 0,
                readinessBand: ov.examReadiness?.band ?? "Early Stage",
                examDate: user.examDate ?? "",
              });
            } else {
              setOverview(computeLocalOverview());
            }
          } else {
            setOverview(computeLocalOverview());
          }
        } catch (err) {
          console.error("Failed to fetch dashboard user data from tables:", err);
          setOverview(computeLocalOverview());
        }
      }
    }
    loadDashboardData();
  }, [
    user.isDemo,
    user.institutionId,
    user.currentGpa,
    user.targetGpa,
    user.completedCredits,
    user.remainingCredits,
    user.examDate,
    initialCategory,
    initialScale,
    supabase,
  ]);

  // Quick Scheduler Handlers
  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim() || !eventTime) return;

    setIsSaving(true);
    setSuccessMsg(null);

    const newEvent = {
      id: "ev-" + Date.now(),
      title: eventTitle,
      type: eventType,
      time: eventTime,
      duration: parseInt(eventDuration) || 60,
    };

    const updatedEvents = [...upcomingEvents, newEvent];

    try {
      if (user.isDemo) {
        mergeDemoArraysStorage({ upcomingEvents: updatedEvents });
        setUpcomingEvents(updatedEvents);
        setSuccessMsg("Event added to schedule!");
      } else {
        // Save to real Supabase database table
        const { data: { user: authUser } } = await supabase.auth.getUser();
        if (!authUser) throw new Error("Not authenticated");

        const { error } = await supabase.from("upcoming_events").insert({
          id: newEvent.id,
          user_id: authUser.id,
          title: newEvent.title,
          type: newEvent.type,
          time: new Date(newEvent.time).toISOString(),
          duration: newEvent.duration,
        });

        if (error) throw error;
        setUpcomingEvents(updatedEvents);
        setSuccessMsg("Event synced with Supabase database!");
      }

      // Reset form states
      setEventTitle("");
      setEventTime("");
      setIsAddingEvent(false);
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (error) {
      console.error("Failed to save schedule:", error);
      notify({
        title: "Could not save event",
        body: "Please check your date/time and try again.",
        category: "warning",
        persist: false,
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Google Calendar Integration - Quick Add Link Generator
  const generateGoogleCalendarUrl = (ev: DashboardEvent) => {
    const startDate = new Date(ev.time);
    const endDate = new Date(startDate.getTime() + ev.duration * 60 * 1000);
    
    // Format YYYYMMDDTHHMMSSZ for both dates
    const formatGCalDate = (d: Date) => {
      return d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    };

    const dates = `${formatGCalDate(startDate)}/${formatGCalDate(endDate)}`;
    const details = `PassAm Study Session: Reviewing syllabus and course guidelines for ${ev.title}.`;
    
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ev.title)}&dates=${dates}&details=${encodeURIComponent(details)}&location=PassAm+AI+Study+Hub`;
  };

  // Native Calendar (.ics) Generator & Auto-Downloader
  const downloadIcsFile = (ev: DashboardEvent) => {
    const startDate = new Date(ev.time);
    const endDate = new Date(startDate.getTime() + ev.duration * 60 * 1000);

    const formatIcsDate = (d: Date) => {
      return d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    };

    const icsContent = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//PassAm//NONSGML Study Tracker//EN",
      "BEGIN:VEVENT",
      `UID:${ev.id}@passam.app`,
      `DTSTAMP:${formatIcsDate(new Date())}`,
      `DTSTART:${formatIcsDate(startDate)}`,
      `DTEND:${formatIcsDate(endDate)}`,
      `SUMMARY:${ev.title} (${ev.type})`,
      `DESCRIPTION:ACE your syllabus with PassAm Active recall! Reviewing resources for ${ev.title}.`,
      "LOCATION:PassAm AI Study Hub",
      "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n");

    const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${ev.title.replace(/\s+/g, "_")}_schedule.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Helper date renderer
  const formatEventDate = (dtStr: string) => {
    try {
      const d = new Date(dtStr);
      return d.toLocaleDateString("en-NG", {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return dtStr;
    }
  };

  // Calculate weekly consistency dynamically based on live recentSessions
  const getWeeklyConsistency = () => {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const now = new Date();
    
    // Initialize last 7 days including today (ordered chronologically)
    const last7Days = Array.from({ length: 7 }).map((_, i) => {
      const d = new Date();
      d.setDate(now.getDate() - (6 - i));
      return {
        dateStr: d.toDateString(),
        day: days[d.getDay()],
        sessions: 0,
        completed: false
      };
    });

    recentSessions.forEach(session => {
      if (!session.created_at) return;
      const sDate = new Date(session.created_at);
      const sDateStr = sDate.toDateString();
      const match = last7Days.find(d => d.dateStr === sDateStr);
      if (match) {
        match.sessions += 1;
        match.completed = true;
      }
    });

    return last7Days;
  };

  const weeklyData = getWeeklyConsistency();

  // Combine real Study Hub chat sessions with recent assessment sessions
  const recentChats =
    chatHistory.length > 0
      ? chatHistory.slice(0, 5).map((chat, idx) => {
          const msgs = Array.isArray(chat.messages) ? chat.messages : [];
          const lastMsg = msgs[msgs.length - 1];
          const updatedTs = chat.updatedAt;
          return {
            id: chat.id || String(idx),
            href: `/study?session=${encodeURIComponent(chat.id || "")}`,
            title: chat.title || "AI Tutor Session",
            detail:
              typeof lastMsg?.content === "string" && lastMsg.content.trim()
                ? lastMsg.content.slice(0, 120)
                : "Active recall syllabus exploration",
            time: new Date(updatedTs).toLocaleDateString("en-NG", { month: "short", day: "numeric" }),
            topic: "AI",
          };
        })
      : recentSessions.map((session, idx) => ({
          id: session.id || String(idx),
          href: "/study",
          title: session.title || "AI Tutor Session",
          detail: session.detail || "Active recall syllabus exploration",
          time: session.time || "Active now",
          topic: session.course || "General",
        }));


  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6 md:space-y-8 animate-in fade-in duration-500">
      
      {/* Welcome Hero Banner */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 md:gap-6 p-4 sm:p-6 md:p-8 glass rounded-3xl border border-border/30 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="flex items-center gap-4 relative z-10">
          <div className="p-3.5 bg-primary/10 rounded-2xl text-primary glow-primary">
            <GraduationCap size={32} className="animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">Welcome, {user.name}</h1>
              {user.isDemo && (
                <span className="text-[9px] uppercase font-black bg-primary/20 text-primary border border-primary/30 px-2 py-0.5 rounded-full flex items-center gap-0.5">
                  <Sparkles size={8} className="animate-pulse" /> Demo Mode
                </span>
              )}
              {hasTakenSurvey && surveyProfile && (
                <span className="text-[9px] uppercase font-black bg-accent/20 text-accent border border-accent/30 px-2 py-0.5 rounded-full flex items-center gap-0.5">
                  <BrainCircuit size={8} /> {surveyProfile.archetype}
                </span>
              )}
            </div>
            <p className="text-muted-foreground text-sm font-medium mt-1">
              {user.track === "exam_prep"
                ? [
                    user.classLevel,
                    user.targetExam ? `Preparing for ${user.targetExam}` : "",
                    user.university,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Ready to build your school study streak."
                : user.university
                  ? `Studying at ${user.university}`
                  : "Ready to ace your exams? Let's build your study streak today."}
            </p>
          </div>
        </div>

        <div className={`flex items-center gap-2 text-xs font-bold px-4 py-2 rounded-full border ${
          isOnline
            ? "bg-green-500/10 text-green-400 border-green-500/20"
            : "bg-amber-500/10 text-amber-400 border-amber-500/20"
        }`} style={{ boxShadow: '0 0 15px rgba(34, 197, 94, 0.1)' }}>
          <span className={`w-2.5 h-2.5 rounded-full ${isOnline ? "bg-green-500 animate-pulse" : "bg-amber-500"}`}></span>
          {isOnline ? "Online · Synced" : "Offline Mode · Local Cache Active"}
        </div>
      </div>

      {/* Survey Diagnostic Callout Banner */}
      {!hasTakenSurvey && (
        <div className="p-4 sm:p-6 glass rounded-3xl border border-accent/30 bg-accent/5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 relative overflow-hidden animate-in slide-in-from-top-4 duration-500">
          <div className="absolute top-0 right-0 w-32 h-32 bg-accent/5 rounded-full blur-2xl pointer-events-none"></div>
          <div className="flex items-start gap-4">
            <div className="p-3 bg-accent/10 rounded-2xl text-accent glow-accent mt-0.5">
              <BrainCircuit size={24} className="animate-pulse" />
            </div>
            <div>
              <h3 className="font-extrabold text-lg text-accent">Uncover Your Learning Archetype!</h3>
              <p className="text-xs text-muted-foreground leading-normal mt-1 max-w-xl">
                Take the interactive 2-minute diagnostic survey to let PassAm identify your strengths, weaknesses, and study recommendations.
              </p>
            </div>
          </div>
          <Link
            href="/survey"
            className="w-full md:w-auto bg-accent text-accent-foreground px-6 py-3 rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-accent/95 active:scale-95 transition-all flex items-center justify-center gap-1.5 whitespace-nowrap shadow-lg shadow-accent/20"
          >
            Start Diagnostics <ArrowRight size={14} />
          </Link>
        </div>
      )}

      {/* Today's Focus — Adaptive Next-Action Checklist */}
      <section className="glass p-5 sm:p-6 rounded-3xl border border-primary/25 bg-primary/5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
              Today&apos;s Focus
            </p>
            <h2 className="text-lg font-extrabold tracking-tight mt-0.5">
              Recommended Study Actions
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <Link
              href="/curriculum"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-background/80 border border-border hover:border-primary/40 transition-colors"
            >
              <BookOpenCheck size={14} className="text-primary" />
              My Curriculum ({overview.syllabiCount})
              {overview.syllabiCount > 0 && (
                <span className="text-muted-foreground font-semibold tabular-nums">
                  · {overview.syllabusCoveragePct}%
                </span>
              )}
            </Link>
            <Link
              href="/revision"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-background/80 border border-border hover:border-amber-500/40 transition-colors"
            >
              <RotateCcw size={14} className="text-amber-400" />
              Revision Due ({overview.dueRevisionCount})
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {overview.recommendations.slice(0, 4).map((rec) => {
            const todayIso = new Date().toISOString().slice(0, 10);
            const isDone = todayDoneMap[rec.id] === todayIso;
            return (
              <div
                key={rec.id}
                className={`p-4 rounded-2xl border transition-all flex items-start justify-between gap-3 ${
                  isDone
                    ? "bg-emerald-500/10 border-emerald-500/30"
                    : "bg-background/80 border-border/70 hover:border-primary/35"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setTodayDoneMap(toggleTodayDoneTask(rec.id))}
                    className="mt-0.5 text-primary hover:scale-105 transition-transform cursor-pointer shrink-0"
                    aria-label={isDone ? "Mark task pending" : "Mark task done"}
                  >
                    {isDone ? (
                      <CheckCircle2 size={18} className="text-emerald-400" />
                    ) : (
                      <Circle size={18} className="text-muted-foreground" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-bold leading-snug ${
                        isDone ? "line-through text-muted-foreground" : "text-foreground"
                      }`}
                    >
                      {rec.title}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      {rec.reason} · <span className="tabular-nums">{rec.estimated_minutes} min</span>
                    </p>
                  </div>
                </div>
                <Link
                  href={getRecommendationHref(rec)}
                  className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold transition-colors"
                >
                  Start <ArrowRight size={12} />
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* Grid Statistics widgets - Upgraded to show Live Streak Graph Card side by side */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
        
        {overview.studentCategory !== "secondary" && overview.studentCategory !== "external_exam" ? (
          <div className="glass p-4 sm:p-6 rounded-3xl flex flex-col justify-between gap-4 hover-glide relative overflow-hidden group border border-border/50">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
            <div className="flex justify-between items-start relative z-10">
              <div className="space-y-1">
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  Current CGPA
                </p>
                <p className="text-4xl font-black tabular-nums">
                  {currentGpa}
                  <span className="text-sm font-semibold text-muted-foreground ml-1">
                    / {overview.maxScale.toFixed(2)}
                  </span>
                </p>
                {overview.currentStanding && (
                  <p className="text-[11px] font-semibold text-primary">
                    {overview.currentStanding}
                  </p>
                )}
              </div>
              <div className="p-3 bg-primary/10 text-primary rounded-2xl glow-primary">
                <TrendingUp size={22} />
              </div>
            </div>
            <div className="space-y-2 pt-3 border-t border-border/20 relative z-10">
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <Target size={14} className="text-accent shrink-0" />
                <span className="tabular-nums">
                  Target: {targetGpa}
                  {overview.requiredFutureGpa !== null && (
                    <>
                      {" · "}
                      Need{" "}
                      <strong className={overview.trajectoryFeasible ? "text-foreground" : "text-amber-400"}>
                        {overview.requiredFutureGpa.toFixed(2)}
                      </strong>{" "}
                      next
                    </>
                  )}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                Syllabus coverage: {overview.syllabusCoveragePct}% · Mastered: {overview.masteredTopicsCount}
              </p>
            </div>
          </div>
        ) : (() => {
          const daysLeft = overview.examDate
            ? Math.max(
                0,
                Math.ceil((Date.parse(overview.examDate) - nowTs) / (24 * 60 * 60 * 1000))
              )
            : null;
          return (
            <div className="glass p-4 sm:p-6 rounded-3xl flex flex-col justify-between gap-4 hover-glide relative overflow-hidden group border border-border/50">
              <div className="flex justify-between items-start gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Exam Readiness
                  </p>
                  <p className="text-3xl font-black tabular-nums">
                    {overview.readinessPct}%
                    <span className="text-xs font-bold text-primary ml-2">
                      {overview.readinessBand}
                    </span>
                  </p>
                  <p className="text-sm font-bold text-foreground">
                    {user.targetExam || "Secondary & External Exam Prep"}
                  </p>
                </div>
                <div className="p-3 bg-primary/10 text-primary rounded-2xl shrink-0">
                  <Target size={20} />
                </div>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-border/20">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Syllabus coverage</span>
                    <span className="font-bold text-foreground tabular-nums">
                      {overview.syllabusCoveragePct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-border/40 overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{ width: `${overview.syllabusCoveragePct}%` }}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-muted-foreground tabular-nums">
                  <span>
                    {overview.masteredTopicsCount} mastered
                    {user.classLevel ? ` · ${user.classLevel}` : ""}
                  </span>
                  {daysLeft !== null ? (
                    <span className="text-primary font-bold">
                      {daysLeft === 0 ? "Exam day" : `${daysLeft}d left`}
                    </span>
                  ) : (
                    <Link href="/assessments?mode=exam" className="text-primary hover:underline">
                      Take Mock →
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Card 2: Live Study Streak Metric Graph Card */}
        <div className="glass p-6 rounded-3xl flex flex-col justify-between gap-4 border border-orange-500/20 bg-orange-500/5 relative overflow-hidden group md:col-span-2">
          <div className="absolute top-0 right-0 w-32 h-32 bg-orange-500/10 rounded-full blur-2xl pointer-events-none"></div>
          
          <div className="flex justify-between items-start">
            <div className="space-y-1">
              <p className="text-xs font-bold text-orange-400 uppercase tracking-wider">Active Study Streak</p>
              <div className="flex items-center gap-2">
                <span className="text-4xl font-black text-foreground">{studyStreak} Days</span>
                <span className="text-xs font-black uppercase text-orange-400 bg-orange-500/10 border border-orange-500/20 px-2.5 py-0.5 rounded-full flex items-center gap-0.5 animate-pulse">
                  <Flame size={12} className="fill-orange-400" /> STREAK ACTIVE
                </span>
              </div>
            </div>
            
            {/* Calendar Event metrics count */}
            <div className="text-right">
              <span className="text-[10px] font-bold text-muted-foreground uppercase block">Consistency</span>
              <span className="text-xs font-extrabold text-foreground">{Math.round((weeklyData.filter(d => d.completed).length / 7) * 100)}% this week</span>
            </div>
          </div>

          {/* Glowing Live SVG Sparkline Streak Graph */}
          <div className="h-16 flex items-end justify-between gap-2 pt-2 border-t border-border/20 relative">
            {/* Visual background guide lines */}
            <div className="absolute inset-x-0 bottom-1 h-[1px] bg-foreground/5" />
            <div className="absolute inset-x-0 bottom-6 h-[1px] bg-foreground/5" />
            <div className="absolute inset-x-0 bottom-12 h-[1px] bg-foreground/5" />

            {/* Glowing Bars graph representing daily study sessions */}
            {weeklyData.map((d, idx) => {
              const heightPercent = d.sessions * 20; // max 5 sessions is 100%
              return (
                <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 z-10">
                  <div className="w-full relative group/bar">
                    {/* Glowing bar */}
                    <div 
                      style={{ height: `${Math.max(heightPercent, 8)}%` }}
                      className={`w-full rounded-t-lg transition-all duration-500 ${
                        d.completed 
                          ? "bg-gradient-to-t from-orange-600 to-orange-400 shadow-md shadow-orange-500/25" 
                          : "bg-foreground/10"
                      }`}
                    />
                    
                    {/* Tooltip on hover */}
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover/bar:block bg-foreground text-background text-[9px] font-black px-2 py-0.5 rounded shadow whitespace-nowrap">
                      {d.sessions} Sessions
                    </div>
                  </div>
                  <span className={`text-[9px] font-black uppercase ${d.completed ? "text-orange-400 font-extrabold" : "text-muted-foreground"}`}>{d.day}</span>
                </div>
              );
            })}
          </div>
        </div>

      </div>

      {/* Main Grid Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 pt-4">
        
        {/* Recent sessions / Chats section */}
        <div className="lg:col-span-2 space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-bold tracking-tight">Recent AI Study Chats</h2>
            <Link 
              href="/study"
              className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
            >
              Open Study Hub <ArrowRight size={12} />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {recentChats.length === 0 ? (
              <div className="text-center py-8 text-xs text-muted-foreground font-medium glass border border-border/40 rounded-3xl p-6">
                No recent study sessions found. Open Study Hub to start your first session!
              </div>
            ) : (
              recentChats.map((chat) => (
                <div 
                  key={chat.id} 
                  className="glass p-5 rounded-3xl border border-border/60 hover:border-primary/30 bg-card/40 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover-glide relative overflow-hidden group"
                >
                  <div className="absolute top-0 right-0 w-24 h-24 bg-primary/5 rounded-bl-[100px] pointer-events-none group-hover:scale-110 transition-transform" />
                  
                  <div className="flex items-center gap-4 relative z-10">
                    {/* Glowing user avatar bubble */}
                    <div className="relative">
                      <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-primary/10 to-primary/20 border border-primary/20 flex items-center justify-center text-primary font-black text-sm group-hover:scale-105 transition-transform shadow-inner">
                        {chat.topic}
                      </div>
                      {/* Live Online state indicator */}
                      <span className="w-3 h-3 rounded-full bg-emerald-400 border-2 border-background absolute -bottom-0.5 -right-0.5 animate-pulse" />
                    </div>
                    
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-extrabold text-sm text-foreground">{chat.title}</h4>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 font-medium line-clamp-1 max-w-sm sm:max-w-md">
                        {chat.detail}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-4 pt-3 sm:pt-0 border-t sm:border-t-0 border-border/20">
                    <div className="text-xs text-muted-foreground font-bold flex items-center gap-1">
                      <Clock size={12} /> {chat.time}
                    </div>
                    
                    <Link
                      href={chat.href}
                      className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-[10px] uppercase tracking-wider px-4 py-2.5 rounded-xl transition-all flex items-center gap-1 group-hover:shadow-md group-hover:shadow-primary/10 cursor-pointer"
                    >
                      <MessageSquare size={11} /> Resume
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Interactive Google Calendar & timetable scheduler panel */}
          <div className="glass p-6 rounded-3xl border border-primary/20 bg-primary/5 space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-primary/10 text-primary rounded-xl glow-primary">
                  <CalendarPlus size={20} />
                </div>
                <div>
                  <h3 className="font-black text-sm text-primary">Interactive Study & Exam Scheduler</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Plan for upcoming tests, exams, and study sessions.</p>
                </div>
              </div>
              
              {!isAddingEvent && (
                <button
                  onClick={() => setIsAddingEvent(true)}
                  className="bg-primary text-primary-foreground font-bold text-xs px-4 py-2.5 rounded-xl hover:bg-primary/95 transition-all shadow-md shadow-primary/15 cursor-pointer"
                >
                  Schedule Event
                </button>
              )}
            </div>

            {successMsg && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-semibold text-xs rounded-xl flex items-center gap-2 animate-in fade-in duration-300">
                <Check size={14} /> {successMsg}
              </div>
            )}

            {isAddingEvent && (
              <form onSubmit={handleAddEvent} className="p-4 bg-background border border-border/60 rounded-2xl space-y-4 animate-in slide-in-from-top-4 duration-300">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Event Title</label>
                    <input 
                      type="text" 
                      value={eventTitle}
                      onChange={(e) => setEventTitle(e.target.value)}
                      placeholder="E.g. Biology revision, a practice test, or a study session..."
                      className="w-full bg-foreground/5 border border-border/80 rounded-xl px-3.5 py-2 text-xs font-semibold text-foreground focus:outline-none focus:border-primary/50"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Category Type</label>
                    <select
                      value={eventType}
                      onChange={(e) => {
                        const selectedType = e.target.value;
                        if (
                          selectedType === "Reading Session" ||
                          selectedType === "Test" ||
                          selectedType === "Exam"
                        ) {
                          setEventType(selectedType);
                        }
                      }}
                      className="w-full bg-foreground/5 border border-border/80 rounded-xl px-3.5 py-2 text-xs font-semibold text-foreground focus:outline-none focus:border-primary/50 dark:bg-zinc-900"
                    >
                      <option value="Reading Session">Reading Session</option>
                      <option value="Test">Upcoming Test</option>
                      <option value="Exam">Upcoming Exam</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Schedule Date & Time</label>
                    <input 
                      type="datetime-local" 
                      value={eventTime}
                      onChange={(e) => setEventTime(e.target.value)}
                      className="w-full bg-foreground/5 border border-border/80 rounded-xl px-3.5 py-2 text-xs font-semibold text-foreground focus:outline-none focus:border-primary/50"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Duration (Minutes)</label>
                    <select
                      value={eventDuration}
                      onChange={(e) => setEventDuration(e.target.value)}
                      className="w-full bg-foreground/5 border border-border/80 rounded-xl px-3.5 py-2 text-xs font-semibold text-foreground focus:outline-none focus:border-primary/50 dark:bg-zinc-900"
                    >
                      <option value="30">30 Minutes</option>
                      <option value="60">1 Hour</option>
                      <option value="90">1.5 Hours</option>
                      <option value="120">2 Hours</option>
                      <option value="180">3 Hours</option>
                    </select>
                  </div>
                </div>

                <div className="flex gap-2.5 pt-2 border-t border-border/30">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="flex-1 bg-primary text-primary-foreground font-bold text-xs py-2.5 rounded-xl hover:bg-primary/95 transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {isSaving ? "Saving..." : "Add to Study Calendar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAddingEvent(false)}
                    className="px-4 py-2.5 bg-foreground/5 hover:bg-foreground/10 text-muted-foreground hover:text-foreground font-bold text-xs rounded-xl border border-border transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* List of Dynamic scheduled events */}
            <div className="space-y-3.5">
              <h4 className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Upcoming Timetable Events</h4>
              
              {upcomingEvents.length === 0 ? (
                <div className="text-center py-6 text-xs text-muted-foreground font-medium">
                  No upcoming reading schedules, tests, or exams. Click Schedule Event to build your target calendar.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {upcomingEvents.map((ev) => (
                    <div key={ev.id} className="p-4 bg-background border border-border/50 rounded-2xl flex flex-col justify-between gap-3 relative overflow-hidden group hover:border-primary/30 transition-all">
                      <div className="space-y-1 relative z-10">
                        <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded border ${
                          ev.type === "Exam" 
                            ? "bg-rose-500/10 text-rose-400 border-rose-500/20" 
                            : ev.type === "Test" 
                              ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                              : "bg-cyan-500/10 text-cyan-400 border-cyan-500/20"
                        }`}>
                          {ev.type}
                        </span>
                        <h4 className="font-extrabold text-sm text-foreground pt-1">{ev.title}</h4>
                        <p className="text-[10px] text-muted-foreground font-semibold flex items-center gap-1.5 pt-0.5">
                          <Clock size={11} /> {formatEventDate(ev.time)} ({ev.duration} mins)
                        </p>
                      </div>

                      {/* Google Calendar Link & Local Download Trigger */}
                      <div className="flex gap-2 pt-2 border-t border-border/20">
                        <a 
                          href={generateGoogleCalendarUrl(ev)}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 text-center bg-primary/10 hover:bg-primary/20 text-primary font-bold text-[10px] py-2 rounded-xl transition-all flex items-center justify-center gap-1"
                        >
                          <Sparkles size={10} /> Sync to Google
                        </a>
                        <button
                          onClick={() => downloadIcsFile(ev)}
                          className="px-3 bg-foreground/5 hover:bg-foreground/10 text-muted-foreground hover:text-foreground font-bold text-[10px] rounded-xl border border-border transition-all flex items-center justify-center gap-1 cursor-pointer"
                          title="Download Calendar .ics file"
                        >
                          <Download size={10} /> .ics
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Recommended Actions */}
        <div className="space-y-6">
          <h2 className="text-xl font-bold tracking-tight">Recommended Actions</h2>
          <div className="space-y-4">
            
            <Link 
              href="/curriculum"
              className="w-full text-left p-5 glass rounded-3xl hover:bg-foreground/5 transition-all group flex items-center justify-between border border-primary/30 hover:border-primary/50"
            >
              <div>
                <h4 className="font-bold text-sm text-primary">My Curriculum</h4>
                <p className="text-xs text-muted-foreground mt-1 leading-normal">Upload, verify, and track syllabus topics.</p>
              </div>
              <div className="p-2 bg-primary/10 text-primary rounded-xl group-hover:translate-x-1.5 transition-all glow-primary">
                <ArrowRight size={16} />
              </div>
            </Link>

            <Link 
              href="/revision"
              className="w-full text-left p-5 glass rounded-3xl hover:bg-foreground/5 transition-all group flex items-center justify-between border border-amber-500/30 hover:border-amber-500/50"
            >
              <div>
                <h4 className="font-bold text-sm text-amber-400">
                  Spaced Revision {overview.dueRevisionCount > 0 ? `(${overview.dueRevisionCount} due)` : ""}
                </h4>
                <p className="text-xs text-muted-foreground mt-1 leading-normal">Review due concepts with SM-2 intervals.</p>
              </div>
              <div className="p-2 bg-amber-500/10 text-amber-400 rounded-xl group-hover:translate-x-1.5 transition-all">
                <ArrowRight size={16} />
              </div>
            </Link>

            <Link 
              href="/study"
              className="w-full text-left p-5 glass rounded-3xl hover:bg-foreground/5 transition-all group flex items-center justify-between border border-border/50 hover:border-primary/50"
            >
              <div>
                <h4 className="font-bold text-sm text-primary">Resume AI Chat</h4>
                <p className="text-xs text-muted-foreground mt-1 leading-normal">Continue your syllabus active recall tutoring.</p>
              </div>
              <div className="p-2 bg-primary/10 text-primary rounded-xl group-hover:translate-x-1.5 transition-all glow-primary">
                <ArrowRight size={16} />
              </div>
            </Link>

            <Link 
              href="/assessments"
              className="w-full text-left p-5 glass rounded-3xl hover:bg-foreground/5 transition-all group flex items-center justify-between border border-border/50 hover:border-accent/40"
            >
              <div>
                <h4 className="font-bold text-sm">Assessments &amp; Exam Modes</h4>
                <p className="text-xs text-muted-foreground mt-1 leading-normal">Run Diagnostic, Practice, or Timed Exam drills.</p>
              </div>
              <div className="p-2 bg-accent/10 text-accent rounded-xl group-hover:translate-x-1.5 transition-all">
                <ArrowRight size={16} />
              </div>
            </Link>

            <Link 
              href="/resources"
              className="w-full text-left p-5 glass rounded-3xl hover:bg-foreground/5 transition-all group flex items-center justify-between border border-border/50 hover:border-emerald-500/30"
            >
              <div>
                <h4 className="font-bold text-sm">Explore Resource Library</h4>
                <p className="text-xs text-muted-foreground mt-1 leading-normal font-medium">Access offline cached past papers and textbooks.</p>
              </div>
              <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-xl group-hover:translate-x-1.5 transition-all">
                <ArrowRight size={16} />
              </div>
            </Link>

            <Link 
              href="/study-plan"
              className="w-full text-left p-5 glass rounded-3xl hover:bg-foreground/5 transition-all group flex items-center justify-between border border-border/50 hover:border-primary/40"
            >
              <div>
                <h4 className="font-bold text-sm">Weekly Study Planner</h4>
                <p className="text-xs text-muted-foreground mt-1 leading-normal font-medium">Auto-schedule weak topics & export .ics calendars.</p>
              </div>
              <div className="p-2 bg-primary/10 text-primary rounded-xl group-hover:translate-x-1.5 transition-all">
                <ArrowRight size={16} />
              </div>
            </Link>

            <Link 
              href="/analytics"
              className="w-full text-left p-5 glass rounded-3xl hover:bg-foreground/5 transition-all group flex items-center justify-between border border-border/50 hover:border-cyan-500/40"
            >
              <div>
                <h4 className="font-bold text-sm">Mastery & Weak Topics</h4>
                <p className="text-xs text-muted-foreground mt-1 leading-normal font-medium">Inspect topic accuracy charts and pending syncs.</p>
              </div>
              <div className="p-2 bg-cyan-500/10 text-cyan-400 rounded-xl group-hover:translate-x-1.5 transition-all">
                <ArrowRight size={16} />
              </div>
            </Link>

            {hasTakenSurvey && surveyProfile && (
              <div className="p-5 glass rounded-3xl border border-accent/25 bg-accent/5 space-y-3 relative overflow-hidden animate-in slide-in-from-bottom-2 duration-300">
                <div className="absolute top-0 right-0 w-24 h-24 bg-accent/5 rounded-full blur-xl pointer-events-none"></div>
                <div className="flex items-center gap-2">
                  <BrainCircuit size={16} className="text-accent animate-pulse" />
                  <h4 className="font-bold text-xs uppercase tracking-wider text-accent">AI Study Plan</h4>
                </div>
                <p className="text-xs font-semibold leading-relaxed text-foreground/90">
                  {surveyProfile.strategy}
                </p>
              </div>
            )}

            {/* 1. Daily Reminders & Alerts Card */}
            <div 
              className="p-5 glass rounded-3xl border border-border/50 bg-card/25 space-y-4 hover-glide relative overflow-hidden group animate-in fade-in duration-500"
            >
              <div className="absolute top-0 right-0 w-24 h-24 bg-primary/5 rounded-bl-[100px] pointer-events-none group-hover:scale-110 transition-transform" />
              
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-primary/10 text-primary rounded-xl glow-primary">
                  <BrainCircuit size={18} className="animate-pulse" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-foreground">Reminders & Daily Digest</h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Stay consistent with notifications & progress reports.</p>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                {notificationPermission === "granted" ? (
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-400 bg-emerald-500/10 px-3 py-2 rounded-xl border border-emerald-500/20 justify-center">
                    <Check size={14} /> Alerts Active & Authorized
                  </div>
                ) : notificationPermission === "denied" ? (
                  <div className="flex items-center gap-2 text-xs font-bold text-rose-400 bg-rose-500/10 px-3 py-2 rounded-xl border border-rose-500/20 justify-center">
                    <X size={14} /> Notifications Blocked
                  </div>
                ) : (
                  <button
                    onClick={handleRequestNotificationPermission}
                    type="button"
                    className="w-full text-center bg-primary/10 hover:bg-primary/20 text-primary font-bold text-xs py-2 rounded-xl border border-primary/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    Enable Push Notifications
                  </button>
                )}

                <button
                  onClick={() => openPanel("alarms")}
                  type="button"
                  className="w-full text-center bg-foreground/5 hover:bg-foreground/10 text-foreground font-bold text-xs py-2.5 rounded-xl border border-border transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  Manage Study Alarms
                </button>

                <button
                  onClick={handleSendProgressEmail}
                  disabled={isLoadingEmail}
                  type="button"
                  className="w-full text-center bg-foreground/5 hover:bg-foreground/10 text-foreground font-bold text-xs py-2.5 rounded-xl border border-border transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {isLoadingEmail ? "Compiling Report..." : "Preview Daily Digest"}
                </button>
              </div>
            </div>

            {/* 2. Install PassAm Mobile PWA Card */}
            <div 
              className="p-5 glass rounded-3xl border border-indigo-500/30 bg-gradient-to-br from-indigo-500/5 to-purple-500/5 space-y-4 hover-glide relative overflow-hidden group animate-in fade-in duration-500"
              style={{ boxShadow: '0 0 20px rgba(99, 102, 241, 0.05)' }}
            >
              <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/10 rounded-bl-[100px] pointer-events-none group-hover:scale-110 transition-transform" />
              
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-indigo-500/15 text-indigo-400 rounded-xl">
                  <Download size={18} />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-indigo-300">PassAm Mobile App</h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Install as a home-screen PWA on Android or iOS.</p>
                </div>
              </div>

              <button
                onClick={handleInstallPwa}
                type="button"
                className="w-full text-center bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-500/20 cursor-pointer"
              >
                {installPromptEvent ? "Install PassAm App" : "Install Mobile App"}
              </button>
            </div>

          </div>
        </div>

      </div>

      {/* Visual Email Simulator Modal */}
      {isEmailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md animate-in fade-in duration-300">
          <div 
            className="w-full max-w-2xl bg-[#090d16] border border-primary/20 rounded-3xl overflow-hidden shadow-2xl flex flex-col h-[85vh] animate-in zoom-in-95 duration-300"
            style={{ boxShadow: '0 25px 50px -12px rgba(99, 102, 241, 0.25)' }}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 bg-background border-b border-border/40 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-rose-500" />
                <span className="w-3 h-3 rounded-full bg-amber-500" />
                <span className="w-3 h-3 rounded-full bg-emerald-500" />
                <span className="text-xs font-bold text-muted-foreground ml-2 text-left">PassAm Secure Email Client</span>
              </div>
              <button 
                onClick={() => setIsEmailModalOpen(false)}
                type="button"
                className="p-1 rounded-lg hover:bg-foreground/5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Email Header Info */}
            <div className="px-6 py-4 bg-foreground/[0.02] border-b border-border/40 space-y-2">
              <div className="text-xs flex items-center gap-2">
                <span className="font-bold text-muted-foreground w-12 text-left">From:</span>
                <span className="text-foreground font-semibold text-left">PassAm Progress Digest &lt;<span className="text-primary">alerts@passam.app</span>&gt;</span>
              </div>
              <div className="text-xs flex items-center gap-2">
                <span className="font-bold text-muted-foreground w-12 text-left">To:</span>
                <span className="text-foreground font-semibold text-left">{user.name} &lt;<span className="text-accent">{user.email}</span>&gt;</span>
              </div>
              <div className="text-xs flex items-center gap-2">
                <span className="font-bold text-muted-foreground w-12 text-left">Subject:</span>
                <span className="text-foreground font-extrabold text-left">🔥 Keep your study streak alive, {user.name}! Daily PassAm Progress Digest</span>
              </div>
            </div>

            {/* Email Body Rendering via sandboxed srcDoc (script-isolated iframe) */}
            <div className="flex-1 bg-white">
              <iframe
                title="Email Content Simulator"
                srcDoc={emailHtml}
                sandbox=""
                className="w-full h-full border-none"
              />
            </div>
            
            {/* Simulator Footer */}
            <div className="px-6 py-4 bg-background border-t border-border/40 flex justify-between items-center">
              <p className="text-[10px] text-muted-foreground font-medium text-left">
                Tip: Resend or SendGrid can trigger this HTML template automatically.
              </p>
              <button
                onClick={() => setIsEmailModalOpen(false)}
                type="button"
                className="bg-primary text-primary-foreground font-bold text-xs px-4 py-2 rounded-xl hover:bg-primary/95 transition-all cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile PWA Installation Helper Modal */}
      {isInstallModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md animate-in fade-in duration-300">
          <div 
            className="w-full max-w-lg bg-card border border-border/80 rounded-3xl overflow-hidden shadow-2xl flex flex-col animate-in zoom-in-95 duration-300"
          >
            {/* Modal Header */}
            <div className="px-6 py-5 bg-background border-b border-border/40 flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-500/10 text-indigo-400 rounded-xl">
                  <Download size={18} />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-left">Install PassAm Mobile</h3>
                  <p className="text-[11px] text-muted-foreground text-left">Add PassAm to your phone&apos;s home screen</p>
                </div>
              </div>
              <button 
                onClick={() => setIsInstallModalOpen(false)}
                type="button"
                className="p-1 rounded-lg hover:bg-foreground/5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Tabs Trigger */}
            <div className="flex border-b border-border/30 bg-foreground/[0.01]">
              <button
                onClick={() => setPwaPlatformTab("android")}
                type="button"
                className={`flex-1 py-3 text-xs font-bold transition-all border-b-2 cursor-pointer ${
                  pwaPlatformTab === "android"
                    ? "border-indigo-500 text-indigo-400 bg-indigo-500/5"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                Android (Chrome)
              </button>
              <button
                onClick={() => setPwaPlatformTab("ios")}
                type="button"
                className={`flex-1 py-3 text-xs font-bold transition-all border-b-2 cursor-pointer ${
                  pwaPlatformTab === "ios"
                    ? "border-indigo-500 text-indigo-400 bg-indigo-500/5" 
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                iOS (Safari)
              </button>
            </div>

            {/* Tab content wrapper */}
            <div className="p-6 space-y-4 flex-1 max-h-[60vh] overflow-y-auto">
              <div className="p-3.5 bg-emerald-500/10 text-emerald-400 text-xs font-semibold rounded-2xl border border-emerald-500/20 leading-relaxed text-left">
                Installing PassAm as a Progressive Web App (PWA) creates a full-screen launcher icon without needing to sideload APK files.
              </div>

              {pwaPlatformTab === "android" ? (
                <div className="p-4 bg-background border border-border/40 rounded-2xl space-y-2">
                  <h4 className="text-xs font-bold text-foreground text-left">Android (Chrome Browser)</h4>
                  <ol className="list-decimal list-inside text-xs text-muted-foreground space-y-1.5 pl-1 leading-relaxed text-left">
                    <li>Open this site inside <strong className="text-foreground">Google Chrome</strong>.</li>
                    <li>Tap the <strong className="text-foreground">Menu (three dots)</strong> at the top-right corner.</li>
                    <li>Tap <strong className="text-foreground">Add to Home Screen</strong> or <strong className="text-foreground">Install App</strong>.</li>
                  </ol>
                </div>
              ) : (
                <div className="p-4 bg-background border border-border/40 rounded-2xl space-y-2">
                  <h4 className="text-xs font-bold text-foreground text-left">iOS (Safari Browser)</h4>
                  <ol className="list-decimal list-inside text-xs text-muted-foreground space-y-1.5 pl-1 leading-relaxed text-left">
                    <li>Open this site inside <strong className="text-foreground">Safari</strong>.</li>
                    <li>Tap the <strong className="text-foreground">Share</strong> icon at the bottom of the browser.</li>
                    <li>Scroll down and select <strong className="text-foreground">Add to Home Screen</strong>.</li>
                  </ol>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-background border-t border-border/40 flex justify-end items-center">
              <button
                onClick={() => setIsInstallModalOpen(false)}
                type="button"
                className="bg-foreground text-background font-bold text-xs px-4 py-2 rounded-xl hover:bg-foreground/90 transition-all cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
