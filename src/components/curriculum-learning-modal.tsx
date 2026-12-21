"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Lightbulb,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { useNotifications } from "@/components/notification-provider";
import { batchApplyMasterySignals } from "@/lib/adaptive/mastery-engine";
import { createMissedQuestionRevisionItem } from "@/lib/adaptive/revision-engine";
import {
  readDemoSurveyStorage,
  readLocalRevisionQueue,
  readLocalTopicMastery,
  writeLocalRevisionQueue,
  writeLocalTopicMastery,
} from "@/utils/demo-storage";
import type {
  SyllabusDocumentRecord,
  SyllabusTopicRecord,
  TopicLessonPayload,
  TopicVerificationQuestion,
  TopicVerificationResult,
} from "@/types/database";

interface CurriculumLearningModalProps {
  syllabus: SyllabusDocumentRecord;
  topic: SyllabusTopicRecord;
  initialMode: "lesson" | "quiz";
  onClose: () => void;
  onUpdateTopic: (topicId: string, patch: Partial<SyllabusTopicRecord>) => void;
}

const PASS_MARK_PCT = 70;

export function CurriculumLearningModal({
  syllabus,
  topic,
  initialMode,
  onClose,
  onUpdateTopic,
}: CurriculumLearningModalProps) {
  const { notify } = useNotifications();
  const [mode, setMode] = useState<"lesson" | "quiz">(initialMode);
  const [lesson, setLesson] = useState<TopicLessonPayload | null>(topic.lesson ?? null);
  const [lessonLoading, setLessonLoading] = useState(false);
  const [lessonError, setLessonError] = useState<string | null>(null);
  const [highlightedSubtopic, setHighlightedSubtopic] = useState<string | null>(null);

  const [questions, setQuestions] = useState<TopicVerificationQuestion[]>([]);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [lastResult, setLastResult] = useState<{
    scorePct: number;
    correctCount: number;
    total: number;
    passed: boolean;
    missedSubtopics: string[];
  } | null>(null);

  const analogyRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Close on Escape and lock body scroll while modal is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const fetchLesson = async (forceRegenerate = false) => {
    if (!forceRegenerate && lesson) return;
    setLessonLoading(true);
    setLessonError(null);
    try {
      const survey = readDemoSurveyStorage().surveyProfile;
      const res = await fetch("/api/v1/syllabi/lesson", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course_title: syllabus.course_title,
          topic_title: topic.title,
          subtopics: topic.subtopics,
          learning_pace: survey?.learningPace ?? "steady",
          explanation_style: survey?.explanationStyle ?? "",
          academic_level: syllabus.academic_level ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.lesson) {
        throw new Error(data?.error?.message || "Could not load topic lesson.");
      }
      const nextLesson = data.lesson as TopicLessonPayload;
      setLesson(nextLesson);
      onUpdateTopic(topic.id, { lesson: nextLesson });
    } catch (err) {
      setLessonError(err instanceof Error ? err.message : "Could not load topic lesson.");
    } finally {
      setLessonLoading(false);
    }
  };

  const fetchQuiz = async () => {
    setQuizLoading(true);
    setQuizError(null);
    setSubmitted(false);
    setLastResult(null);
    setAnswers({});
    try {
      const res = await fetch("/api/v1/syllabi/verify-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course_title: syllabus.course_title,
          topic_title: topic.title,
          subtopics: topic.subtopics,
          lesson_summary: lesson?.summary ?? "",
          academic_level: syllabus.academic_level ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error(data?.error?.message || "Could not generate verification quiz.");
      }
      setQuestions(data.questions as TopicVerificationQuestion[]);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : "Could not generate verification quiz.");
    } finally {
      setQuizLoading(false);
    }
  };

  // Initial load based on initialMode
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (initialMode === "lesson" && !topic.lesson) {
        void fetchLesson(false);
      } else if (initialMode === "quiz") {
        void fetchQuiz();
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode, topic.id]);

  const handleOpenQuiz = () => {
    setMode("quiz");
    if (questions.length === 0 && !quizLoading) {
      void fetchQuiz();
    }
  };

  const handleOpenLesson = (targetSubtopic?: string) => {
    setMode("lesson");
    if (!lesson && !lessonLoading) {
      void fetchLesson(false);
    }
    if (targetSubtopic) {
      setHighlightedSubtopic(targetSubtopic);
      setTimeout(() => {
        const el = analogyRefs.current[targetSubtopic];
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 120);
      setTimeout(() => setHighlightedSubtopic(null), 2400);
    }
  };

  const handleSubmitQuiz = () => {
    if (questions.length === 0) return;
    const total = questions.length;
    let correctCount = 0;
    const missedSubtopics: string[] = [];

    const nowIso = new Date().toISOString();
    const topicKey = `${syllabus.course_title.toLowerCase().trim()}::${topic.title.toLowerCase().trim()}`;

    const signals = questions.map((q) => {
      const chosen = answers[q.id];
      const isCorrect = chosen === q.correctIndex;
      if (isCorrect) {
        correctCount += 1;
      } else if (!missedSubtopics.includes(q.subtopic)) {
        missedSubtopics.push(q.subtopic);
      }
      return {
        topic_key: topicKey,
        topic_title: topic.title,
        course_title: syllabus.course_title,
        syllabus_topic_id: topic.id,
        correct: isCorrect,
        confidence: isCorrect ? 4 : 2,
        misconception_note: isCorrect ? undefined : `Review subtopic: ${q.subtopic}`,
      };
    });

    const scorePct = Math.round((correctCount / total) * 100);
    const passed = scorePct >= PASS_MARK_PCT;

    const prevVerification = topic.verification;
    const verification: TopicVerificationResult = {
      passed: Boolean(prevVerification?.passed || passed),
      score: correctCount,
      total,
      percentage: scorePct,
      bestPercentage: Math.max(prevVerification?.bestPercentage ?? 0, scorePct),
      attemptsCount: (prevVerification?.attemptsCount ?? 0) + 1,
      missedSubtopics,
      lastAttemptAt: nowIso,
    };

    // Update topic mastery store
    const currentMastery = readLocalTopicMastery();
    const updatedMastery = batchApplyMasterySignals(currentMastery, signals, nowIso);
    writeLocalTopicMastery(updatedMastery);

    // Enqueue missed questions (or a topic spaced review item on pass) into SM-2 revision queue
    const currentQueue = readLocalRevisionQueue();
    const newItems = [];
    for (const q of questions) {
      if (answers[q.id] !== q.correctIndex) {
        newItems.push(
          createMissedQuestionRevisionItem({
            topic_key: topicKey,
            title: `${topic.title} · ${q.subtopic}`,
            front_text: q.prompt,
            back_text: `${q.options[q.correctIndex] ?? ""}\n\n${q.explanation}`,
          })
        );
      }
    }
    if (passed && newItems.length === 0) {
      const reviewDate = new Date(Date.now() + 3 * 86_400_000);
      newItems.push({
        ...createMissedQuestionRevisionItem({
          topic_key: topicKey,
          title: `${topic.title} — Verification Review`,
          front_text: `Explain the core rule and one everyday analogy for "${topic.title}".`,
          back_text:
            lesson?.summary ??
            `Revisit your analogies and worked example for ${topic.title} in ${syllabus.course_title}.`,
          now: reviewDate,
        }),
        missed_count: 0,
        interval_days: 3,
      });
    }
    if (newItems.length > 0) {
      writeLocalRevisionQueue([...newItems, ...currentQueue]);
    }

    onUpdateTopic(topic.id, {
      verification,
      is_completed: passed ? true : topic.is_completed,
    });

    setLastResult({
      scorePct,
      correctCount,
      total,
      passed,
      missedSubtopics,
    });
    setSubmitted(true);

    if (passed) {
      notify({
        title: `Topic verified (${scorePct}%)`,
        body: `"${topic.title}" is now marked complete and scheduled for spaced review.`,
        category: "achievement",
        actionHref: "/revision",
        actionLabel: "Open Revision",
      });
    } else {
      notify({
        title: `Almost there (${scorePct}%)`,
        body: `Score ${PASS_MARK_PCT}%+ to mark "${topic.title}" complete. Revisit the highlighted subtopic analogies and retry.`,
        category: "direction",
        persist: false,
      });
    }
  };

  const allAnswered = questions.length > 0 && questions.every((q) => typeof answers[q.id] === "number");
  const allTopicsDone =
    (syllabus.topics?.length ?? 0) > 0 &&
    (syllabus.topics ?? []).every((t) => (t.id === topic.id ? lastResult?.passed || t.is_completed : t.is_completed));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Learn ${topic.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl border border-border bg-card shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <header className="px-5 py-4 border-b border-border/60 flex items-start justify-between gap-4 shrink-0 bg-card/95">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-primary truncate">
              {syllabus.course_code ? `${syllabus.course_code} · ` : ""}
              {syllabus.course_title}
            </p>
            <h2 className="text-lg sm:text-xl font-extrabold leading-tight truncate">
              {topic.title}
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {lesson?.paceLabel ?? "Tailored to your survey pace"}
              {lesson ? ` · ~${lesson.estimatedMinutes} min` : ""}
              {topic.verification
                ? ` · Best quiz ${topic.verification.bestPercentage}%${topic.verification.passed ? " (Verified)" : ""}`
                : " · Verification required (70%+)"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close topic workspace"
            className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-border/60 text-muted-foreground hover:text-foreground hover:bg-foreground/5 cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </header>

        {/* Mode switcher bar */}
        <div className="px-5 py-2.5 border-b border-border/40 bg-background/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex rounded-xl border border-border/60 bg-card p-1">
            <button
              type="button"
              onClick={() => handleOpenLesson()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                mode === "lesson"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <BookOpen size={14} /> Lesson &amp; Analogies
            </button>
            <button
              type="button"
              onClick={handleOpenQuiz}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                mode === "quiz"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <ClipboardCheck size={14} /> Verification Quiz (5 Qs)
            </button>
          </div>

          {mode === "lesson" && lesson && !lessonLoading && (
            <button
              type="button"
              onClick={() => void fetchLesson(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border/60 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-foreground/5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw size={13} /> Regenerate Lesson
            </button>
          )}
        </div>

        {/* Scrollable Workspace Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {mode === "lesson" ? (
            lessonLoading ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-muted-foreground">
                <Loader2 size={28} className="animate-spin text-primary" />
                <p className="text-sm font-semibold">
                  Building your lesson &amp; everyday analogies for each subtopic...
                </p>
              </div>
            ) : lessonError ? (
              <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-5 space-y-3">
                <p className="text-sm font-bold text-destructive flex items-center gap-2">
                  <AlertTriangle size={16} /> {lessonError}
                </p>
                <button
                  type="button"
                  onClick={() => void fetchLesson(true)}
                  className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            ) : lesson ? (
              <div className="space-y-6">
                {/* Summary & Core Explanation */}
                <section className="rounded-2xl border border-border/60 bg-background/60 p-5 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                    <Sparkles size={14} /> Overview &amp; Core Explanation
                  </h3>
                  <p className="text-sm font-medium text-foreground leading-relaxed">
                    {lesson.summary}
                  </p>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {lesson.coreExplanation}
                  </p>
                </section>

                {/* Subtopic-by-Subtopic Analogies */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Subtopic Analogies ({lesson.subtopicAnalogies.length})
                    </h3>
                    <span className="text-xs text-muted-foreground">
                      Picture the analogy first, then anchor the rule
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4">
                    {lesson.subtopicAnalogies.map((item, idx) => {
                      const isHighlighted = highlightedSubtopic === item.subtopic;
                      return (
                        <div
                          key={`${item.subtopic}-${idx}`}
                          ref={(el) => {
                            analogyRefs.current[item.subtopic] = el;
                          }}
                          className={`rounded-2xl border p-5 space-y-3 transition-colors ${
                            isHighlighted
                              ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                              : "border-border/60 bg-background/50"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <h4 className="text-base font-extrabold text-foreground">
                              <span className="text-primary tabular-nums mr-2">{idx + 1}.</span>
                              {item.subtopic}
                            </h4>
                          </div>
                          <p className="text-sm text-muted-foreground leading-relaxed">
                            {item.explanation}
                          </p>
                          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-1">
                            <p className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                              <Lightbulb size={14} /> Relatable Analogy
                            </p>
                            <p className="text-sm text-foreground leading-relaxed">
                              {item.analogy}
                            </p>
                          </div>
                          <p className="text-xs font-semibold text-foreground/90">
                            <span className="text-primary font-bold">Key takeaway:</span>{" "}
                            {item.keyTakeaway}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Worked Example */}
                <section className="rounded-2xl border border-border/60 bg-background/60 p-5 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
                    Worked Exam Example
                  </h3>
                  <p className="text-sm font-bold text-foreground">{lesson.workedExample.prompt}</p>
                  <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
                    {lesson.workedExample.steps.map((step, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {step}
                      </li>
                    ))}
                  </ol>
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-foreground">
                    <span className="font-bold text-emerald-400">Solution: </span>
                    {lesson.workedExample.solution}
                  </div>
                </section>

                {/* Key Takeaways */}
                <section className="rounded-2xl border border-border/60 bg-background/40 p-5 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Before You Test Yourself
                  </h3>
                  <ul className="space-y-2">
                    {lesson.keyTakeaways.map((point, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-foreground">
                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            ) : (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-muted-foreground">
                  No lesson generated yet for this topic.
                </p>
                <button
                  type="button"
                  onClick={() => void fetchLesson(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground cursor-pointer"
                >
                  <Sparkles size={15} /> Generate Lesson &amp; Analogies
                </button>
              </div>
            )
          ) : quizLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <Loader2 size={28} className="animate-spin text-primary" />
              <p className="text-sm font-semibold">
                Preparing your 5-question verification quiz...
              </p>
            </div>
          ) : quizError ? (
            <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-5 space-y-3">
              <p className="text-sm font-bold text-destructive flex items-center gap-2">
                <AlertTriangle size={16} /> {quizError}
              </p>
              <button
                type="button"
                onClick={() => void fetchQuiz()}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground cursor-pointer"
              >
                Retry Quiz Generation
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Result Summary Banner */}
              {submitted && lastResult && (
                <div
                  className={`rounded-2xl border p-5 space-y-3 ${
                    lastResult.passed
                      ? "border-emerald-500/40 bg-emerald-500/10"
                      : "border-amber-500/40 bg-amber-500/10"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      {lastResult.passed ? (
                        <CheckCircle2 size={22} className="text-emerald-400 shrink-0" />
                      ) : (
                        <AlertTriangle size={22} className="text-amber-400 shrink-0" />
                      )}
                      <div>
                        <p className="text-base font-extrabold tabular-nums">
                          {lastResult.passed
                            ? `Topic Verified · ${lastResult.scorePct}%`
                            : `Not Verified Yet · ${lastResult.scorePct}%`}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {lastResult.correctCount} of {lastResult.total} correct · Pass mark{" "}
                          {PASS_MARK_PCT}%
                        </p>
                      </div>
                    </div>
                    {!lastResult.passed ? (
                      <button
                        type="button"
                        onClick={() => void fetchQuiz()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw size={13} /> Retake Quiz
                      </button>
                    ) : allTopicsDone ? (
                      <span className="text-xs font-bold text-emerald-400">
                        Course complete — Exam Prep unlocked!
                      </span>
                    ) : null}
                  </div>

                  {!lastResult.passed && lastResult.missedSubtopics.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/30">
                      <span className="text-xs font-semibold text-muted-foreground">
                        Jump back to review:
                      </span>
                      {lastResult.missedSubtopics.map((sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => handleOpenLesson(sub)}
                          className="rounded-lg border border-primary/40 bg-background/80 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 cursor-pointer"
                        >
                          {sub} Analogy
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!submitted && (
                <p className="text-xs text-muted-foreground">
                  Score at least <strong className="text-foreground">{PASS_MARK_PCT}%</strong> (4 of
                  5 correct) to mark <strong className="text-foreground">{topic.title}</strong> as
                  completed.
                </p>
              )}

              {/* Questions */}
              <div className="space-y-4">
                {questions.map((q, qIdx) => {
                  const chosen = answers[q.id];
                  const isCorrect = submitted && chosen === q.correctIndex;
                  const isWrong = submitted && chosen !== q.correctIndex;
                  return (
                    <div
                      key={q.id}
                      className={`rounded-2xl border p-5 space-y-3 ${
                        isCorrect
                          ? "border-emerald-500/40 bg-emerald-500/5"
                          : isWrong
                            ? "border-destructive/40 bg-destructive/5"
                            : "border-border/60 bg-background/50"
                      }`}
                    >
                      <div className="space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground tabular-nums">
                          Question {qIdx + 1} of {questions.length} · {q.subtopic}
                        </p>
                        <p className="text-sm font-bold text-foreground leading-relaxed">
                          {q.prompt}
                        </p>
                      </div>

                      <div className="space-y-2">
                        {q.options.map((opt, optIdx) => {
                          const selected = chosen === optIdx;
                          const showAsCorrect = submitted && optIdx === q.correctIndex;
                          const showAsWrong = submitted && selected && optIdx !== q.correctIndex;
                          return (
                            <button
                              key={optIdx}
                              type="button"
                              disabled={submitted}
                              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                              className={`w-full min-h-[44px] text-left rounded-xl border px-3.5 py-2.5 text-sm flex items-start gap-2.5 transition-colors ${
                                showAsCorrect
                                  ? "border-emerald-500 bg-emerald-500/15 text-foreground font-semibold"
                                  : showAsWrong
                                    ? "border-destructive bg-destructive/15 text-foreground"
                                    : selected
                                      ? "border-primary bg-primary/15 text-foreground font-semibold"
                                      : "border-border/50 bg-card hover:border-primary/50 text-foreground"
                              } ${submitted ? "cursor-default" : "cursor-pointer"}`}
                            >
                              <span className="font-bold text-xs mt-0.5 tabular-nums shrink-0 text-muted-foreground">
                                {String.fromCharCode(65 + optIdx)}.
                              </span>
                              <span className="flex-1 leading-snug">{opt}</span>
                              {showAsCorrect && (
                                <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                              )}
                              {showAsWrong && (
                                <XCircle size={16} className="text-destructive shrink-0 mt-0.5" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {submitted && (
                        <div className="pt-2 border-t border-border/40 text-xs text-muted-foreground leading-relaxed flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong className="text-foreground">Explanation:</strong>{" "}
                            {q.explanation}
                          </span>
                          {isWrong && (
                            <button
                              type="button"
                              onClick={() => handleOpenLesson(q.subtopic)}
                              className="text-primary font-bold hover:underline shrink-0 cursor-pointer"
                            >
                              Review Analogy →
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer CTA */}
        <footer className="px-5 py-4 border-t border-border/60 bg-card/95 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border/60 px-4 py-2.5 text-xs font-bold hover:bg-foreground/5 cursor-pointer whitespace-nowrap shrink-0"
          >
            Back to Curriculum
          </button>

          {mode === "lesson" ? (
            <button
              type="button"
              onClick={handleOpenQuiz}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap shrink-0"
            >
              Check Topic Complete · Take Quiz <ArrowRight size={14} />
            </button>
          ) : !submitted ? (
            <button
              type="button"
              disabled={!allAnswered || quizLoading}
              onClick={handleSubmitQuiz}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              Submit Verification Quiz
            </button>
          ) : lastResult?.passed ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer whitespace-nowrap shrink-0"
            >
              <CheckCircle2 size={14} /> Done · Next Topic
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleOpenLesson(lastResult?.missedSubtopics[0])}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen size={14} /> Review Lesson &amp; Analogies
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
