"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { getAttemptById } from "@/lib/offline/attempts";
import type { OfflineAttemptRecord, OfflineQuizPack } from "@/lib/offline/db";
import { getDownloadedQuizPack } from "@/lib/offline/packs";
import { getSyncStateSnapshot, subscribeSyncState, syncNow } from "@/lib/offline/sync-engine";
import {
  getOnlineStatusServerSnapshot,
  getOnlineStatusSnapshot,
  subscribeToOnlineStatus,
} from "@/utils/browser-state";

export default function ResultsPage() {
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<OfflineAttemptRecord | null>(null);
  const [pack, setPack] = useState<OfflineQuizPack | null>(null);
  const [loading, setLoading] = useState(true);

  const isOnline = useSyncExternalStore(
    subscribeToOnlineStatus,
    getOnlineStatusSnapshot,
    getOnlineStatusServerSnapshot
  );
  const syncState = useSyncExternalStore(
    subscribeSyncState,
    getSyncStateSnapshot,
    getSyncStateSnapshot
  );

  const reloadAttempt = useCallback(async (id: string) => {
    const rec = await getAttemptById(id);
    setAttempt(rec);
    if (rec) {
      const p = await getDownloadedQuizPack(rec.quizId);
      setPack(p);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const id = new URLSearchParams(window.location.search).get("attempt");
        if (!id) return;
        if (active) setAttemptId(id);
        await reloadAttempt(id);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [reloadAttempt]);

  // Automatically reflect server-updated score once background sync finishes
  useEffect(() => {
    if (!attemptId || syncState.isSyncing) return;
    let active = true;
    (async () => {
      const rec = await getAttemptById(attemptId);
      const p = rec ? await getDownloadedQuizPack(rec.quizId) : null;
      if (!active) return;
      setAttempt(rec);
      setPack(p);
    })();
    return () => {
      active = false;
    };
  }, [attemptId, syncState.isSyncing, syncState.lastSyncedAt]);

  if (loading) {
    return (
      <div className="p-4 sm:p-8 flex items-center justify-center min-h-[60vh] text-sm text-muted-foreground gap-2">
        <Loader2 size={18} className="animate-spin text-primary" /> Loading attempt results…
      </div>
    );
  }

  if (!attempt) {
    return (
      <div className="p-4 sm:p-6 md:p-8 max-w-xl mx-auto">
        <div className="glass p-8 rounded-3xl border border-border/60 text-center space-y-4">
          <p className="text-sm font-bold">Attempt not found on this device.</p>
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

  const displayScore = attempt.serverScore ?? attempt.provisionalScore;
  const isWaitingExamScore =
    attempt.mode === "exam" && attempt.status !== "synced" && displayScore === null;

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-4xl mx-auto space-y-5 md:space-y-6 animate-in fade-in duration-300">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/quizzes"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft size={14} /> Back to Quizzes
        </Link>

        {isOnline && attempt.status === "pending_sync" && (
          <button
            type="button"
            onClick={() => void syncNow(true)}
            disabled={syncState.isSyncing}
            className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={13} className={syncState.isSyncing ? "animate-spin" : ""} />
            Sync Now
          </button>
        )}
      </div>

      {/* Summary Card */}
      <div className="glass p-6 md:p-8 rounded-3xl border border-border/60 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3.5 rounded-2xl bg-primary/15 text-primary">
              <Award size={28} />
            </div>
            <div>
              <h1 className="text-xl font-extrabold">{attempt.quizTitle}</h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                {attempt.mode.toUpperCase()} Mode · Submitted{" "}
                {attempt.submittedAt
                  ? new Date(attempt.submittedAt).toLocaleString("en-NG")
                  : "locally"}
              </p>
            </div>
          </div>

          <div>
            {attempt.status === "synced" && (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <CheckCircle2 size={13} /> Synced
              </span>
            )}
            {attempt.status === "syncing" && (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-primary/15 text-primary border border-primary/30 animate-pulse">
                <RefreshCw size={13} className="animate-spin" /> Syncing
              </span>
            )}
            {attempt.status === "pending_sync" && (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <Clock size={13} /> Saved on device · Will sync automatically
              </span>
            )}
            {attempt.status === "rejected" && (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-rose-500/15 text-rose-400 border border-rose-500/30">
                <AlertTriangle size={13} /> Needs attention
              </span>
            )}
          </div>
        </div>

        {attempt.lastError && (
          <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-xs font-semibold text-rose-400">
            {attempt.lastError}
          </div>
        )}

        {isWaitingExamScore ? (
          <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs font-semibold text-amber-300">
            Submitted and saved safely on this device. Official exam-mode results will appear automatically once synced with the server.
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-4 pt-2">
            <div className="p-4 rounded-2xl bg-foreground/5 border border-border/50 text-center">
              <p className="text-[10px] uppercase font-bold text-muted-foreground">
                {attempt.serverScore !== null ? "Verified Score" : "Provisional Score"}
              </p>
              <p className="text-2xl font-black text-primary mt-1">
                {displayScore ?? 0}/{attempt.totalQuestions}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-foreground/5 border border-border/50 text-center">
              <p className="text-[10px] uppercase font-bold text-muted-foreground">Percentage</p>
              <p className="text-2xl font-black mt-1">{attempt.percentage ?? 0}%</p>
            </div>
            <div className="p-4 rounded-2xl bg-foreground/5 border border-border/50 text-center">
              <p className="text-[10px] uppercase font-bold text-muted-foreground">Grade</p>
              <p className="text-2xl font-black text-emerald-400 mt-1">{attempt.grade ?? "—"}</p>
            </div>
          </div>
        )}
      </div>

      {/* Per-Question Breakdown (available when pack includes practice keys) */}
      {pack && (
        <div className="space-y-4">
          <h2 className="text-lg font-extrabold">Question Review</h2>
          {pack.questions.map((q, idx) => {
            const userAns = attempt.answers[q.id];
            const hasKey = Boolean(q.key);
            const isCorrect =
              hasKey &&
              q.type === "objective" &&
              userAns?.selected_option === q.key?.correct_option;

            return (
              <div
                key={q.id}
                className="glass p-5 rounded-3xl border border-border/60 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="font-bold text-sm">
                    <span className="text-primary font-black mr-2">Q{idx + 1}.</span>
                    {q.prompt}
                  </p>
                  {hasKey && q.type === "objective" && (
                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 rounded ${
                        isCorrect
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-rose-500/15 text-rose-400"
                      }`}
                    >
                      {isCorrect ? "Correct" : "Missed"}
                    </span>
                  )}
                </div>

                {q.type === "objective" ? (
                  <div className="text-xs text-muted-foreground space-y-1">
                    <p>
                      <strong className="text-foreground">Your answer:</strong>{" "}
                      {userAns?.selected_option !== null && userAns?.selected_option !== undefined
                        ? q.options[userAns.selected_option] ?? "—"
                        : "Unanswered"}
                    </p>
                    {hasKey && q.key?.correct_option !== null && q.key?.correct_option !== undefined && (
                      <p>
                        <strong className="text-emerald-400">Correct answer:</strong>{" "}
                        {q.options[q.key.correct_option]}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground space-y-1">
                    <p>
                      <strong className="text-foreground">Your response:</strong>{" "}
                      {userAns?.theory_answer || "No response"}
                    </p>
                    {hasKey && q.key?.sample_answer && (
                      <p>
                        <strong className="text-emerald-400">Model answer:</strong>{" "}
                        {q.key.sample_answer}
                      </p>
                    )}
                  </div>
                )}

                {hasKey && q.key?.explanation && (
                  <div className="p-3 rounded-xl bg-primary/5 border border-primary/15 text-xs text-muted-foreground">
                    <strong className="text-primary">Explanation:</strong> {q.key.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
