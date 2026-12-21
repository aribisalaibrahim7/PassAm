"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  AlarmClock,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Compass,
  Info,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  formatDaysSummary,
  formatTime12Hour,
  playAlarmChime,
  safeInternalHref,
  shouldAlarmFireNow,
} from "@/lib/notifications/alarms";
import {
  readAlarmMuted,
  readDemoArraysStorage,
  readDemoStudyPlans,
  readLocalAlarms,
  readLocalNotifications,
  writeAlarmMuted,
  writeLocalAlarms,
  writeLocalNotifications,
} from "@/utils/demo-storage";
import type {
  AppNotificationItem,
  NotificationCategory,
  StudyAlarmItem,
} from "@/types/database";

interface NotifyOptions {
  title: string;
  body: string;
  category?: NotificationCategory;
  actionHref?: string;
  actionLabel?: string;
  durationMs?: number;
  persist?: boolean;
  playSound?: boolean;
}

interface ToastItem extends AppNotificationItem {
  durationMs: number;
}

interface RingingAlarm {
  id: string;
  label: string;
  message: string;
  targetHref: string;
  alarmId?: string;
}

interface NotificationContextValue {
  notifications: AppNotificationItem[];
  unreadCount: number;
  alarms: StudyAlarmItem[];
  panelOpen: boolean;
  panelTab: "alerts" | "alarms";
  soundMuted: boolean;
  browserPermission: NotificationPermission | "unsupported";
  notify: (options: NotifyOptions) => void;
  openPanel: (tab?: "alerts" | "alarms") => void;
  closePanel: () => void;
  setPanelTab: (tab: "alerts" | "alarms") => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;
  addAlarm: (input: Omit<StudyAlarmItem, "id" | "createdAt" | "lastTriggeredKey">) => StudyAlarmItem;
  toggleAlarm: (id: string) => void;
  deleteAlarm: (id: string) => void;
  setSoundMuted: (muted: boolean) => void;
  testChime: () => void;
  requestBrowserPermission: () => Promise<NotificationPermission | "unsupported">;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error("useNotifications must be used inside NotificationProvider.");
  }
  return ctx;
}

function getInitialBrowserPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

