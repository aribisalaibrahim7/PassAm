"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock, Loader2, WifiOff } from "lucide-react";
import { resolveOfflineUser } from "@/lib/offline/auth-cache";
import {
  createOrResumeAttempt,
  saveAttemptAnswer,
  submitOfflineAttempt,
} from "@/lib/offline/attempts";
import type { OfflineAttemptRecord, OfflineQuizPack } from "@/lib/offline/db";
import { downloadQuizPack, getDownloadedQuizPack } from "@/lib/offline/packs";
import { registerBackgroundSync, syncNow } from "@/lib/offline/sync-engine";
import {
  getOnlineStatusServerSnapshot,
  getOnlineStatusSnapshot,
  subscribeToOnlineStatus,
} from "@/utils/browser-state";

export default function TakeQuizPage() {
  const router = useRouter();
  const [pack, setPack] = useState<OfflineQuizPack | null>(null);
  const [attempt, setAttempt] = useState<OfflineAttemptRecord | null>(null);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, number | null>>({});
  const [theoryAnswers, setTheoryAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number | null>(null);

  const submitRef = useRef<(() => Promise<void>) | null>(null);
  const isOnline = useSyncExternalStore(
    subscribeToOnlineStatus,
    getOnlineStatusSnapshot,
    getOnlineStatusServerSnapshot
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const quizId = new URLSearchParams(window.location.search).get("quiz");
        if (!quizId) {
          if (active) setErrorMsg("No quiz ID specified.");
          return;
        }

        const identity = await resolveOfflineUser();
        const userId = identity?.userId ?? "demo";

        let loadedPack = await getDownloadedQuizPack(quizId);
        if (!loadedPack && navigator.onLine) {
          loadedPack = await downloadQuizPack(quizId);
        }

        if (!loadedPack) {
          if (active) {
            setErrorMsg(
              "This quiz has not been downloaded for offline use yet. Connect to the internet to download it first."
            );
          }
          return;
        }

        const resumedAttempt = await createOrResumeAttempt({
          userId,
          pack: loadedPack,
        });

        const initialSelections: Record<string, number | null> = {};
        const initialTheory: Record<string, string> = {};
        for (const [qId, ans] of Object.entries(resumedAttempt.answers)) {
          initialSelections[qId] = ans.selected_option;
          if (ans.theory_answer) initialTheory[qId] = ans.theory_answer;
        }

        if (!active) return;
        setPack(loadedPack);
        setAttempt(resumedAttempt);
        setSelectedOptions(initialSelections);
        setTheoryAnswers(initialTheory);

        if (loadedPack.quiz.duration_seconds) {
          const elapsedSec = Math.floor(
            (Date.now() - new Date(resumedAttempt.startedAt).getTime()) / 1000
          );
          const remaining = Math.max(loadedPack.quiz.duration_seconds - elapsedSec, 0);
          setSecondsRemaining(remaining);
        }
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Failed to load quiz.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Monotonic countdown when timed
  useEffect(() => {
    if (secondsRemaining === null || submitting || !pack || !attempt) return;
    if (secondsRemaining <= 0) {
      void submitRef.current?.();
      return;
    }

    const id = setInterval(() => {
      setSecondsRemaining((prev) => (prev !== null ? Math.max(prev - 1, 0) : null));
    }, 1000);
    return () => clearInterval(id);
  }, [secondsRemaining, submitting, pack, attempt]);

  const handleSelectOption = async (questionId: string, optionIdx: number) => {
    if (!attempt || submitting) return;
    setSelectedOptions((prev) => ({ ...prev, [questionId]: optionIdx }));
    await saveAttemptAnswer({
      clientAttemptId: attempt.clientAttemptId,
      questionId,
      selectedOption: optionIdx,
      theoryAnswer: theoryAnswers[questionId] ?? null,
    });
  };

  const handleTheoryChange = async (questionId: string, text: string) => {
    if (!attempt || submitting) return;
    setTheoryAnswers((prev) => ({ ...prev, [questionId]: text }));
    await saveAttemptAnswer({
      clientAttemptId: attempt.clientAttemptId,
      questionId,
      selectedOption: selectedOptions[questionId] ?? null,
      theoryAnswer: text,
    });
  };

  const handleSubmit = async () => {
    if (!pack || !attempt || submitting) return;
    setSubmitting(true);
    try {
      const submitted = await submitOfflineAttempt({
        clientAttemptId: attempt.clientAttemptId,
        pack,
      });
      await registerBackgroundSync();
      void syncNow(true);
      const resultsUrl = `/results?attempt=${encodeURIComponent(submitted.clientAttemptId)}`;
      if (navigator.onLine) {
        router.push(resultsUrl);
      } else {
        const resultsLink = document.createElement("a");
        resultsLink.href = resultsUrl;
        resultsLink.className = "sr-only";
        resultsLink.setAttribute("aria-hidden", "true");
        document.body.append(resultsLink);
        resultsLink.click();
        resultsLink.remove();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save attempt on device.");
      setSubmitting(false);
    }
  };

  useEffect(() => {
    submitRef.current = handleSubmit;
  });

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  if (loading) {
    return (
      <div className="p-4 sm:p-8 flex items-center justify-center min-h-[60vh] text-sm text-muted-foreground gap-2">
        <Loader2 size={18} className="animate-spin text-primary" /> Loading quiz from device…
      </div>
    );
  }

  if (errorMsg || !pack || !attempt) {
    return (
      <div className="p-4 sm:p-6 md:p-8 max-w-xl mx-auto">
        <div className="glass p-8 rounded-3xl border border-border/60 text-center space-y-4">
          <p className="text-sm font-bold text-rose-400">{errorMsg ?? "Quiz unavailable."}</p>
          <Link
            href="/quizzes"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
          >
            <ArrowLeft size={14} /> Back to Quizzes
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-4xl mx-auto space-y-5 md:space-y-6 animate-in fade-in duration-300">
      <div className="glass p-5 rounded-3xl border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-primary/15 text-primary border border-primary/20">
              {pack.quiz.mode} Mode
            </span>
            <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
              {isOnline ? <CheckCircle2 size={11} /> : <WifiOff size={11} />}
              Autosaved locally
            </span>
          </div>
          <h1 className="text-xl font-extrabold">{pack.quiz.title}</h1>
        </div>

        <div className="flex items-center gap-3">
          {secondsRemaining !== null && (
            <div className="px-3.5 py-2 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20 text-xs font-black flex items-center gap-1.5">
              <Clock size={14} /> {formatTimer(secondsRemaining)}
            </div>
          )}
          <Link
            href="/quizzes"
            className="px-3 py-2 rounded-xl bg-foreground/5 border border-border text-xs font-bold hover:bg-foreground/10"
          >
            Save & Exit
          </Link>
        </div>
      </div>

      <div className="space-y-5">
        {pack.questions.map((q, idx) => (
          <div
            key={q.id}
            className="glass p-6 rounded-3xl border border-border/60 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-bold text-sm leading-relaxed">
                <span className="text-primary font-black mr-2">Q{idx + 1}.</span>
                {q.prompt}
              </h2>
              <span className="text-[9px] uppercase font-black px-2 py-0.5 rounded bg-foreground/5 border border-border shrink-0">
                {q.type}
              </span>
            </div>

            {q.type === "objective" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {q.options.map((opt, optIdx) => {
                  const selected = selectedOptions[q.id] === optIdx;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => void handleSelectOption(q.id, optIdx)}
                      disabled={submitting}
                      className={`text-left p-4 rounded-2xl border text-xs font-semibold transition-all cursor-pointer ${
                        selected
                          ? "bg-primary/15 border-primary text-foreground font-extrabold"
                          : "bg-foreground/[0.02] border-border hover:border-primary/40 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span className="font-black mr-2 uppercase">
                        {String.fromCharCode(97 + optIdx)}.
                      </span>
                      {opt}
                    </button>
                  );
                })}
              </div>
            ) : (
              <textarea
                value={theoryAnswers[q.id] ?? ""}
                onChange={(e) => void handleTheoryChange(q.id, e.target.value)}
                disabled={submitting}
                placeholder="Write your short answer here (autosaved to device)..."
                className="w-full h-28 rounded-2xl bg-foreground/5 border border-border p-4 text-xs font-medium focus:outline-none focus:border-primary/50 resize-none"
              />
            )}
          </div>
        ))}
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={submitting}
          className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-primary text-primary-foreground font-extrabold text-sm hover:opacity-95 transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
          {submitting ? "Saving Attempt…" : "Submit Quiz"}
        </button>
      </div>
    </div>
  );
}
