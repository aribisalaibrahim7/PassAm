"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpenCheck,
  Clock,
  Flame,
  Loader2,
  RotateCcw,
  Target,
  WifiOff,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { isRevisionItemDue } from "@/lib/adaptive/revision-engine";
import { resolveOfflineUser } from "@/lib/offline/auth-cache";
import { listUserAttempts } from "@/lib/offline/attempts";
import type { OfflineAttemptRecord } from "@/lib/offline/db";
import {
  getOnlineStatusServerSnapshot,
  getOnlineStatusSnapshot,
  subscribeToOnlineStatus,
} from "@/utils/browser-state";
import {
  readDemoArraysStorage,
  readDemoProfileStorage,
  readLocalRevisionQueue,
  readLocalSyllabi,
  readLocalTopicMastery,
} from "@/utils/demo-storage";
import type { DailyActivityRow, StudentCategory, TopicPerformanceRow } from "@/types/database";

interface ModeStat {
  mode: "diagnostic" | "practice" | "exam";
  count: number;
  avgPct: number;
}

interface AnalyticsSummary {
  totalAttempts: number;
  averageAccuracy: number;
  studyStreak: number;
  cardsMastered: number;
  weakTopicsCount: number;
  syllabusCoveragePct: number;
  masteredTopicsCount: number;
  totalTopicsCount: number;
  dueRevisionCount: number;
  modeBreakdown: ModeStat[];
}

const WEAK_THRESHOLD_PCT = 70;

