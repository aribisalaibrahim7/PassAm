"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import {
  AlarmClock,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
} from "lucide-react";
import {
  readDemoProfileStorage,
  readLocalAlarms,
  writeDemoSurveyStorage,
  writeLocalAlarms,
  type SurveyProfile,
} from "@/utils/demo-storage";
import { setPassamCookie } from "@/utils/cookies";
import { buildOpeningMessage, type SurveyTurn } from "@/lib/survey/blueprint";
import { formatTime12Hour } from "@/lib/notifications/alarms";
import { useNotifications } from "@/components/notification-provider";
import type { StudentCategory } from "@/types/database";

export default function ConversationalSurveyPage() {
  const router = useRouter();
  const { notify } = useNotifications();
  const supabase = createClient();

  const [category, setCategory] = useState<StudentCategory>("university");
  const [studentName, setStudentName] = useState("");
  const [isDemo, setIsDemo] = useState(true);
  const [messages, setMessages] = useState<SurveyTurn[]>([]);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [progressPct, setProgressPct] = useState(14);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [blueprint, setBlueprint] = useState<SurveyProfile | null>(null);
  const [initializing, setInitializing] = useState(true);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      let resolvedCat: StudentCategory = "university";
      let resolvedName = "";
      let demo = true;

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          demo = false;
          resolvedName =
            typeof user.user_metadata?.name === "string"
              ? user.user_metadata.name
              : user.email?.split("@")[0] || "";
          const cat = user.user_metadata?.student_category as StudentCategory | undefined;
          if (cat) resolvedCat = cat;
          else if (user.user_metadata?.track === "exam_prep") resolvedCat = "secondary";
        } else {
          const prof = readDemoProfileStorage();
          resolvedName = prof.name || "";
          resolvedCat = prof.studentCategory ?? (prof.track === "exam_prep" ? "secondary" : "university");
        }
      } catch {
        const prof = readDemoProfileStorage();
        resolvedName = prof.name || "";
        resolvedCat = prof.studentCategory ?? "university";
      }

      if (!active) return;
      setIsDemo(demo);
      setCategory(resolvedCat);
      setStudentName(resolvedName);
      const opening = buildOpeningMessage(resolvedCat, resolvedName);
      setMessages([{ role: "assistant", content: opening.reply }]);
      setQuickReplies(opening.quickReplies);
      setProgressPct(opening.progressPct);
      setInitializing(false);
    })();

    return () => {
      active = false;
    };
  }, [supabase]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, blueprint]);

  const sendMessage = async (textOverride?: string, forceFinish = false) => {
    const text = (textOverride ?? input).trim();
    if (!forceFinish && !text) return;
    if (sending) return;

    const nextTurns: SurveyTurn[] = forceFinish
      ? messages
      : [...messages, { role: "user", content: text }];

    if (!forceFinish) {
      setMessages(nextTurns);
      setInput("");
    }
    setQuickReplies([]);
    setSending(true);

    try {
      const res = await fetch("/api/v1/survey/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turns: nextTurns,
          studentCategory: category,
          forceFinish,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || "Could not process your reply right now.");
      }

      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
      setProgressPct(typeof data.progressPct === "number" ? data.progressPct : 60);
      setQuickReplies(Array.isArray(data.quickReplies) ? data.quickReplies : []);

      if (data.isComplete && data.blueprint) {
        setBlueprint(data.blueprint as SurveyProfile);
      }
    } catch (err) {
      notify({
        title: "Survey reply interrupted",
        body: err instanceof Error ? err.message : "Please send your reply again.",
        category: "warning",
        persist: false,
      });
    } finally {
      setSending(false);
    }
  };

  const handleRestart = () => {
    const opening = buildOpeningMessage(category, studentName);
    setBlueprint(null);
    setMessages([{ role: "assistant", content: opening.reply }]);
    setQuickReplies(opening.quickReplies);
    setProgressPct(opening.progressPct);
  };

  const handleConfirmBlueprint = async () => {
    if (!blueprint) return;
    setSaving(true);

    try {
      // Persist locally first so client gates & offline features pick it up immediately
      writeDemoSurveyStorage(blueprint);
      setPassamCookie("passam_survey_done", "true", 365);

      // Seed a daily study-time alarm matching the student's preferred window if none exist yet
      const existingAlarms = readLocalAlarms();
      if (existingAlarms.length === 0 && blueprint.defaultAlarmTime) {
        writeLocalAlarms([
          {
            id: `alarm-onboarding-${crypto.randomUUID()}`,
            label: "Daily PassAm Study Session",
            timeOfDay: blueprint.defaultAlarmTime,
            daysOfWeek: [1, 2, 3, 4, 5],
            leadMinutes: 10,
            soundEnabled: true,
            enabled: true,
            targetHref: "/curriculum",
            createdAt: new Date().toISOString(),
          },
        ]);
        window.dispatchEvent(new Event("passam-alarms-updated"));
      }

      if (!isDemo) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          await supabase.auth.updateUser({
            data: {
              has_taken_survey: true,
              survey_profile: blueprint,
            },
          });
          await supabase
            .from("profiles")
            .update({
              survey_profile: blueprint,
              updated_at: new Date().toISOString(),
            })
            .eq("id", user.id);
        }
      }

      window.dispatchEvent(new Event("passam-profile-updated"));
      notify({
        title: "Workspace unlocked!",
        body: `PassAm is tuned for ${blueprint.learningPace || "steady"} pace learning. Daily alarm set for ${formatTime12Hour(blueprint.defaultAlarmTime || "19:00")}.`,
        category: "achievement",
        actionHref: "/curriculum",
        actionLabel: "Build first curriculum",
      });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      notify({
        title: "Could not save profile",
        body: err instanceof Error ? err.message : "Please try again.",
        category: "warning",
        persist: false,
      });
      setSaving(false);
    }
  };

  const userReplyCount = messages.filter((m) => m.role === "user").length;

  return (
    <div className="min-h-screen flex flex-col max-w-3xl mx-auto px-4 py-6 md:py-10 gap-5">
      {/* Focused Onboarding Header */}
      <header className="space-y-3 border-b border-border/50 pb-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-primary/15 text-primary">
              <BrainCircuit size={20} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-extrabold tracking-tight">
                Tell PassAm How You Learn
              </h1>
              <p className="text-xs text-muted-foreground">
                Required once to unlock your dashboard, curricula, and study planner
              </p>
            </div>
          </div>
          {!blueprint && userReplyCount >= 2 && (
            <button
              type="button"
              disabled={sending}
              onClick={() => void sendMessage("", true)}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Finish &amp; build plan
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Profile discovery progress</span>
            <span className="font-bold tabular-nums text-foreground">{progressPct}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-border/40 overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </header>

      {/* Chat Transcript */}
      <div className="flex-1 space-y-4 overflow-y-auto pr-1 min-h-[280px]">
        {initializing ? (
          <div className="flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
            <Loader2 size={16} className="animate-spin" /> Preparing your learning chat...
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-primary text-primary-foreground font-medium rounded-br-md"
                    : "bg-card border border-border/70 text-foreground rounded-bl-md"
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-md bg-card border border-border/70 px-4 py-3 text-xs text-muted-foreground flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-primary" /> Listening and tailoring your next question...
            </div>
          </div>
        )}

        {/* Extracted Learner Blueprint */}
        {blueprint && (
          <div className="rounded-2xl border border-primary/40 bg-card p-6 space-y-5 animate-in fade-in duration-300">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-primary flex items-center gap-1.5">
                  <Sparkles size={14} aria-hidden="true" /> Your Learner Blueprint
                </p>
                <h2 className="text-xl font-extrabold text-foreground mt-1">
                  {blueprint.archetype}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleRestart}
                className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <RotateCcw size={13} /> Retake
              </button>
            </div>

            <p className="text-sm text-foreground/90 leading-relaxed">{blueprint.strategy}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-border/50 bg-background/50 p-3.5 space-y-1">
                <p className="text-muted-foreground font-semibold">Learning Pace</p>
                <p className="font-bold text-foreground capitalize">
                  {blueprint.learningPace || "steady"} ·{" "}
                  <span className="tabular-nums">{blueprint.sessionMinutes || 40} min</span> blocks
                </p>
              </div>
              <div className="rounded-xl border border-border/50 bg-background/50 p-3.5 space-y-1">
                <p className="text-muted-foreground font-semibold flex items-center gap-1">
                  <AlarmClock size={12} className="text-primary" /> Best Window &amp; Daily Alarm
                </p>
                <p className="font-bold text-foreground tabular-nums">
                  {blueprint.optimalWindow || "Evening"} ·{" "}
                  {formatTime12Hour(blueprint.defaultAlarmTime || "19:00")}
                </p>
              </div>
              <div className="rounded-xl border border-border/50 bg-background/50 p-3.5 space-y-1">
                <p className="text-muted-foreground font-semibold">How Lessons Will Click</p>
                <p className="font-medium text-foreground">{blueprint.explanationStyle}</p>
              </div>
              <div className="rounded-xl border border-border/50 bg-background/50 p-3.5 space-y-1">
                <p className="text-muted-foreground font-semibold">Note Style</p>
                <p className="font-medium text-foreground">{blueprint.noteFormat}</p>
              </div>
              <div className="rounded-xl border border-border/50 bg-background/50 p-3.5 space-y-1 sm:col-span-2">
                <p className="text-muted-foreground font-semibold">Focus Priority</p>
                <p className="font-medium text-foreground">{blueprint.weakness}</p>
              </div>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={handleConfirmBlueprint}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 cursor-pointer"
            >
              {saving ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              Save Blueprint &amp; Unlock PassAm <ArrowRight size={16} />
            </button>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Composer & Quick Replies */}
      {!blueprint && (
        <div className="space-y-3 pt-2 border-t border-border/40">
          {quickReplies.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {quickReplies.map((qr) => (
                <button
                  key={qr}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendMessage(qr)}
                  className="rounded-xl border border-border/70 bg-card px-3 py-2 text-xs font-medium text-foreground hover:border-primary/50 hover:bg-primary/5 transition-colors cursor-pointer text-left"
                >
                  {qr}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-end gap-2 rounded-2xl border border-border bg-card p-2 focus-within:border-primary/60"
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              rows={2}
              placeholder="Write freely about how you learn, what slows you down, and when you study best..."
              disabled={sending || initializing}
              className="flex-1 resize-none bg-transparent px-3 py-2 text-sm focus:outline-none placeholder:text-muted-foreground"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send reply"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 cursor-pointer"
            >
              <Send size={18} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