function categoryMeta(category: NotificationCategory) {
  switch (category) {
    case "achievement":
      return {
        icon: CheckCircle2,
        color: "text-emerald-400",
        border: "border-emerald-500/35",
        bg: "bg-emerald-500/10",
        label: "Done",
      };
    case "warning":
      return {
        icon: AlertTriangle,
        color: "text-amber-400",
        border: "border-amber-500/35",
        bg: "bg-amber-500/10",
        label: "Alert",
      };
    case "alarm":
      return {
        icon: AlarmClock,
        color: "text-primary",
        border: "border-primary/40",
        bg: "bg-primary/12",
        label: "Study Alarm",
      };
    case "direction":
      return {
        icon: Compass,
        color: "text-cyan-400",
        border: "border-cyan-500/35",
        bg: "bg-cyan-500/10",
        label: "Next Step",
      };
    case "reminder":
      return {
        icon: Bell,
        color: "text-accent",
        border: "border-accent/35",
        bg: "bg-accent/10",
        label: "Reminder",
      };
    default:
      return {
        icon: Info,
        color: "text-primary",
        border: "border-border",
        bg: "bg-card",
        label: "Update",
      };
  }
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [alarms, setAlarms] = useState<StudyAlarmItem[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<"alerts" | "alarms">("alerts");
  const [soundMuted, setSoundMutedState] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");
  const [ringing, setRinging] = useState<RingingAlarm | null>(null);

  // Add Alarm form inside drawer
  const [alarmLabel, setAlarmLabel] = useState("Evening Study Block");
  const [alarmTime, setAlarmTime] = useState("19:00");
  const [alarmDays, setAlarmDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [alarmLead, setAlarmLead] = useState(10);
  const [alarmTarget, setAlarmTarget] = useState("/curriculum");

  const triggeredSessionKeysRef = useRef<Set<string>>(new Set());
  const snoozeTimersRef = useRef<number[]>([]);

  useEffect(() => {
    queueMicrotask(() => {
      setNotifications(readLocalNotifications());
      setAlarms(readLocalAlarms());
      setSoundMutedState(readAlarmMuted());
      setBrowserPermission(getInitialBrowserPermission());
    });

    const onSyncAlarms = () => setAlarms(readLocalAlarms());
    const snoozeTimers = snoozeTimersRef.current;
    window.addEventListener("passam-alarms-updated", onSyncAlarms);
    return () => {
      window.removeEventListener("passam-alarms-updated", onSyncAlarms);
      snoozeTimers.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const setSoundMuted = useCallback((muted: boolean) => {
    setSoundMutedState(muted);
    writeAlarmMuted(muted);
  }, []);

  const testChime = useCallback(() => {
    playAlarmChime();
  }, []);

  const sendBrowserNotification = useCallback((title: string, body: string) => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    try {
      new Notification(title, {
        body,
        icon: "/icon.svg",
      });
    } catch {
      // Fallback gracefully if restricted inside sandboxed iframe
    }
  }, []);

  const notify = useCallback(
    (options: NotifyOptions) => {
      const id = `notif-${crypto.randomUUID()}`;
      const category = options.category ?? "info";
      const durationMs = options.durationMs ?? (category === "alarm" ? 9000 : 5200);
      const item: AppNotificationItem = {
        id,
        category,
        title: options.title,
        body: options.body,
        actionHref: options.actionHref ? safeInternalHref(options.actionHref) : undefined,
        actionLabel: options.actionLabel,
        createdAt: new Date().toISOString(),
        read: false,
      };

      setToasts((prev) => [{ ...item, durationMs }, ...prev].slice(0, 4));
      if (options.persist !== false) {
        setNotifications((prev) => {
          const next = [item, ...prev].slice(0, 50);
          writeLocalNotifications(next);
          return next;
        });
      }

      if (options.playSound && !soundMuted) {
        playAlarmChime();
      }

      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    [soundMuted]
  );

  const openPanel = useCallback((tab: "alerts" | "alarms" = "alerts") => {
    setPanelTab(tab);
    setPanelOpen(true);
  }, []);

  const closePanel = useCallback(() => {
    setPanelOpen(false);
  }, []);

  const markRead = useCallback((id: string) => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
      writeLocalNotifications(next);
      return next;
    });
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      writeLocalNotifications(next);
      return next;
    });
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => {
      const next = prev.filter((n) => n.id !== id);
      writeLocalNotifications(next);
      return next;
    });
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
    writeLocalNotifications([]);
  }, []);

  const addAlarm = useCallback(
    (input: Omit<StudyAlarmItem, "id" | "createdAt" | "lastTriggeredKey">): StudyAlarmItem => {
      const created: StudyAlarmItem = {
        ...input,
        id: `alarm-${crypto.randomUUID()}`,
        targetHref: safeInternalHref(input.targetHref),
        createdAt: new Date().toISOString(),
      };
      setAlarms((prev) => {
        const next = [created, ...prev];
        writeLocalAlarms(next);
        return next;
      });
      return created;
    },
    []
  );

  const toggleAlarm = useCallback((id: string) => {
    setAlarms((prev) => {
      const next = prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a));
      writeLocalAlarms(next);
      return next;
    });
  }, []);

  const deleteAlarm = useCallback((id: string) => {
    setAlarms((prev) => {
      const next = prev.filter((a) => a.id !== id);
      writeLocalAlarms(next);
      return next;
    });
  }, []);

  const requestBrowserPermission = useCallback(async (): Promise<
    NotificationPermission | "unsupported"
  > => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setBrowserPermission("unsupported");
      return "unsupported";
    }
    try {
      const result = await Notification.requestPermission();
      setBrowserPermission(result);
      window.dispatchEvent(new Event("notification-permission-change"));
      if (result === "granted") {
        notify({
          title: "Browser alerts enabled",
          body: "PassAm will alert you when study alarms or scheduled sessions are due.",
          category: "achievement",
        });
      }
      return result;
    } catch {
      return Notification.permission;
    }
  }, [notify]);

  const triggerRingingAlarm = useCallback(
    (payload: RingingAlarm, playSound: boolean) => {
      setRinging(payload);
      if (playSound && !soundMuted) {
        playAlarmChime();
      }
      sendBrowserNotification(payload.label, payload.message);
      notify({
        title: payload.label,
        body: payload.message,
        category: "alarm",
        actionHref: payload.targetHref,
        actionLabel: "Start now",
        durationMs: 9000,
        persist: true,
        playSound: false,
      });
    },
    [notify, sendBrowserNotification, soundMuted]
  );

  // Background 15-second alarm checker for custom recurring alarms + scheduled sessions/events
  useEffect(() => {
    const checkAlarms = () => {
      const now = new Date();
      const storedAlarms = readLocalAlarms();
      let changed = false;

      const updatedAlarms = storedAlarms.map((alarm) => {
        const triggerKey = shouldAlarmFireNow(alarm, now);
        if (triggerKey) {
          changed = true;
          const msg =
            alarm.leadMinutes > 0
              ? `Starts in ${alarm.leadMinutes} min (${formatTime12Hour(alarm.timeOfDay)}). Ready to study?`
              : `It is ${formatTime12Hour(alarm.timeOfDay)}. Time for your study session.`;
          triggerRingingAlarm(
            {
              id: `ring-${alarm.id}-${triggerKey}`,
              alarmId: alarm.id,
              label: alarm.label,
              message: msg,
              targetHref: alarm.targetHref,
            },
            alarm.soundEnabled
          );
          return { ...alarm, lastTriggeredKey: triggerKey };
        }
        return alarm;
      });

      if (changed) {
        writeLocalAlarms(updatedAlarms);
        setAlarms(updatedAlarms);
      }

      // Check upcoming dashboard events within the next 10 minutes
      const arrays = readDemoArraysStorage();
      for (const ev of arrays.upcomingEvents ?? []) {
        const startMs = Date.parse(ev.time);
        if (!Number.isFinite(startMs)) continue;
        const diffMs = startMs - now.getTime();
        const key = `ev-${ev.id}-${ev.time}`;
        if (diffMs <= 10 * 60_000 && diffMs >= -60_000 && !triggeredSessionKeysRef.current.has(key)) {
          triggeredSessionKeysRef.current.add(key);
          triggerRingingAlarm(
            {
              id: `ring-${key}`,
              label: `${ev.type}: ${ev.title}`,
              message:
                diffMs > 60_000
                  ? `Starting in ${Math.max(1, Math.round(diffMs / 60_000))} min.`
                  : "Your scheduled session is starting now.",
              targetHref: "/study",
            },
            true
          );
        }
      }

      // Check demo study plan sessions within the next 10 minutes
      for (const plan of readDemoStudyPlans()) {
        for (const s of plan.sessions ?? []) {
          if (s.status !== "scheduled" && s.status !== "rescheduled") continue;
          const startMs = Date.parse(s.starts_at);
          if (!Number.isFinite(startMs)) continue;
          const diffMs = startMs - now.getTime();
          const key = `plan-sess-${s.id}-${s.starts_at}`;
          if (diffMs <= 10 * 60_000 && diffMs >= -60_000 && !triggeredSessionKeysRef.current.has(key)) {
            triggeredSessionKeysRef.current.add(key);
            triggerRingingAlarm(
              {
                id: `ring-${key}`,
                label: s.title,
                message:
                  diffMs > 60_000
                    ? `Scheduled session starts in ${Math.max(1, Math.round(diffMs / 60_000))} min.`
                    : "Your planned study session is starting now.",
                targetHref: "/study-plan",
              },
              true
            );
          }
        }
      }
    };

    const interval = window.setInterval(checkAlarms, 15_000);
    return () => window.clearInterval(interval);
  }, [triggerRingingAlarm]);

  const handleSnooze = () => {
    if (!ringing) return;
    const current = ringing;
    setRinging(null);
    notify({
      title: "Alarm snoozed",
      body: `"${current.label}" will remind you again in 10 minutes.`,
      category: "reminder",
      persist: false,
    });
    const timer = window.setTimeout(() => {
      triggerRingingAlarm(
        { ...current, id: `snooze-${crypto.randomUUID()}`, message: "Snooze finished — time to focus." },
        true
      );
    }, 10 * 60_000);
    snoozeTimersRef.current.push(timer);
  };

  const handleAddAlarmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!alarmLabel.trim() || alarmDays.length === 0) return;
    addAlarm({
      label: alarmLabel.trim(),
      timeOfDay: alarmTime,
      daysOfWeek: alarmDays,
      leadMinutes: alarmLead,
      soundEnabled: !soundMuted,
      enabled: true,
      targetHref: alarmTarget,
    });
    notify({
      title: "Study alarm saved",
      body: `${alarmLabel.trim()} set for ${formatTime12Hour(alarmTime)} (${formatDaysSummary(alarmDays)}).`,
      category: "achievement",
      persist: false,
    });
    setAlarmLabel("Evening Study Block");
  };

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      alarms,
      panelOpen,
      panelTab,
      soundMuted,
      browserPermission,
      notify,
      openPanel,
      closePanel,
      setPanelTab,
      markRead,
      markAllRead,
      dismissNotification,
      clearNotifications,
      addAlarm,
      toggleAlarm,
      deleteAlarm,
      setSoundMuted,
      testChime,
      requestBrowserPermission,
    }),
    [
      notifications,
      unreadCount,
      alarms,
      panelOpen,
      panelTab,
      soundMuted,
      browserPermission,
      notify,
      openPanel,
      closePanel,
      markRead,
      markAllRead,
      dismissNotification,
      clearNotifications,
      addAlarm,
      toggleAlarm,
      deleteAlarm,
      setSoundMuted,
      testChime,
      requestBrowserPermission,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}

      {/* Non-blocking Toast / Direction Popups */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-20 md:top-5 right-4 z-[80] flex flex-col gap-2.5 w-[min(23rem,calc(100vw-2rem))] pointer-events-none"
        >
          {toasts.map((toast) => {
            const meta = categoryMeta(toast.category);
            const Icon = meta.icon;
            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto rounded-2xl border ${meta.border} bg-background/95 backdrop-blur-xl shadow-2xl p-3.5 flex items-start gap-3 animate-in slide-in-from-right duration-200`}
              >
                <div className={`p-2 rounded-xl ${meta.bg} ${meta.color} shrink-0`}>
                  <Icon size={16} aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-foreground leading-snug">{toast.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    {toast.body}
                  </p>
                  {toast.actionHref && (
                    <Link
                      href={toast.actionHref}
                      onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                      className="inline-block mt-1.5 text-xs font-bold text-primary hover:underline"
                    >
                      {toast.actionLabel || "Open"} →
                    </Link>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                  aria-label="Dismiss notification"
                  className="p-1 text-muted-foreground hover:text-foreground rounded-lg cursor-pointer shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Active Study-Time Alarm Modal Popup */}
      {ringing && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="alarm-popup-title"
          className="fixed inset-0 z-[90] flex items-center justify-center bg-background/80 backdrop-blur-md p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-primary/40 bg-card p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-xl bg-primary/15 text-primary">
                  <AlarmClock size={24} aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-primary">Study Time Alarm</p>
                  <h2 id="alarm-popup-title" className="text-lg font-extrabold text-foreground">
                    {ringing.label}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRinging(null)}
                aria-label="Dismiss alarm"
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-sm text-muted-foreground leading-relaxed">{ringing.message}</p>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href={safeInternalHref(ringing.targetHref)}
                onClick={() => setRinging(null)}
                className="flex-1 min-w-[140px] inline-flex items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 whitespace-nowrap"
              >
                Start Studying
              </Link>
              <button
                type="button"
                onClick={handleSnooze}
                className="rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-foreground/5 cursor-pointer whitespace-nowrap"
              >
                Snooze 10m
              </button>
              <button
                type="button"
                onClick={() => setRinging(null)}
                className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm font-semibold text-muted-foreground hover:text-foreground cursor-pointer whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Notification & Alarm Center Drawer */}
      {panelOpen && (
        <div className="fixed inset-0 z-[75] flex justify-end">
          <button
            type="button"
            aria-label="Close notifications"
            onClick={closePanel}
            className="absolute inset-0 bg-background/60 backdrop-blur-xs"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Notifications and study alarms"
            className="relative w-[min(26rem,92vw)] h-full border-l border-border bg-background shadow-2xl flex flex-col animate-in slide-in-from-right duration-200"
          >
            <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-border/60">
              <div>
                <h2 className="text-base font-extrabold text-foreground">
                  Alerts &amp; Study Alarms
                </h2>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {unreadCount} unread · {alarms.filter((a) => a.enabled).length} active alarms
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSoundMuted(!soundMuted)}
                  aria-label={soundMuted ? "Unmute alarm sound" : "Mute alarm sound"}
                  className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-foreground/5 cursor-pointer"
                >
                  {soundMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
                <button
                  type="button"
                  onClick={closePanel}
                  aria-label="Close alerts panel"
                  className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-foreground/5 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1.5 mx-5 mt-4 rounded-xl bg-foreground/5 border border-border/50">
              <button
                type="button"
                onClick={() => setPanelTab("alerts")}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  panelTab === "alerts"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Alerts ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setPanelTab("alarms")}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  panelTab === "alarms"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Study Alarms ({alarms.length})
              </button>
            </div>

            {panelTab === "alerts" ? (
              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                  <button
                    type="button"
                    onClick={clearNotifications}
                    className="font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>

                {notifications.length === 0 ? (
                  <div className="rounded-2xl border border-border/50 bg-card/50 p-6 text-center space-y-2">
                    <Bell size={22} className="mx-auto text-muted-foreground" aria-hidden="true" />
                    <p className="text-sm font-bold text-foreground">You&apos;re all caught up</p>
                    <p className="text-xs text-muted-foreground">
                      Directions, verification quiz updates, and study-time alarms will appear here.
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => {
                    const meta = categoryMeta(item.category);
                    const Icon = meta.icon;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-3.5 space-y-2 ${
                          item.read
                            ? "border-border/40 bg-card/30"
                            : `${meta.border} ${meta.bg}`
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <Icon size={16} className={`${meta.color} shrink-0 mt-0.5`} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold text-foreground truncate">
                                {item.title}
                              </p>
                              <button
                                type="button"
                                onClick={() => dismissNotification(item.id)}
                                aria-label="Remove notification"
                                className="text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <X size={13} />
                              </button>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                              {item.body}
                            </p>
                            <div className="flex items-center justify-between gap-2 mt-2 text-[11px] text-muted-foreground">
                              <span className="tabular-nums">
                                {meta.label} ·{" "}
                                {new Date(item.createdAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                              {item.actionHref ? (
                                <Link
                                  href={safeInternalHref(item.actionHref)}
                                  onClick={() => {
                                    markRead(item.id);
                                    closePanel();
                                  }}
                                  className="font-bold text-primary hover:underline"
                                >
                                  {item.actionLabel || "Open"} →
                                </Link>
                              ) : (
                                !item.read && (
                                  <button
                                    type="button"
                                    onClick={() => markRead(item.id)}
                                    className="font-semibold text-primary hover:underline cursor-pointer"
                                  >
                                    Mark read
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                <div className="rounded-xl border border-border/60 bg-card/50 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">Browser alerts</span>
                    <span className="text-xs text-muted-foreground capitalize">
                      {browserPermission}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {browserPermission !== "granted" && browserPermission !== "unsupported" && (
                      <button
                        type="button"
                        onClick={requestBrowserPermission}
                        className="flex-1 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap"
                      >
                        Enable Alerts
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={testChime}
                      className="rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-foreground/5 cursor-pointer whitespace-nowrap"
                    >
                      Test Chime
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={handleAddAlarmSubmit}
                  className="rounded-xl border border-border/60 bg-card/50 p-4 space-y-3"
                >
                  <p className="text-xs font-bold text-foreground">New Study-Time Alarm</p>
                  <input
                    type="text"
                    value={alarmLabel}
                    onChange={(e) => setAlarmLabel(e.target.value)}
                    placeholder="e.g. Chemistry Past Questions"
                    className="w-full rounded-lg border border-border/60 bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                    required
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-muted-foreground mb-1">Time</label>
                      <input
                        type="time"
                        value={alarmTime}
                        onChange={(e) => setAlarmTime(e.target.value)}
                        className="w-full rounded-lg border border-border/60 bg-background px-2.5 py-2 text-sm tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-muted-foreground mb-1">
                        Remind before
                      </label>
                      <select
                        value={alarmLead}
                        onChange={(e) => setAlarmLead(Number(e.target.value))}
                        className="w-full rounded-lg border border-border/60 bg-background px-2.5 py-2 text-sm focus:border-primary focus:outline-none"
                      >
                        <option value={0}>At start time</option>
                        <option value={5}>5 min before</option>
                        <option value={10}>10 min before</option>
                        <option value={15}>15 min before</option>
                        <option value={30}>30 min before</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted-foreground mb-1">
                      Open screen when alarm fires
                    </label>
                    <select
                      value={alarmTarget}
                      onChange={(e) => setAlarmTarget(e.target.value)}
                      className="w-full rounded-lg border border-border/60 bg-background px-2.5 py-2 text-sm focus:border-primary focus:outline-none"
                    >
                      <option value="/curriculum">My Curriculum</option>
                      <option value="/study">Study Hub</option>
                      <option value="/study-plan">Study Planner</option>
                      <option value="/revision">Spaced Revision</option>
                      <option value="/assessments">Assessments</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-muted-foreground mb-1.5">Days</label>
                    <div className="flex items-center gap-1.5">
                      {DAY_LABELS.map((label, idx) => {
                        const active = alarmDays.includes(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              setAlarmDays((prev) =>
                                prev.includes(idx)
                                  ? prev.filter((d) => d !== idx)
                                  : [...prev, idx].sort()
                              )
                            }
                            className={`h-8 w-8 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border/60 bg-background text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                  >
                    <Plus size={14} /> Add Study Alarm
                  </button>
                </form>

                <div className="space-y-2.5">
                  {alarms.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">
                      No recurring alarms yet. Create one above to stay on schedule.
                    </p>
                  ) : (
                    alarms.map((alarm) => (
                      <div
                        key={alarm.id}
                        className="rounded-xl border border-border/60 bg-card/50 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-foreground truncate">
                            {alarm.label}
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                            {formatTime12Hour(alarm.timeOfDay)} · {formatDaysSummary(alarm.daysOfWeek)}
                            {alarm.leadMinutes > 0 ? ` · ${alarm.leadMinutes}m early` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleAlarm(alarm.id)}
                            aria-label={alarm.enabled ? "Disable alarm" : "Enable alarm"}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                              alarm.enabled
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                                : "border-border text-muted-foreground"
                            }`}
                          >
                            {alarm.enabled ? "On" : "Off"}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteAlarm(alarm.id)}
                            aria-label={`Delete alarm ${alarm.label}`}
                            className="p-1.5 text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </NotificationContext.Provider>
  );
}
