"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Eye,
  Flame,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { resolveOfflineUser } from "@/lib/offline/auth-cache";
import { computeNextRevision, isRevisionItemDue } from "@/lib/adaptive/revision-engine";
import {
  readLocalRevisionQueue,
  readLocalTopicMastery,
  writeLocalRevisionQueue,
} from "@/utils/demo-storage";
import type { RevisionScheduleItem, TopicMasteryRecord } from "@/types/database";

export default function RevisionPage() {
  const [items, setItems] = useState<RevisionScheduleItem[]>([]);
  const [mastery, setMastery] = useState<TopicMasteryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [reviewedToday, setReviewedToday] = useState(0);

  // Quick add card
  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newFront, setNewFront] = useState("");
  const [newBack, setNewBack] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      const identity = await resolveOfflineUser();
      const demoMode = !identity || identity.isDemo;
      if (active) setIsDemo(demoMode);

      const localQueue = readLocalRevisionQueue();
      const localMastery = readLocalTopicMastery();
      if (active) {
        setItems(localQueue);
        setMastery(localMastery);
      }

      if (!demoMode && typeof navigator !== "undefined" && navigator.onLine) {
        try {
          const [revRes, masRes] = await Promise.all([
            fetch("/api/v1/revision/due", { cache: "no-store" }),
            fetch("/api/v1/learning/mastery", { cache: "no-store" }),
          ]);
          if (revRes.ok) {
            const revData = await revRes.json();
            if (active && Array.isArray(revData.allItems)) {
              setItems(revData.allItems);
              writeLocalRevisionQueue(revData.allItems);
            }
          }
          if (masRes.ok) {
            const masData = await masRes.json();
            if (active && Array.isArray(masData.mastery)) {
              setMastery(masData.mastery);
            }
          }
        } catch {
          // Offline fallback remains active
        }
      }

      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const dueItems = items.filter((item) => isRevisionItemDue(item));
  const currentCard = dueItems[0] ?? null;

  const handleRate = async (quality: number) => {
    if (!currentCard) return;
    const updated = computeNextRevision(currentCard, quality);
    const nextList = items.map((item) =>
      item.id === currentCard.id ? updated : item
    );
    setItems(nextList);
    writeLocalRevisionQueue(nextList);
    setRevealed(false);
    setReviewedToday((n) => n + 1);

    if (!isDemo && typeof navigator !== "undefined" && navigator.onLine) {
      try {
        await fetch("/api/v1/revision/due", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ item_id: currentCard.id, quality }),
        });
      } catch {
        // Already saved locally
      }
    }
  };

  const handleAddCard = () => {
    if (!newFront.trim() || !newBack.trim()) return;
    const item: RevisionScheduleItem = {
      id: crypto.randomUUID(),
      item_type: "flashcard",
      topic_key: newTitle.trim().toLowerCase().replace(/\s+/g, "-") || "custom-card",
      title: newTitle.trim() || "Personal Revision Card",
      front_text: newFront.trim(),
      back_text: newBack.trim(),
      ease_factor: 2.5,
      interval_days: 1,
      repetitions: 0,
      missed_count: 0,
      due_at: new Date().toISOString(),
      last_reviewed_at: null,
    };
    const next = [item, ...items];
    setItems(next);
    writeLocalRevisionQueue(next);
    setNewTitle("");
    setNewFront("");
    setNewBack("");
    setShowAdd(false);
  };

  const weakTopics = [...mastery]
    .filter((m) => m.attempts_count > 0 && m.mastery_score < 75)
    .sort((a, b) => a.mastery_score - b.mastery_score)
    .slice(0, 6);

  return (
    <div className="p-4 sm:p-6 md:p-10 space-y-8 animate-in fade-in duration-500 max-w-5xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border/40 pb-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-bold uppercase tracking-wider">
            <RefreshCw size={14} /> Spaced Repetition
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">Revision Centre</h1>
          <p className="text-sm text-muted-foreground">
            Questions you miss in Diagnostic, Practice, or Exam modes automatically enter your
            spaced-repetition queue so you revisit them before forgetting.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-2 rounded-xl border border-border/60 px-4 py-2 text-xs font-bold hover:bg-foreground/5 cursor-pointer shrink-0"
        >
          <Plus size={14} /> Add Revision Card
        </button>
      </header>

      {/* Summary Bar */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-2xl border border-border/50 bg-card/80 p-4">
          <p className="text-xs text-muted-foreground">Due right now</p>
          <p className="text-2xl font-extrabold tabular-nums mt-1">{dueItems.length}</p>
        </div>
        <div className="rounded-2xl border border-border/50 bg-card/80 p-4">
          <p className="text-xs text-muted-foreground">Reviewed this session</p>
          <p className="text-2xl font-extrabold tabular-nums mt-1 text-emerald-400">
            {reviewedToday}
          </p>
        </div>
        <div className="rounded-2xl border border-border/50 bg-card/80 p-4">
          <p className="text-xs text-muted-foreground">Total in queue</p>
          <p className="text-2xl font-extrabold tabular-nums mt-1">{items.length}</p>
        </div>
      </div>

      {showAdd && (
        <div className="rounded-2xl border border-border/50 bg-card/80 p-5 space-y-3">
          <h2 className="text-sm font-bold">Add Custom Flashcard</h2>
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Topic / Course (e.g. Organic Chemistry)"
            className="w-full rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-sm focus:border-primary focus:outline-none"
          />
          <textarea
            rows={2}
            value={newFront}
            onChange={(e) => setNewFront(e.target.value)}
            placeholder="Question or concept prompt..."
            className="w-full rounded-xl border border-border/60 bg-background/60 p-3 text-sm focus:border-primary focus:outline-none"
          />
          <textarea
            rows={2}
            value={newBack}
            onChange={(e) => setNewBack(e.target.value)}
            placeholder="Answer or key rule..."
            className="w-full rounded-xl border border-border/60 bg-background/60 p-3 text-sm focus:border-primary focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-xl px-3 py-2 text-xs font-bold text-muted-foreground cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleAddCard}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground cursor-pointer"
            >
              Save Card
            </button>
          </div>
        </div>
      )}

      {/* Active Review Card */}
      <section className="rounded-2xl border border-border/50 bg-card/80 p-6 space-y-5">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 size={18} className="animate-spin" /> Loading spaced-repetition queue...
          </div>
        ) : currentCard ? (
          <>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {currentCard.title} ·{" "}
                {currentCard.item_type === "missed_question"
                  ? "Missed question"
                  : "Flashcard"}
              </span>
              <span className="tabular-nums">
                Interval {currentCard.interval_days}d · Missed {currentCard.missed_count}x
              </span>
            </div>

            <div className="rounded-xl border border-border/40 bg-background/50 p-6 min-h-[150px] flex flex-col justify-center space-y-4">
              <p className="text-lg font-bold leading-relaxed text-foreground">
                {currentCard.front_text}
              </p>

              {revealed && (
                <div className="pt-4 border-t border-border/40 text-sm text-muted-foreground leading-relaxed animate-in fade-in duration-200">
                  <p className="text-xs font-bold uppercase tracking-wider text-primary mb-1">
                    Answer &amp; Explanation
                  </p>
                  <p className="text-foreground">{currentCard.back_text}</p>
                </div>
              )}
            </div>

            {!revealed ? (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 cursor-pointer"
              >
                <Eye size={16} /> Reveal Answer
              </button>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleRate(1)}
                  className="rounded-xl border border-destructive/40 bg-destructive/10 py-2.5 text-xs font-bold text-destructive hover:bg-destructive/20 cursor-pointer"
                >
                  Again · 1 day
                </button>
                <button
                  type="button"
                  onClick={() => handleRate(3)}
                  className="rounded-xl border border-amber-500/40 bg-amber-500/10 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                >
                  Hard · Short step
                </button>
                <button
                  type="button"
                  onClick={() => handleRate(4)}
                  className="rounded-xl border border-primary/40 bg-primary/10 py-2.5 text-xs font-bold text-primary hover:bg-primary/20 cursor-pointer"
                >
                  Good · Standard
                </button>
                <button
                  type="button"
                  onClick={() => handleRate(5)}
                  className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2.5 text-xs font-bold text-emerald-400 hover:bg-emerald-500/20 cursor-pointer"
                >
                  Easy · Boost
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="py-10 text-center space-y-3">
            <CheckCircle2 size={36} className="mx-auto text-emerald-400" />
            <h2 className="text-lg font-bold">You are caught up on due revisions</h2>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Take a Diagnostic or Practice test on any approved syllabus topic—missed concepts
              will automatically populate here for scheduled recall.
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Link
                href="/assessments?mode=practice"
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
              >
                <RotateCcw size={14} /> Practice Weak Topics
              </Link>
              <Link
                href="/curriculum"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border/60 px-4 py-2 text-xs font-bold"
              >
                <BookOpen size={14} /> Open My Curriculum
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* Weak Topics Needing Attention */}
      {weakTopics.length > 0 && (
        <section className="rounded-2xl border border-border/50 bg-card/80 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Flame size={15} className="text-amber-400" /> Weak Topics Under 75% Mastery
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {weakTopics.map((topic) => (
              <div
                key={topic.topic_key}
                className="rounded-xl border border-border/40 bg-background/40 p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{topic.topic_title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                    {Math.round(topic.mastery_score)}% mastery · {topic.evidence_sessions} session(s) ·{" "}
                    {topic.current_difficulty}
                  </p>
                </div>
                <Link
                  href={`/assessments?mode=practice&topic=${encodeURIComponent(topic.topic_title)}`}
                  className="rounded-lg bg-primary/15 text-primary px-3 py-1.5 text-xs font-bold shrink-0 hover:bg-primary/25"
                >
                  Practice
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
