"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Download,
  HardDrive,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  WifiOff,
  AlertTriangle,
} from "lucide-react";
import { resolveOfflineUser } from "@/lib/offline/auth-cache";
import { listUserAttempts } from "@/lib/offline/attempts";
import type { OfflineAttemptRecord, OfflineQuizPack } from "@/lib/offline/db";
import {
  deleteDownloadedQuizPack,
  downloadQuizPack,
  listDownloadedQuizPacks,
  saveLocalQuizPack,
} from "@/lib/offline/packs";
import { getSyncStateSnapshot, subscribeSyncState, syncNow } from "@/lib/offline/sync-engine";
import {
  getOnlineStatusServerSnapshot,
  getOnlineStatusSnapshot,
  subscribeToOnlineStatus,
} from "@/utils/browser-state";
import type { QuizRow } from "@/types/database";

function SyncBadge({ status }: { status: OfflineAttemptRecord["status"] }) {
  switch (status) {
    case "synced":
      return (
        <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
          Synced
        </span>
      );
    case "syncing":
      return (
        <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30 animate-pulse">
          Syncing
        </span>
      );
    case "pending_sync":
      return (
        <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30">
          Saved on device
        </span>
      );
    case "rejected":
      return (
        <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30">
          Needs attention
        </span>
      );
    default:
      return (
        <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-foreground/10 text-muted-foreground border border-border">
          In progress
        </span>
      );
  }
}