export default function AnalyticsPage() {
  const [summary, setSummary] = useState<AnalyticsSummary>({
    totalAttempts: 0,
    averageAccuracy: 0,
    studyStreak: 0,
    cardsMastered: 0,
    weakTopicsCount: 0,
    syllabusCoveragePct: 0,
    masteredTopicsCount: 0,
    totalTopicsCount: 0,
    dueRevisionCount: 0,
    modeBreakdown: [
      { mode: "diagnostic", count: 0, avgPct: 0 },
      { mode: "practice", count: 0, avgPct: 0 },
      { mode: "exam", count: 0, avgPct: 0 },
    ],
  });
  const [studentCategory, setStudentCategory] = useState<StudentCategory>("university");
  const [topics, setTopics] = useState<TopicPerformanceRow[]>([]);
  const [dailyActivity, setDailyActivity] = useState<DailyActivityRow[]>([]);
  const [pendingOffline, setPendingOffline] = useState<OfflineAttemptRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const isOnline = useSyncExternalStore(
    subscribeToOnlineStatus,
    getOnlineStatusSnapshot,
    getOnlineStatusServerSnapshot
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const identity = await resolveOfflineUser();
        const uid = identity?.userId ?? "demo";
        const isDemo = !identity || identity.isDemo;

        const demoProfile = readDemoProfileStorage();
        if (active && demoProfile.studentCategory) {
          setStudentCategory(demoProfile.studentCategory);
        }

        const localAttempts = await listUserAttempts(uid);
        const queued = localAttempts.filter((a) => a.status !== "synced");
        if (active) setPendingOffline(queued);

        const buildLocalSnapshot = () => {
          const demoArrays = readDemoArraysStorage();
          const attemptsList = demoArrays.quizAttempts ?? [];
          const scoredLocal = localAttempts.filter((a) => a.percentage !== null);
          const masteryList = readLocalTopicMastery();
          const syllabi = readLocalSyllabi();
          const revQueue = readLocalRevisionQueue();

          const topicBuckets = new Map<
            string,
            {
              totalPct: number;
              count: number;
              totalQuestions: number;
              correct: number;
              lastAt: string;
              subject: string;
            }
          >();
          const dayBuckets = new Map<string, { totalPct: number; count: number; questions: number }>();

          const modeCounts: Record<"diagnostic" | "practice" | "exam", { count: number; totalPct: number }> = {
            diagnostic: { count: 0, totalPct: 0 },
            practice: { count: 0, totalPct: 0 },
            exam: { count: 0, totalPct: 0 },
          };

          const recordAttempt = (params: {
            topic: string;
            subject: string;
            pct: number;
            score: number;
            total: number;
            dateIso: string;
            typeLabel: string;
          }) => {
            const curT = topicBuckets.get(params.topic) ?? {
              totalPct: 0,
              count: 0,
              totalQuestions: 0,
              correct: 0,
              lastAt: params.dateIso,
              subject: params.subject,
            };
            curT.totalPct += params.pct;
            curT.count += 1;
            curT.totalQuestions += params.total;
            curT.correct += params.score;
            if (params.dateIso > curT.lastAt) curT.lastAt = params.dateIso;
            topicBuckets.set(params.topic, curT);

            const dayKey = params.dateIso.slice(0, 10);
            const curD = dayBuckets.get(dayKey) ?? { totalPct: 0, count: 0, questions: 0 };
            curD.totalPct += params.pct;
            curD.count += 1;
            curD.questions += params.total;
            dayBuckets.set(dayKey, curD);

            const low = params.typeLabel.toLowerCase();
            const mKey: "diagnostic" | "practice" | "exam" = low.includes("diag")
              ? "diagnostic"
              : low.includes("exam")
                ? "exam"
                : "practice";
            modeCounts[mKey].count += 1;
            modeCounts[mKey].totalPct += params.pct;
          };

          for (const a of attemptsList) {
            recordAttempt({
              topic: a.title || a.course || "General",
              subject: a.course || "Curriculum",
              pct: a.percentage ?? 0,
              score: a.score ?? 0,
              total: a.total ?? 1,
              dateIso: a.time || a.date || new Date().toISOString(),
              typeLabel: a.type || "practice",
            });
          }

          for (const a of scoredLocal) {
            recordAttempt({
              topic: a.quizTitle || "Offline Pack",
              subject: "Offline Pack",
              pct: a.percentage ?? 0,
              score: a.serverScore ?? a.provisionalScore ?? 0,
              total: a.totalQuestions || 1,
              dateIso: a.submittedAt || a.updatedAt,
              typeLabel: "practice",
            });
          }

          const localTopics: TopicPerformanceRow[] = Array.from(topicBuckets.entries()).map(
            ([title, b], idx) => ({
              user_id: uid,
              subject_id: null,
              subject_title: b.subject,
              topic_id: `local-topic-${idx}`,
              topic_title: title,
              attempts_count: b.totalQuestions,
              correct_count: b.correct,
              accuracy_pct: Math.round(b.totalPct / b.count),
              last_practiced_at: b.lastAt,
            })
          );

          // Merge topic_mastery records (from curriculum verification quizzes & adaptive assessments)
          const existingTitles = new Set(
            localTopics.map((t) => t.topic_title.toLowerCase().trim())
          );
          for (const m of masteryList) {
            const key = m.topic_title.toLowerCase().trim();
            if (!key || existingTitles.has(key)) continue;
            existingTitles.add(key);
            localTopics.push({
              user_id: uid,
              subject_id: null,
              subject_title: m.course_title || "Curriculum",
              topic_id: m.syllabus_topic_id ?? `mastery-${m.topic_key}`,
              topic_title: m.topic_title,
              attempts_count: m.attempts_count,
              correct_count: m.correct_count,
              accuracy_pct: m.mastery_score,
              last_practiced_at: m.last_assessed_at ?? new Date().toISOString(),
            });
          }

          localTopics.sort((a, b) => a.accuracy_pct - b.accuracy_pct);

          const localDays: DailyActivityRow[] = Array.from(dayBuckets.entries())
            .sort(([d1], [d2]) => d1.localeCompare(d2))
            .map(([day, b]) => ({
              user_id: uid,
              activity_day: day,
              attempts_count: b.count,
              questions_answered: b.questions,
              avg_percentage: Math.round(b.totalPct / b.count),
            }));

          const totalSyllabusTopics = syllabi.reduce((acc, s) => acc + (s.topics?.length ?? 0), 0);
          const completedSyllabusTopics = syllabi.reduce(
            (acc, s) => acc + (s.topics?.filter((t) => t.is_completed).length ?? 0),
            0
          );
          const syllabusCoveragePct =
            totalSyllabusTopics > 0
              ? Math.round((completedSyllabusTopics / totalSyllabusTopics) * 100)
              : 0;

          const masteredTopicsCount = masteryList.filter((m) => m.is_mastered).length;
          const now = new Date();
          const dueRevisionCount = revQueue.filter((item) => isRevisionItemDue(item, now)).length;

          const combinedCount = attemptsList.length + scoredLocal.length;
          const scores = [
            ...attemptsList.map((a) => a.percentage ?? 0),
            ...scoredLocal.map((a) => a.percentage ?? 0),
          ];
          const avgAcc =
            scores.length > 0
              ? Math.round(scores.reduce((acc, v) => acc + v, 0) / scores.length)
              : masteryList.length > 0
                ? Math.round(
                    masteryList.reduce((acc, m) => acc + m.mastery_score, 0) / masteryList.length
                  )
                : 0;

          return {
            localTopics,
            localDays,
            localSummary: {
              totalAttempts: combinedCount,
              averageAccuracy: avgAcc,
              studyStreak: demoProfile.studyStreak ?? 0,
              cardsMastered: demoProfile.cardsMastered ?? 0,
              weakTopicsCount: localTopics.filter((t) => t.accuracy_pct < WEAK_THRESHOLD_PCT).length,
              syllabusCoveragePct,
              masteredTopicsCount,
              totalTopicsCount: Math.max(totalSyllabusTopics, masteryList.length),
              dueRevisionCount,
              modeBreakdown: (["diagnostic", "practice", "exam"] as const).map((mode) => ({
                mode,
                count: modeCounts[mode].count,
                avgPct:
                  modeCounts[mode].count > 0
                    ? Math.round(modeCounts[mode].totalPct / modeCounts[mode].count)
                    : 0,
              })),
            } satisfies AnalyticsSummary,
          };
        };

        if (!isDemo && navigator.onLine) {
          const [sumRes, topRes] = await Promise.all([
            fetch("/api/v1/analytics/summary", { cache: "no-store" }),
            fetch("/api/v1/analytics/topics", { cache: "no-store" }),
          ]);

          if (sumRes.ok && topRes.ok) {
            const sumData = await sumRes.json();
            const topData = await topRes.json();
            const remoteTopics = Array.isArray(topData.topics) ? topData.topics : [];
            const remoteDays = Array.isArray(topData.dailyActivity) ? topData.dailyActivity : [];
            if (active) {
              const fallback = buildLocalSnapshot();
              setTopics(remoteTopics.length > 0 ? remoteTopics : fallback.localTopics);
              setDailyActivity(remoteDays.length > 0 ? remoteDays : fallback.localDays);
              if (sumData.summary) {
                setSummary({
                  ...fallback.localSummary,
                  ...sumData.summary,
                  weakTopicsCount:
                    remoteTopics.length > 0
                      ? remoteTopics.filter((t: TopicPerformanceRow) => t.accuracy_pct < WEAK_THRESHOLD_PCT).length
                      : fallback.localSummary.weakTopicsCount,
                });
              } else {
                setSummary(fallback.localSummary);
              }
            }
          } else {
            const fallback = buildLocalSnapshot();
            if (active) {
              setTopics(fallback.localTopics);
              setDailyActivity(fallback.localDays);
              setSummary(fallback.localSummary);
            }
          }
        } else {
          const fallback = buildLocalSnapshot();
          if (active) {
            setTopics(fallback.localTopics);
            setDailyActivity(fallback.localDays);
            setSummary(fallback.localSummary);
          }
        }
      } catch (err) {
        console.error("Failed to load analytics:", err);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const weakTopics = topics.filter((t) => t.accuracy_pct < WEAK_THRESHOLD_PCT);
  const isExamPrep = studentCategory === "secondary" || studentCategory === "external_exam";

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto space-y-6 md:space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">
            {isExamPrep ? "Exam Readiness & Mastery Analytics" : "Performance & Mastery Analytics"}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Syllabus coverage, topic verification mastery, weak-topic priorities (&lt; 70%), and
            spaced revision status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isOnline && (
            <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1.5">
              <WifiOff size={13} /> Offline Snapshot
            </span>
          )}
          <Link
            href="/study-plan"
            className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1.5 hover:opacity-95 whitespace-nowrap shrink-0"
          >
            Build Plan from Weak Topics <ArrowRight size={13} />
          </Link>
        </div>
      </div>

      {/* Pending Offline Attempts Notice */}
      {pendingOffline.length > 0 && (
        <div className="glass p-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-amber-300">
            <Clock size={15} />
            <span>
              {pendingOffline.length} quiz attempt(s) on this device are pending sync and will update
              server analytics once connected.
            </span>
          </div>
          <Link href="/quizzes" className="font-bold underline text-amber-200 shrink-0">
            View Queue
          </Link>
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass p-5 rounded-3xl border border-border/60 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-muted-foreground uppercase">
            <span>{isExamPrep ? "Readiness Score" : "Average Accuracy"}</span>
            <Target size={16} className="text-primary" />
          </div>
          <p className="text-3xl font-black tabular-nums">{summary.averageAccuracy}%</p>
        </div>

        <div className="glass p-5 rounded-3xl border border-border/60 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-muted-foreground uppercase">
            <span>Syllabus Coverage</span>
            <BookOpenCheck size={16} className="text-emerald-400" />
          </div>
          <p className="text-3xl font-black tabular-nums">{summary.syllabusCoveragePct}%</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {summary.masteredTopicsCount} mastered
            {summary.totalTopicsCount > 0 ? ` · ${summary.totalTopicsCount} tracked` : ""}
          </p>
        </div>

        <div className="glass p-5 rounded-3xl border border-border/60 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-muted-foreground uppercase">
            <span>Study Streak</span>
            <Flame size={16} className="text-orange-400" />
          </div>
          <p className="text-3xl font-black tabular-nums">{summary.studyStreak} Days</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {summary.totalAttempts} quizzes completed
          </p>
        </div>

        <div className="glass p-5 rounded-3xl border border-border/60 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-muted-foreground uppercase">
            <span>Weak Topics (&lt;70%)</span>
            <AlertTriangle size={16} className="text-rose-400" />
          </div>
          <p className="text-3xl font-black tabular-nums">{weakTopics.length}</p>
          <Link
            href="/revision"
            className="text-xs text-primary font-semibold hover:underline inline-flex items-center gap-1 tabular-nums"
          >
            <RotateCcw size={12} /> {summary.dueRevisionCount} revision due
          </Link>
        </div>
      </div>

      {/* Assessment Mode Breakdown */}
      <section className="glass p-5 rounded-3xl border border-border/60">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
            Assessment Mode Breakdown
          </h2>
          <Award size={16} className="text-primary" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {summary.modeBreakdown.map((item) => (
            <div
              key={item.mode}
              className="rounded-2xl border border-border/50 bg-background/50 p-4 flex items-center justify-between"
            >
              <div>
                <p className="text-xs font-bold uppercase text-muted-foreground">
                  {item.mode}
                </p>
                <p className="text-sm font-semibold text-foreground tabular-nums mt-0.5">
                  {item.count} attempt{item.count === 1 ? "" : "s"}
                </p>
              </div>
              <p className="text-2xl font-black tabular-nums text-primary">
                {item.count > 0 ? `${item.avgPct}%` : "—"}
              </p>
            </div>
          ))}
        </div>
      </section>

      {loading ? (
        <div className="glass p-10 rounded-3xl text-center text-xs text-muted-foreground">
          <Loader2 size={18} className="inline animate-spin mr-2" /> Loading analytics charts…
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Chart 1: Topic Mastery Bar Chart */}
          <div className="glass p-6 rounded-3xl border border-border/60 space-y-4">
            <div className="flex items-center gap-2">
              <BarChart3 size={18} className="text-primary" />
              <h2 className="font-extrabold text-base">Topic Accuracy &amp; Mastery (%)</h2>
            </div>

            {topics.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-muted-foreground text-center px-4">
                Complete a curriculum topic verification quiz or practice test to populate topic
                accuracy charts.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topics.slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis
                      dataKey="topic_title"
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                      interval={0}
                      angle={-15}
                      textAnchor="end"
                      height={50}
                    />
                    <YAxis domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "rgba(99,102,241,0.3)",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar
                      dataKey="accuracy_pct"
                      name="Accuracy %"
                      fill="#6366f1"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Chart 2: Daily Activity Area Chart */}
          <div className="glass p-6 rounded-3xl border border-border/60 space-y-4">
            <div className="flex items-center gap-2">
              <Flame size={18} className="text-orange-400" />
              <h2 className="font-extrabold text-base">Daily Activity &amp; Score Trend</h2>
            </div>

            {dailyActivity.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-muted-foreground text-center px-4">
                Daily activity trends appear once quiz attempts are recorded.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailyActivity}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="activity_day" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "rgba(34,211,238,0.3)",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="avg_percentage"
                      name="Avg Score %"
                      stroke="#22d3ee"
                      fill="rgba(34,211,238,0.2)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Weak Topics Focus List */}
      <section className="glass p-6 rounded-3xl border border-border/60 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold">Weak Topics to Revisit (&lt; 70%)</h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {weakTopics.length} flagged
          </span>
        </div>
        {weakTopics.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No weak topics flagged below 70% yet. Verify curriculum topics or take a diagnostic quiz
            to track mastery!
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {weakTopics.map((t) => (
              <div
                key={`${t.subject_id}-${t.topic_id}`}
                className="p-4 rounded-2xl bg-rose-500/5 border border-rose-500/20 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase text-rose-400 truncate">
                    {t.subject_title}
                  </p>
                  <h3 className="font-bold text-sm truncate">{t.topic_title}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                    {t.correct_count}/{t.attempts_count} correct ({t.accuracy_pct}%)
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Link
                    href="/curriculum"
                    className="px-3 py-1.5 rounded-xl bg-primary/15 text-primary text-xs font-bold hover:bg-primary/25 whitespace-nowrap"
                  >
                    Lesson
                  </Link>
                  <Link
                    href="/study"
                    className="px-3 py-1.5 rounded-xl bg-foreground/5 border border-border text-xs font-bold hover:bg-foreground/10 whitespace-nowrap"
                  >
                    Tutor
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