export default function OfflineQuizzesPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [packs, setPacks] = useState<OfflineQuizPack[]>([]);
  const [remoteQuizzes, setRemoteQuizzes] = useState<QuizRow[]>([]);
  const [attempts, setAttempts] = useState<OfflineAttemptRecord[]>([]);
  const [modeFilter, setModeFilter] = useState<"all" | "practice" | "exam">("all");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // Quick offline AI pack generator
  const [aiTopic, setAiTopic] = useState("");
  const [aiCount, setAiCount] = useState(5);
  const [generatingAiPack, setGeneratingAiPack] = useState(false);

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

  const loadLocalState = useCallback(async (uid: string | null) => {
    const [localPacks, localAttempts] = await Promise.all([
      listDownloadedQuizPacks(),
      uid ? listUserAttempts(uid) : Promise.resolve([]),
    ]);
    setPacks(localPacks);
    setAttempts(localAttempts);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const identity = await resolveOfflineUser();
        const uid = identity?.userId ?? null;
        if (active) setUserId(uid);

        await loadLocalState(uid);
        if (active) setLoading(false);

        if (navigator.onLine) {
          try {
            const res = await fetch("/api/v1/quizzes?limit=30", { cache: "no-store" });
            if (res.ok) {
              const data = await res.json();
              if (active && Array.isArray(data.items)) {
                setRemoteQuizzes(data.items);
              }
            }
          } catch {
            // Ignore offline fetch failures
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [loadLocalState]);

  // Refresh attempts whenever sync completes
  useEffect(() => {
    if (syncState.isSyncing || !userId) return;
    let active = true;
    (async () => {
      const [localPacks, localAttempts] = await Promise.all([
        listDownloadedQuizPacks(),
        listUserAttempts(userId),
      ]);
      if (!active) return;
      setPacks(localPacks);
      setAttempts(localAttempts);
    })();
    return () => {
      active = false;
    };
  }, [syncState.isSyncing, syncState.lastSyncedAt, userId]);

  const handleDownloadPack = async (quizId: string) => {
    setDownloadingId(quizId);
    setNotice(null);
    try {
      await downloadQuizPack(quizId);
      await loadLocalState(userId);
      setNotice("Quiz pack downloaded to this device for offline practice.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to download quiz pack.");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeletePack = async (quizId: string) => {
    await deleteDownloadedQuizPack(quizId);
    await loadLocalState(userId);
  };

  const handleGenerateLocalPack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiTopic.trim()) return;
    setGeneratingAiPack(true);
    setNotice(null);

    try {
      const res = await fetch("/api/v1/quizzes/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: aiTopic.trim(),
          mode: "practice",
          format: "Quiz",
          count: aiCount,
          save_draft: Boolean(userId && userId !== "demo"),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || "Failed to generate quiz pack.");
      }

      const quizId =
        data.quiz_id ||
        (typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `local-${Date.now()}`);

      const isServerBacked = Boolean(data.quiz_id);

      // If server saved the draft, fetch the canonical offline pack so question IDs match Postgres
      if (isServerBacked) {
        await downloadQuizPack(quizId);
      } else {
        await saveLocalQuizPack({
          quizId,
          subjectId: null,
          version: 1,
          downloadedAt: new Date().toISOString(),
          isLocalDraft: true,
          quiz: {
            id: quizId,
            title: data.title || aiTopic.trim(),
            mode: "practice",
            duration_seconds: null,
            version: 1,
          },
          questions: (
            (data.questions || []) as Array<{
              type?: "objective" | "theory";
              prompt: string;
              options?: string[];
              correct_option?: number | null;
              sample_answer?: string | null;
              explanation?: string;
            }>
          ).map((q, idx) => ({
            id: `local-q-${idx}-${Date.now()}`,
            quiz_id: quizId,
            topic_id: null,
            type: q.type || "objective",
            prompt: q.prompt,
            options: q.options || [],
            difficulty: "medium",
            position: idx,
            key: {
              correct_option: q.correct_option ?? 0,
              sample_answer: q.sample_answer ?? null,
              explanation: q.explanation ?? "",
            },
          })),
        });
      }

      setAiTopic("");
      await loadLocalState(userId);
      setNotice("Offline practice pack ready on this device!");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not generate offline pack.");
    } finally {
      setGeneratingAiPack(false);
    }
  };

  const downloadedIds = new Set(packs.map((p) => p.quizId));
  const filteredRemote = remoteQuizzes.filter(
    (q) => modeFilter === "all" || q.mode === modeFilter
  );
  const filteredPacks = packs.filter(
    (p) => modeFilter === "all" || p.quiz.mode === modeFilter
  );

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6 md:space-y-8 max-w-5xl mx-auto animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Offline Quizzes & Packs</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Download quizzes once, revise in airplane mode, and sync attempts automatically.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1.5 ${
              isOnline
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                : "bg-amber-500/10 text-amber-400 border-amber-500/20"
            }`}
          >
            {isOnline ? <CheckCircle2 size={13} /> : <WifiOff size={13} />}
            {isOnline ? "Online" : "Offline Mode"}
          </span>

          {isOnline && syncState.pendingCount > 0 && (
            <button
              type="button"
              onClick={() => void syncNow(true)}
              disabled={syncState.isSyncing}
              className="px-3.5 py-1.5 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5 hover:opacity-95 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={syncState.isSyncing ? "animate-spin" : ""} />
              Sync Now ({syncState.pendingCount})
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="p-4 rounded-2xl glass border border-primary/30 text-xs font-semibold text-foreground flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-muted-foreground hover:text-foreground cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Quick AI Pack Saver (Online -> Offline) */}
      <form
        onSubmit={handleGenerateLocalPack}
        className="glass p-5 rounded-3xl border border-primary/20 bg-primary/5 flex flex-col md:flex-row gap-3 items-stretch md:items-center"
      >
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="p-2.5 rounded-xl bg-primary/15 text-primary">
            <Sparkles size={18} />
          </div>
          <div>
            <p className="text-xs font-extrabold text-primary">Generate Offline Practice Pack</p>
            <p className="text-[11px] text-muted-foreground">Saves to IndexedDB for offline revision</p>
          </div>
        </div>
        <input
          type="text"
          value={aiTopic}
          onChange={(e) => setAiTopic(e.target.value)}
          placeholder="Topic (e.g. Organic Chemistry Alkanes, CSC 301 Deadlocks)..."
          disabled={!isOnline || generatingAiPack}
          className="flex-1 bg-background border border-border rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-primary/50"
        />
        <select
          value={aiCount}
          onChange={(e) => setAiCount(Number(e.target.value))}
          disabled={!isOnline || generatingAiPack}
          className="bg-background border border-border rounded-xl px-3 py-2.5 text-xs font-bold dark:bg-zinc-900"
        >
          <option value={5}>5 Qs</option>
          <option value={10}>10 Qs</option>
          <option value={15}>15 Qs</option>
        </select>
        <button
          type="submit"
          disabled={!isOnline || generatingAiPack || !aiTopic.trim()}
          className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-bold text-xs uppercase tracking-wider hover:opacity-95 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
        >
          {generatingAiPack ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
          {generatingAiPack ? "Saving…" : "Build & Save"}
        </button>
      </form>

      {/* Mode Filter */}
      <div className="flex gap-2">
        {(["all", "practice", "exam"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setModeFilter(m)}
            className={`px-4 py-2 rounded-xl text-xs font-bold capitalize cursor-pointer transition-all ${
              modeFilter === m
                ? "bg-primary text-primary-foreground"
                : "glass border border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {m === "all" ? "All Modes" : `${m} Mode`}
          </button>
        ))}
      </div>

      {/* Section 1: Downloaded on this device */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <HardDrive size={18} className="text-emerald-400" />
          <h2 className="text-lg font-extrabold">Saved on Device ({filteredPacks.length})</h2>
        </div>

        {loading ? (
          <div className="glass p-8 rounded-3xl text-center text-xs text-muted-foreground">
            <Loader2 size={16} className="inline animate-spin mr-2" /> Loading offline packs…
          </div>
        ) : filteredPacks.length === 0 ? (
          <div className="glass p-8 rounded-3xl border border-border/60 text-center space-y-2">
            <p className="text-sm font-bold">No offline quiz packs saved yet</p>
            <p className="text-xs text-muted-foreground">
              Download a curriculum quiz below or generate an AI practice pack while online.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPacks.map((pack) => (
              <div
                key={pack.quizId}
                className="glass p-5 rounded-3xl border border-emerald-500/20 bg-emerald-500/5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                      {pack.quiz.mode} · v{pack.version}
                    </span>
                    <span className="text-[11px] text-muted-foreground font-semibold">
                      {pack.questions.length} questions
                    </span>
                  </div>
                  <h3 className="font-extrabold text-base">{pack.quiz.title}</h3>
                  <p className="text-[11px] text-muted-foreground">
                    Saved {new Date(pack.downloadedAt).toLocaleDateString("en-NG", { month: "short", day: "numeric" })}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-border/20">
                  <a
                    href={`/take?quiz=${encodeURIComponent(pack.quizId)}`}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 hover:opacity-95"
                  >
                    <Play size={13} /> Take Quiz
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleDeletePack(pack.quizId)}
                    className="p-2.5 rounded-xl bg-foreground/5 hover:bg-rose-500/15 text-muted-foreground hover:text-rose-400 border border-border cursor-pointer"
                    title="Remove offline pack"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Curriculum Quizzes from Server */}
      {isOnline && (
        <section className="space-y-4">
          <h2 className="text-lg font-extrabold">Available Online Quizzes ({filteredRemote.length})</h2>
          {filteredRemote.length === 0 ? (
            <div className="glass p-6 rounded-3xl border border-border/50 text-xs text-muted-foreground">
              No published curriculum quizzes found yet. Use the AI pack builder above or wait for curriculum seed data in Phase 4.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredRemote.map((q) => {
                const isSaved = downloadedIds.has(q.id);
                return (
                  <div
                    key={q.id}
                    className="glass p-5 rounded-3xl border border-border/60 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                          {q.mode} · v{q.version}
                        </span>
                        {q.duration_seconds && (
                          <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                            <Clock size={11} /> {Math.round(q.duration_seconds / 60)}m
                          </span>
                        )}
                      </div>
                      <h3 className="font-extrabold text-base">{q.title}</h3>
                    </div>

                    <div className="flex gap-2 pt-2 border-t border-border/20">
                      <button
                        type="button"
                        onClick={() => void handleDownloadPack(q.id)}
                        disabled={downloadingId === q.id}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {downloadingId === q.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Download size={13} />
                        )}
                        {isSaved ? "Refresh Pack" : "Download Offline"}
                      </button>
                      <Link
                        href={`/take?quiz=${encodeURIComponent(q.id)}`}
                        className="py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center gap-1 hover:opacity-95"
                      >
                        Start
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Section 3: Device Attempt Queue & Sync States */}
      <section className="space-y-4">
        <h2 className="text-lg font-extrabold">Device Attempts & Sync Log ({attempts.length})</h2>
        {attempts.length === 0 ? (
          <div className="glass p-6 rounded-3xl border border-border/50 text-xs text-muted-foreground">
            No offline or queued quiz attempts on this device yet.
          </div>
        ) : (
          <div className="space-y-3">
            {attempts.map((a) => (
              <div
                key={a.clientAttemptId}
                className="glass p-4 rounded-2xl border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-bold text-sm">{a.quizTitle}</h4>
                    <SyncBadge status={a.status} />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {a.status === "in_progress"
                      ? `Started ${new Date(a.startedAt).toLocaleString("en-NG")}`
                      : `Submitted ${a.submittedAt ? new Date(a.submittedAt).toLocaleString("en-NG") : "recently"}`}
                    {a.lastError && (
                      <span className="text-rose-400 ml-2 inline-flex items-center gap-1">
                        <AlertTriangle size={11} /> {a.lastError}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {(a.serverScore !== null || a.provisionalScore !== null) && (
                    <span className="font-black text-sm text-primary">
                      {a.serverScore ?? a.provisionalScore}/{a.totalQuestions}
                    </span>
                  )}
                  <Link
                    href={
                      a.status === "in_progress"
                        ? `/take?quiz=${encodeURIComponent(a.quizId)}`
                        : `/results?attempt=${encodeURIComponent(a.clientAttemptId)}`
                    }
                    className="px-3.5 py-2 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border text-xs font-bold"
                  >
                    {a.status === "in_progress" ? "Resume" : "View"}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
