"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import {
  AlertTriangle,
  Award,
  BookOpenCheck,
  BrainCircuit,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Flame,
  GraduationCap,
  HelpCircle,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { calculateStreakUpdate } from "@/utils/streak";
import { setPassamCookie, buildCookieProfile, readCookieProfile } from "@/utils/cookies";
import {
  mergeDemoArraysStorage,
  mergeDemoProfileStorage,
  readDemoArraysStorage,
  readDemoProfileStorage,
  readLocalRevisionQueue,
  readLocalSyllabi,
  readLocalTopicMastery,
  writeLocalRevisionQueue,
  writeLocalTopicMastery,
  type DemoArraysStorage,
} from "@/utils/demo-storage";
import { batchApplyMasterySignals } from "@/lib/adaptive/mastery-engine";
import { createMissedQuestionRevisionItem } from "@/lib/adaptive/revision-engine";
import { getBlueprintsForCategory } from "@/lib/assessments/blueprints";
import type {
  AssessmentExperienceMode,
  QuestionDifficulty,
  StudentCategory,
  SyllabusDocumentRecord,
} from "@/types/database";

type AssessmentAttempt = NonNullable<DemoArraysStorage["quizAttempts"]>[number] & {
  created_at?: string;
};
type AssessmentSession = NonNullable<DemoArraysStorage["recentSessions"]>[number];

type AssessmentUser = {
  name: string;
  email: string | null;
  university: string;
  studentCategory: StudentCategory;
  targetGpa: string;
  currentGpa: string;
  gpaScale?: string;
  targetExam?: string;
  studyStreak: number;
  lastStudyDate: string;
  cardsMastered: number;
  quizAttempts: AssessmentAttempt[];
  recentSessions: AssessmentSession[];
  isDemo: boolean;
};

interface InteractiveQuestion {
  id: string;
  topic_title: string;
  type: "objective" | "theory";
  difficulty: QuestionDifficulty;
  prompt: string;
  options: string[];
  hint?: string;
  correct_option: number | null;
  sample_answer: string | null;
  rubric_points?: string[];
  explanation: string;
}

function normalizeAttempt(value: unknown): AssessmentAttempt {
  const raw =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const score = typeof raw.score === "number" ? raw.score : 0;
  const total = typeof raw.total === "number" ? raw.total : 0;
  const percentage =
    typeof raw.percentage === "number"
      ? raw.percentage
      : total > 0
        ? Math.round((score / total) * 100)
        : 0;
  const dateSource =
    typeof raw.time === "string"
      ? raw.time
      : typeof raw.created_at === "string"
        ? raw.created_at
        : undefined;
  const formattedDate =
    (typeof raw.date === "string" && raw.date) ||
    (dateSource
      ? new Date(dateSource).toLocaleDateString("en-NG", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "Just now");
  const inferredType =
    (typeof raw.type === "string" && raw.type) ||
    (typeof raw.title === "string" && raw.title.startsWith("Deck Review:")
      ? "Flashcards"
      : "Practice");

  return {
    ...raw,
    id: typeof raw.id === "string" ? raw.id : undefined,
    course: typeof raw.course === "string" ? raw.course : undefined,
    title: typeof raw.title === "string" ? raw.title : "Assessment",
    type: inferredType,
    score,
    total,
    percentage,
    grade: typeof raw.grade === "string" ? raw.grade : "",
    date: formattedDate,
    time: typeof raw.time === "string" ? raw.time : undefined,
    created_at: typeof raw.created_at === "string" ? raw.created_at : undefined,
  };
}

export default function Assessments() {
  const [user, setUser] = useState<AssessmentUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [syllabi, setSyllabi] = useState<SyllabusDocumentRecord[]>([]);
  const [selectedSyllabusId, setSelectedSyllabusId] = useState<string>("custom");
  const [selectedTopicFilter, setSelectedTopicFilter] = useState<string>("all");

  const [activeSubTab, setActiveSubTab] = useState<"builder" | "history">("builder");

  // Form parameters
  const [topic, setTopic] = useState("");
  const [format, setFormat] = useState<
    "Diagnostic" | "Practice" | "Exam" | "Flashcards"
  >("Practice");
  const [itemCount, setItemCount] = useState<number>(8);
  const [difficulty, setDifficulty] = useState<"adaptive" | QuestionDifficulty>("adaptive");
  const [objectivePct, setObjectivePct] = useState<number>(70);
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);

  // Flashcards state
  const [activeFlashcardDeck, setActiveFlashcardDeck] = useState<{
    topic: string;
    cards: { front: string; back: string }[];
  } | null>(null);
  const [activeCardIndex, setActiveCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [masteredCardsMap, setMasteredCardsMap] = useState<Record<number, boolean>>({});

  // Interactive Assessment state (Diagnostic / Practice / Exam)
  const [activeAssessment, setActiveAssessment] = useState<{
    title: string;
    mode: AssessmentExperienceMode;
    examToken?: string;
    sourceLabel: string;
    questions: InteractiveQuestion[];
  } | null>(null);
  const [examSelections, setExamSelections] = useState<number[]>([]);
  const [theoryAnswers, setTheoryAnswers] = useState<string[]>([]);
  const [confidenceRatings, setConfidenceRatings] = useState<number[]>([]);
  const [hintsShown, setHintsShown] = useState<Record<number, boolean>>({});
  const [flaggedReview, setFlaggedReview] = useState<Record<number, boolean>>({});
  const [instantChecked, setInstantChecked] = useState<Record<number, boolean>>({});
  const [selfGradingScore, setSelfGradingScore] = useState<boolean[]>([]);
  const [examSubmitted, setExamSubmitted] = useState(false);
  const [examScore, setExamScore] = useState(0);
  const [lastAttemptId, setLastAttemptId] = useState<string | null>(null);
  const [submittingExam, setSubmittingExam] = useState(false);

  // Timer for Exam mode
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const timerStartedRef = useRef(false);
  const submitAssessmentRef = useRef<(() => Promise<void>) | null>(null);

  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const localSyl = readLocalSyllabi();
        if (active) setSyllabi(localSyl);

        // Apply URL query overrides safely after mount
        if (typeof window !== "undefined") {
          const sp = new URLSearchParams(window.location.search);
          const qMode = sp.get("mode");
          const qSylId = sp.get("syllabusId");
          const qTopic = sp.get("topic");
          if (qMode === "diagnostic") setFormat("Diagnostic");
          else if (qMode === "exam") setFormat("Exam");
          else if (qMode === "practice") setFormat("Practice");
          else if (qMode === "flashcards") setFormat("Flashcards");

          if (qSylId) {
            setSelectedSyllabusId(qSylId);
            const matched = localSyl.find((s) => s.id === qSylId);
            if (matched) setTopic(matched.course_title);
          }
          if (qTopic) {
            setTopic(qTopic);
          }
        }

        const supabase = createClient();
        const {
          data: { user: authUser },
        } = await supabase.auth.getUser();

        if (authUser) {
          const [attemptsRes, sessionsRes, sylRes] = await Promise.all([
            supabase
              .from("quiz_attempts")
              .select("*")
              .order("time", { ascending: false }),
            supabase
              .from("recent_sessions")
              .select("*")
              .order("created_at", { ascending: false }),
            fetch("/api/v1/syllabi", { cache: "no-store" }).catch(() => null),
          ]);

          if (sylRes && sylRes.ok) {
            const sData = await sylRes.json();
            if (active && Array.isArray(sData.syllabi) && sData.syllabi.length > 0) {
              setSyllabi(sData.syllabi);
            }
          }

          const category = (authUser.user_metadata?.student_category ??
            "university") as StudentCategory;
          const defaultBp = getBlueprintsForCategory(category)[0];

          if (active) {
            setObjectivePct(defaultBp.objective_pct);
            setDurationMinutes(defaultBp.duration_minutes);
            setUser({
              name:
                authUser.user_metadata?.name ||
                authUser.email?.split("@")[0] ||
                "Student",
              email: authUser.email ?? null,
              university: authUser.user_metadata?.university || "",
              studentCategory: category,
              targetGpa: authUser.user_metadata?.target_gpa || "0.00",
              currentGpa: authUser.user_metadata?.current_gpa || "0.00",
              targetExam: authUser.user_metadata?.target_exam || "",
              studyStreak: authUser.user_metadata?.study_streak ?? 0,
              lastStudyDate: authUser.user_metadata?.last_study_date || "",
              cardsMastered: authUser.user_metadata?.cards_mastered ?? 0,
              quizAttempts: (attemptsRes.data || []).map(normalizeAttempt),
              recentSessions: sessionsRes.data || [],
              isDemo: false,
            });
          }
        } else {
          const cp = readCookieProfile();
          const lsProfile = readDemoProfileStorage();
          const lsArrays = readDemoArraysStorage();
          const category: StudentCategory =
            lsProfile.studentCategory ??
            (cp.track === "exam_prep" ? "secondary" : "university");
          const defaultBp = getBlueprintsForCategory(category)[0];

          if (active) {
            setObjectivePct(defaultBp.objective_pct);
            setDurationMinutes(defaultBp.duration_minutes);
            setUser({
              name: lsProfile.name || cp.name,
              email: "student@passam.app",
              university: lsProfile.university ?? cp.university,
              studentCategory: category,
              targetGpa: lsProfile.targetGpa ?? cp.targetGpa,
              currentGpa: lsProfile.currentGpa ?? cp.currentGpa,
              gpaScale: lsProfile.gpaScale ?? cp.gpaScale,
              targetExam: lsProfile.targetExam ?? cp.targetExam,
              studyStreak: lsProfile.studyStreak ?? 0,
              lastStudyDate: lsProfile.lastStudyDate ?? "",
              cardsMastered: lsProfile.cardsMastered ?? 0,
              quizAttempts: (lsArrays.quizAttempts || []).map(normalizeAttempt),
              recentSessions: lsArrays.recentSessions || [],
              isDemo: true,
            });
          }
        }
      } catch (err) {
        console.error("Error fetching profile on assessments page:", err);
      } finally {
        if (active) setLoadingUser(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const selectedSyllabus =
    syllabi.find((s) => s.id === selectedSyllabusId) ?? null;

  const saveAssessmentMetrics = async (
    newQuizAttempt?: AssessmentAttempt,
    cardsCount?: number
  ) => {
    if (!user) return;
    const { streak: newStreak, lastStudyDate: newDate } = calculateStreakUpdate(
      user.studyStreak,
      user.lastStudyDate
    );
    const newCardsMastered = user.cardsMastered + (cardsCount || 0);
    const attemptWithId = newQuizAttempt
      ? {
          ...newQuizAttempt,
          id: newQuizAttempt.id || crypto.randomUUID(),
        }
      : undefined;

    const updatedAttempts = attemptWithId
      ? [attemptWithId, ...(user.quizAttempts || [])]
      : user.quizAttempts || [];

    const updatedSessions = attemptWithId
      ? [
          {
            id: "session-" + crypto.randomUUID(),
            course: attemptWithId.title.split(":")[0] || "Assessment",
            title: attemptWithId.title,
            detail: `Graded ${attemptWithId.grade} (${attemptWithId.score}/${attemptWithId.total})`,
            time: "Just now",
          },
          ...(user.recentSessions || []),
        ]
      : user.recentSessions || [];

    try {
      if (user.isDemo) {
        mergeDemoArraysStorage({
          quizAttempts: updatedAttempts.slice(0, 50),
          recentSessions: updatedSessions.slice(0, 10),
        });
        mergeDemoProfileStorage({
          studyStreak: newStreak,
          lastStudyDate: newDate,
          cardsMastered: newCardsMastered,
        });
        setPassamCookie(
          "passam_demo_profile",
          JSON.stringify(
            buildCookieProfile({
              name: user.name,
              university: user.university,
              targetGpa: user.targetGpa,
              currentGpa: user.currentGpa,
              gpaScale: user.gpaScale,
            })
          ),
          7
        );
        if (attemptWithId) setLastAttemptId(attemptWithId.id);
        setUser((prev) =>
          prev
            ? {
                ...prev,
                studyStreak: newStreak,
                lastStudyDate: newDate,
                cardsMastered: newCardsMastered,
                quizAttempts: updatedAttempts,
                recentSessions: updatedSessions,
              }
            : prev
        );
        setSaveStatus("Graded, mastery updated, and saved offline in Demo session.");
      } else {
        const supabase = createClient();
        const {
          data: { user: authUser },
        } = await supabase.auth.getUser();
        if (!authUser) throw new Error("Not authenticated");

        await supabase.auth.updateUser({
          data: {
            study_streak: newStreak,
            last_study_date: newDate,
            cards_mastered: newCardsMastered,
          },
        });

        if (attemptWithId) {
          await supabase.from("quiz_attempts").insert({
            id: attemptWithId.id,
            user_id: authUser.id,
            course: attemptWithId.course || attemptWithId.title.split(":")[0] || "Quiz",
            title: attemptWithId.title,
            type: attemptWithId.type || "Practice",
            grade: attemptWithId.grade,
            score: attemptWithId.score,
            total: attemptWithId.total,
            percentage: attemptWithId.percentage,
          });
          setLastAttemptId(attemptWithId.id);
        }

        if (attemptWithId && updatedSessions.length > 0) {
          const latestSession = updatedSessions[0];
          await supabase.from("recent_sessions").insert({
            id: latestSession.id,
            user_id: authUser.id,
            course: latestSession.course,
            title: latestSession.title,
            detail: latestSession.detail,
            time: latestSession.time,
          });
        }

        setUser((prev) =>
          prev
            ? {
                ...prev,
                studyStreak: newStreak,
                lastStudyDate: newDate,
                cardsMastered: newCardsMastered,
                quizAttempts: updatedAttempts,
                recentSessions: updatedSessions,
              }
            : prev
        );
        setSaveStatus("Graded and synced with your mastery & revision queue!");
      }
      setTimeout(() => setSaveStatus(null), 4000);
    } catch (err) {
      console.error("Failed to sync metrics:", err);
    }
  };

  // Timer countdown for Exam mode
  useEffect(() => {
    if (
      !activeAssessment ||
      activeAssessment.mode !== "exam" ||
      examSubmitted ||
      !timerStartedRef.current
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (secondsRemaining <= 1) {
        timerStartedRef.current = false;
        setSaveStatus("Time expired — your exam simulation was auto-submitted.");
        void submitAssessmentRef.current?.();
        return;
      }
      setSecondsRemaining((s) => s - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [activeAssessment, examSubmitted, secondsRemaining]);

  const resolveTopicInputs = (): { courseTitle: string; topicTitles: string[] } => {
    if (selectedSyllabus && (selectedSyllabus.topics?.length ?? 0) > 0) {
      const courseTitle = selectedSyllabus.course_code
        ? `${selectedSyllabus.course_code} · ${selectedSyllabus.course_title}`
        : selectedSyllabus.course_title;

      if (selectedTopicFilter !== "all") {
        return { courseTitle, topicTitles: [selectedTopicFilter] };
      }
      return {
        courseTitle,
        topicTitles: (selectedSyllabus.topics ?? []).map((t) => t.title),
      };
    }

    const cleanTopic = topic.trim() || "General Studies";
    return { courseTitle: cleanTopic, topicTitles: [cleanTopic] };
  };

  const startAssessmentSession = (payload: {
    title: string;
    mode: AssessmentExperienceMode;
    examToken?: string;
    sourceLabel?: string;
    durationSeconds?: number | null;
    questions: InteractiveQuestion[];
  }) => {
    setActiveAssessment({
      title: payload.title,
      mode: payload.mode,
      examToken: payload.examToken,
      sourceLabel: payload.sourceLabel ?? "AI-Generated Practice",
      questions: payload.questions,
    });
    setExamSelections(new Array(payload.questions.length).fill(-1));
    setTheoryAnswers(new Array(payload.questions.length).fill(""));
    setConfidenceRatings(new Array(payload.questions.length).fill(3));
    setHintsShown({});
    setFlaggedReview({});
    setInstantChecked({});
    setSelfGradingScore(new Array(payload.questions.length).fill(false));
    setExamSubmitted(false);
    setExamScore(0);

    if (payload.mode === "exam") {
      timerStartedRef.current = true;
      setSecondsRemaining(payload.durationSeconds ?? durationMinutes * 60);
    } else {
      timerStartedRef.current = false;
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const { courseTitle, topicTitles } = resolveTopicInputs();
    if (!courseTitle.trim()) return;

    setIsGenerating(true);
    setGenerationError(null);
    setActiveFlashcardDeck(null);
    setActiveAssessment(null);
    setExamSubmitted(false);
    setLastAttemptId(null);

    try {
      if (format === "Flashcards") {
        const res = await fetch("/api/generate-flashcards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: topicTitles.slice(0, 3).join(", "),
            count: itemCount,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to generate flashcards.");
        if (data.flashcards?.length > 0) {
          setActiveFlashcardDeck({ topic: courseTitle, cards: data.flashcards });
          setActiveCardIndex(0);
          setIsFlipped(false);
          setMasteredCardsMap({});
          await saveAssessmentMetrics(undefined, data.flashcards.length);
        }
        return;
      }

      const category = user?.studentCategory ?? "university";
      const endpoint =
        format === "Diagnostic"
          ? "/api/v1/diagnostics/generate"
          : format === "Practice"
            ? "/api/v1/assessments/adaptive"
            : "/api/v1/exams/generate";

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: format.toLowerCase(),
          syllabus_id: selectedSyllabus?.id ?? null,
          topic_titles: topicTitles,
          course_title: courseTitle,
          student_category: category,
          question_count: itemCount,
          duration_minutes: durationMinutes,
          objective_pct: format === "Diagnostic" ? 100 : objectivePct,
          theory_pct: format === "Diagnostic" ? 0 : 100 - objectivePct,
          difficulty: format === "Diagnostic" ? "adaptive" : difficulty,
          target_exam: user?.targetExam || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !Array.isArray(data.questions)) {
        throw new Error(data?.error?.message || "Failed to generate assessment.");
      }

      startAssessmentSession({
        title: data.title,
        mode: format.toLowerCase() as AssessmentExperienceMode,
        examToken: data.examToken,
        sourceLabel: data.sourceLabel,
        durationSeconds: data.durationSeconds,
        questions: data.questions,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to generate assessment.";
      setGenerationError(`${msg} Check your connection or try a smaller question count.`);
    } finally {
      setIsGenerating(false);
    }
  };

  const applyAdaptiveFeedbackLoop = async (
    courseTitle: string,
    mode: AssessmentExperienceMode,
    gradedQuestions: InteractiveQuestion[],
    selections: number[],
    theoryFlags: boolean[]
  ) => {
    const results = gradedQuestions.map((q, idx) => {
      const isCorrect =
        q.type === "objective"
          ? selections[idx] === q.correct_option
          : Boolean(theoryFlags[idx]);
      const topicSlug = q.topic_title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const matchedSylTopic = selectedSyllabus?.topics?.find(
        (t) => t.title.toLowerCase() === q.topic_title.toLowerCase()
      );
      const topicKey =
        selectedSyllabus && matchedSylTopic
          ? `syllabus:${selectedSyllabus.id}:${matchedSylTopic.id}`
          : `topic:${topicSlug}`;

      return {
        topic_key: topicKey,
        topic_title: q.topic_title,
        correct: isCorrect,
        confidence: confidenceRatings[idx] ?? 3,
        question_prompt: q.prompt,
        correct_answer_summary:
          q.type === "objective" && typeof q.correct_option === "number"
            ? `${q.options[q.correct_option] ?? ""} — ${q.explanation}`
            : `${q.sample_answer ?? ""} — ${q.explanation}`,
        misconception_note: !isCorrect ? `Missed in ${mode}: ${q.topic_title}` : undefined,
      };
    });

    // Update local mastery & revision cache immediately (offline-resilient)
    const nextMastery = batchApplyMasterySignals(
      readLocalTopicMastery(),
      results.map((r) => ({
        topic_key: r.topic_key,
        topic_title: r.topic_title,
        course_title: courseTitle,
        correct: r.correct,
        confidence: r.confidence,
        misconception_note: r.misconception_note,
      }))
    );
    writeLocalTopicMastery(nextMastery);

    const existingQueue = readLocalRevisionQueue();
    const addedCards = results
      .filter((r) => !r.correct)
      .map((r) =>
        createMissedQuestionRevisionItem({
          topic_key: r.topic_key,
          title: `${r.topic_title} (${courseTitle})`,
          front_text: r.question_prompt,
          back_text: r.correct_answer_summary,
        })
      );
    if (addedCards.length > 0) {
      writeLocalRevisionQueue([...addedCards, ...existingQueue]);
    }

    if (typeof navigator !== "undefined" && navigator.onLine) {
      try {
        await fetch("/api/v1/learning/mastery", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ course_title: courseTitle, mode, results }),
        });
      } catch {
        // Offline cache already updated
      }
    }
  };

  const submitWrittenAssessment = async () => {
    if (!activeAssessment || submittingExam) return;
    setSubmittingExam(true);
    timerStartedRef.current = false;

    try {
      let gradedQuestions = activeAssessment.questions;
      const initialSelfGrading = [...selfGradingScore];
      let totalScore = 0;

      if (activeAssessment.mode === "exam" && activeAssessment.examToken) {
        const res = await fetch("/api/v1/exams/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            examToken: activeAssessment.examToken,
            answers: activeAssessment.questions.map((q, idx) => ({
              questionId: q.id,
              selectedOption: examSelections[idx] >= 0 ? examSelections[idx] : null,
              theoryAnswer: theoryAnswers[idx] || "",
            })),
          }),
        });
        const data = await res.json();
        if (res.ok && Array.isArray(data.questions)) {
          gradedQuestions = data.questions;
          totalScore = data.score;
          gradedQuestions.forEach((q, idx) => {
            if (q.type === "theory") {
              const words = (theoryAnswers[idx] || "").trim().split(/\s+/).filter(Boolean);
              initialSelfGrading[idx] = words.length > 4;
            }
          });
          setActiveAssessment((prev) =>
            prev ? { ...prev, questions: gradedQuestions } : prev
          );
        }
      } else {
        gradedQuestions.forEach((q, idx) => {
          if (q.type === "objective" && examSelections[idx] === q.correct_option) {
            totalScore += 1;
          } else if (q.type === "theory") {
            const words = (theoryAnswers[idx] || "").trim().split(/\s+/).filter(Boolean);
            if (words.length > 4) {
              totalScore += 1;
              initialSelfGrading[idx] = true;
            } else {
              initialSelfGrading[idx] = false;
            }
          }
        });
      }

      setExamScore(totalScore);
      setSelfGradingScore(initialSelfGrading);
      setExamSubmitted(true);

      const total = gradedQuestions.length;
      const percent = total > 0 ? Math.round((totalScore / total) * 100) : 0;
      const grade =
        percent >= 70 ? "A" : percent >= 60 ? "B" : percent >= 50 ? "C" : percent >= 45 ? "D" : "F";

      await saveAssessmentMetrics(
        {
          title: activeAssessment.title,
          type:
            activeAssessment.mode === "diagnostic"
              ? "Diagnostic"
              : activeAssessment.mode === "exam"
                ? "Exam"
                : "Practice",
          score: totalScore,
          total,
          percentage: percent,
          grade,
          date: new Date().toLocaleDateString("en-NG", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
        0
      );

      await applyAdaptiveFeedbackLoop(
        activeAssessment.title,
        activeAssessment.mode,
        gradedQuestions,
        examSelections,
        initialSelfGrading
      );
    } finally {
      setSubmittingExam(false);
    }
  };

  useEffect(() => {
    submitAssessmentRef.current = submitWrittenAssessment;
  });

  const handleRetryWrongAnswers = () => {
    if (!activeAssessment) return;
    const missed = activeAssessment.questions.filter((q, idx) => {
      if (q.type === "objective") return examSelections[idx] !== q.correct_option;
      return !selfGradingScore[idx];
    });
    if (missed.length === 0) return;

    startAssessmentSession({
      title: `Retry Missed: ${activeAssessment.title}`,
      mode: "practice",
      sourceLabel: activeAssessment.sourceLabel,
      questions: missed,
    });
  };

  const toggleSelfGrade = async (idx: number, isCorrect: boolean) => {
    if (!examSubmitted || !activeAssessment) return;
    const updated = [...selfGradingScore];
    updated[idx] = isCorrect;

    let score = 0;
    activeAssessment.questions.forEach((q, qIdx) => {
      if (q.type === "objective") {
        if (examSelections[qIdx] === q.correct_option) score += 1;
      } else if (updated[qIdx]) {
        score += 1;
      }
    });

    setSelfGradingScore(updated);
    setExamScore(score);

    const total = activeAssessment.questions.length;
    const percent = total > 0 ? Math.round((score / total) * 100) : 0;
    const grade = percent >= 70 ? "A" : percent >= 60 ? "B" : percent >= 50 ? "C" : "F";
    if (!lastAttemptId || !user) return;

    const updatedAttempts = user.quizAttempts.map((a) =>
      a.id === lastAttemptId ? { ...a, score, percentage: percent, grade } : a
    );
    setUser((prev) => (prev ? { ...prev, quizAttempts: updatedAttempts } : prev));
    if (user.isDemo) {
      mergeDemoArraysStorage({ quizAttempts: updatedAttempts.slice(0, 50) });
    } else {
      const supabase = createClient();
      const {
        data: { user: authUser },
      } = await supabase.auth.getUser();
      if (authUser) {
        await supabase
          .from("quiz_attempts")
          .update({ score, grade, percentage: percent })
          .eq("id", lastAttemptId)
          .eq("user_id", authUser.id);
      }
    }
  };

  const formatTimeRemaining = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  const blueprints = getBlueprintsForCategory(user?.studentCategory ?? "university");
  const missedCount =
    activeAssessment && examSubmitted
      ? activeAssessment.questions.filter((q, idx) =>
          q.type === "objective"
            ? examSelections[idx] !== q.correct_option
            : !selfGradingScore[idx]
        ).length
      : 0;

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6 md:space-y-8 animate-in fade-in duration-500 max-w-5xl mx-auto">
      <style jsx global>{`
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
      `}</style>

      {!activeAssessment && !activeFlashcardDeck && (
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Assessments &amp; Exam Modes
            </h1>
            <p className="text-muted-foreground text-sm font-medium mt-1">
              Diagnose your starting mastery, practice with instant hints, or run timed
              blueprint-driven exam simulations.
            </p>
          </div>

          <div className="flex bg-foreground/5 p-1 rounded-xl border border-border/40">
            <button
              onClick={() => setActiveSubTab("builder")}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === "builder"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Sparkles size={13} /> Assessment Builder
            </button>
            <button
              onClick={() => setActiveSubTab("history")}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                activeSubTab === "history"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <History size={13} /> History Log
            </button>
          </div>
        </div>
      )}

      {saveStatus && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-bold text-xs rounded-xl flex items-center gap-2">
          <CheckCircle2 size={16} />
          <span>{saveStatus}</span>
        </div>
      )}

      {/* A. Flashcards Deck */}
      {activeFlashcardDeck && (
        <div className="relative mx-auto max-w-3xl space-y-6 rounded-3xl border border-orange-500/25 bg-card p-5 sm:p-7">
          <div className="flex items-center justify-between gap-4 border-b border-border/50 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500/10 text-orange-500">
                <Flame size={20} />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-500">
                  Active Recall Deck
                </p>
                <h2 className="text-base font-extrabold">{activeFlashcardDeck.topic}</h2>
              </div>
            </div>
            <button
              onClick={() => setActiveFlashcardDeck(null)}
              aria-label="Close flashcard deck"
              className="rounded-xl p-2 text-muted-foreground hover:bg-foreground/5 cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
            <span>Deck progress</span>
            <span>
              Card {activeCardIndex + 1} of {activeFlashcardDeck.cards.length}
            </span>
          </div>

          <div
            role="button"
            tabIndex={0}
            aria-pressed={isFlipped}
            onClick={() => setIsFlipped((f) => !f)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setIsFlipped((f) => !f);
              }
            }}
            className="min-h-[260px] rounded-2xl border border-border/60 bg-background/60 p-8 flex flex-col justify-center items-center text-center cursor-pointer"
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-primary mb-3">
              {isFlipped ? "Answer" : "Question"}
            </span>
            <p className="text-lg font-bold leading-relaxed max-w-xl whitespace-pre-wrap">
              {isFlipped
                ? activeFlashcardDeck.cards[activeCardIndex].back
                : activeFlashcardDeck.cards[activeCardIndex].front}
            </p>
            <span className="text-xs text-muted-foreground mt-6">
              Click card to flip
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/40">
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setIsFlipped(false);
                  setActiveCardIndex(
                    (i) =>
                      (i - 1 + activeFlashcardDeck.cards.length) %
                      activeFlashcardDeck.cards.length
                  );
                }}
                aria-label="Previous card"
                className="rounded-xl border border-border px-3 py-2.5 cursor-pointer"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                onClick={() =>
                  setMasteredCardsMap((prev) => ({
                    ...prev,
                    [activeCardIndex]: !prev[activeCardIndex],
                  }))
                }
                className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border ${
                  masteredCardsMap[activeCardIndex]
                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/40"
                    : "border-border text-muted-foreground"
                }`}
              >
                <Check size={14} />{" "}
                {masteredCardsMap[activeCardIndex] ? "Mastered" : "Mark Mastered"}
              </button>
              <button
                onClick={() => {
                  setIsFlipped(false);
                  setActiveCardIndex(
                    (i) => (i + 1) % activeFlashcardDeck.cards.length
                  );
                }}
                aria-label="Next card"
                className="rounded-xl border border-border px-3 py-2.5 cursor-pointer"
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <button
              onClick={async () => {
                const totalCount = activeFlashcardDeck.cards.length;
                const masteredCount =
                  Object.values(masteredCardsMap).filter(Boolean).length;
                const percent = Math.round((masteredCount / totalCount) * 100);
                await saveAssessmentMetrics(
                  {
                    title: `Deck Review: ${activeFlashcardDeck.topic}`,
                    type: "Flashcards",
                    score: masteredCount,
                    total: totalCount,
                    percentage: percent,
                    grade: percent >= 75 ? "A" : percent >= 50 ? "B" : "C",
                    date: new Date().toLocaleDateString("en-NG", {
                      month: "short",
                      day: "numeric",
                    }),
                  },
                  masteredCount
                );
                setActiveFlashcardDeck(null);
              }}
              className="rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              Finish Deck Review
            </button>
          </div>
        </div>
      )}

      {/* B. Interactive Assessment Runner (Diagnostic / Practice / Exam) */}
      {activeAssessment && (
        <div className="rounded-3xl border border-border/60 bg-card/85 p-5 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-bold uppercase text-primary">
                  {activeAssessment.mode} Mode
                </span>
                <span>·</span>
                <span>{activeAssessment.sourceLabel}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold mt-0.5">
                {activeAssessment.title}
              </h2>
            </div>

            <div className="flex items-center gap-3">
              {activeAssessment.mode === "exam" && !examSubmitted && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-400 tabular-nums">
                  <Clock size={14} />
                  <span>{formatTimeRemaining(secondsRemaining)}</span>
                </div>
              )}
              <button
                onClick={() => {
                  setActiveAssessment(null);
                  timerStartedRef.current = false;
                }}
                aria-label="Close assessment"
                className="p-2 rounded-xl text-muted-foreground hover:bg-foreground/5 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Exam Question Navigator Strip */}
          {activeAssessment.mode === "exam" && (
            <div className="rounded-xl border border-border/40 bg-background/40 p-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-muted-foreground mr-1">
                Navigator:
              </span>
              {activeAssessment.questions.map((q, idx) => {
                const answered =
                  q.type === "objective"
                    ? examSelections[idx] >= 0
                    : Boolean(theoryAnswers[idx]?.trim());
                const flagged = Boolean(flaggedReview[idx]);
                return (
                  <a
                    key={q.id}
                    href={`#question-${idx}`}
                    className={`h-7 w-8 rounded-lg text-xs font-bold flex items-center justify-center border tabular-nums ${
                      flagged
                        ? "border-amber-500 bg-amber-500/15 text-amber-300"
                        : answered
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border/50 text-muted-foreground"
                    }`}
                  >
                    {idx + 1}
                  </a>
                );
              })}
            </div>
          )}

          {/* Questions List */}
          <div className="space-y-6">
            {activeAssessment.questions.map((q, qIdx) => {
              const showFeedback =
                examSubmitted ||
                (activeAssessment.mode === "practice" && instantChecked[qIdx]);
              const isObjective = q.type === "objective";

              return (
                <div
                  key={q.id}
                  id={`question-${qIdx}`}
                  className="rounded-2xl border border-border/50 bg-background/40 p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 flex-1 min-w-0">
                      <p className="text-xs text-muted-foreground">
                        Question {qIdx + 1} · {q.topic_title} · {q.difficulty} ·{" "}
                        {isObjective ? "Objective" : "Written Theory"}
                      </p>
                      <h3 className="font-bold text-sm sm:text-base text-foreground leading-relaxed">
                        {q.prompt}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {activeAssessment.mode === "practice" && q.hint && !showFeedback && (
                        <button
                          type="button"
                          onClick={() =>
                            setHintsShown((prev) => ({
                              ...prev,
                              [qIdx]: !prev[qIdx],
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-border/60 px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <HelpCircle size={13} /> Hint
                        </button>
                      )}
                      {activeAssessment.mode === "exam" && !examSubmitted && (
                        <button
                          type="button"
                          onClick={() =>
                            setFlaggedReview((prev) => ({
                              ...prev,
                              [qIdx]: !prev[qIdx],
                            }))
                          }
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                            flaggedReview[qIdx]
                              ? "border-amber-500 bg-amber-500/15 text-amber-300"
                              : "border-border/60 text-muted-foreground"
                          }`}
                        >
                          <Flag size={12} />{" "}
                          {flaggedReview[qIdx] ? "Flagged" : "Flag review"}
                        </button>
                      )}
                    </div>
                  </div>

                  {hintsShown[qIdx] && q.hint && !showFeedback && (
                    <div className="rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs text-foreground">
                      <span className="font-bold text-primary">Hint: </span>
                      {q.hint}
                    </div>
                  )}

                  {isObjective && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {q.options.map((opt, optIdx) => {
                        const isSelected = examSelections[qIdx] === optIdx;
                        let style =
                          "border-border/50 text-foreground/80 hover:bg-foreground/5";
                        if (showFeedback) {
                          if (optIdx === q.correct_option) {
                            style =
                              "bg-emerald-500/15 border-emerald-500 text-emerald-400 font-bold";
                          } else if (isSelected) {
                            style =
                              "bg-rose-500/15 border-rose-500 text-rose-400 font-bold";
                          }
                        } else if (isSelected) {
                          style =
                            "bg-primary/15 border-primary text-primary font-bold";
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={examSubmitted}
                            onClick={() => {
                              setExamSelections((prev) => {
                                const next = [...prev];
                                next[qIdx] = optIdx;
                                return next;
                              });
                              if (activeAssessment.mode === "practice") {
                                setInstantChecked((prev) => ({
                                  ...prev,
                                  [qIdx]: true,
                                }));
                              }
                            }}
                            className={`text-left rounded-xl border p-3.5 text-xs sm:text-sm transition-colors cursor-pointer ${style}`}
                          >
                            <span className="font-bold mr-2 uppercase">
                              {String.fromCharCode(65 + optIdx)}.
                            </span>
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {!isObjective && (
                    <div className="space-y-3">
                      <textarea
                        rows={4}
                        value={theoryAnswers[qIdx] || ""}
                        disabled={examSubmitted}
                        onChange={(e) => {
                          const val = e.target.value;
                          setTheoryAnswers((prev) => {
                            const next = [...prev];
                            next[qIdx] = val;
                            return next;
                          });
                        }}
                        placeholder="Write your concise structured answer..."
                        className="w-full rounded-xl border border-border/60 bg-background/60 p-3 text-sm focus:border-primary focus:outline-none"
                      />
                      {activeAssessment.mode === "practice" && !showFeedback && (
                        <button
                          type="button"
                          onClick={() =>
                            setInstantChecked((prev) => ({ ...prev, [qIdx]: true }))
                          }
                          className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary cursor-pointer"
                        >
                          Check Model Answer
                        </button>
                      )}
                    </div>
                  )}

                  {/* Practice Confidence Tracker */}
                  {activeAssessment.mode === "practice" && !examSubmitted && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
                      <span>Confidence:</span>
                      {[1, 2, 3, 4, 5].map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() =>
                            setConfidenceRatings((prev) => {
                              const next = [...prev];
                              next[qIdx] = lvl;
                              return next;
                            })
                          }
                          className={`h-6 w-6 rounded-md text-xs font-bold tabular-nums cursor-pointer ${
                            confidenceRatings[qIdx] === lvl
                              ? "bg-primary text-primary-foreground"
                              : "border border-border/50 hover:bg-foreground/5"
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  )}

                  {showFeedback && (
                    <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 text-xs space-y-2">
                      {!isObjective && q.sample_answer && (
                        <div>
                          <span className="font-bold text-primary">Model Answer: </span>
                          <span className="text-foreground">{q.sample_answer}</span>
                        </div>
                      )}
                      {!isObjective && q.rubric_points && q.rubric_points.length > 0 && (
                        <div>
                          <span className="font-bold text-foreground">Marking Rubric:</span>
                          <ul className="list-disc pl-5 mt-1 space-y-0.5 text-muted-foreground">
                            {q.rubric_points.map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <p className="text-muted-foreground leading-relaxed">
                        <span className="font-bold text-foreground">Explanation: </span>
                        {q.explanation}
                      </p>
                      {!isObjective && examSubmitted && (
                        <div className="flex items-center gap-2 pt-2 border-t border-border/30">
                          <span className="text-muted-foreground">Self-grade:</span>
                          <button
                            type="button"
                            onClick={() => toggleSelfGrade(qIdx, true)}
                            className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                              selfGradingScore[qIdx]
                                ? "bg-emerald-500/20 text-emerald-400"
                                : "border border-border/50"
                            }`}
                          >
                            Marked Correct
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSelfGrade(qIdx, false)}
                            className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                              !selfGradingScore[qIdx]
                                ? "bg-rose-500/20 text-rose-400"
                                : "border border-border/50"
                            }`}
                          >
                            Needs Review
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-border/40 flex flex-col sm:flex-row items-center justify-between gap-4">
            {!examSubmitted ? (
              <button
                type="button"
                disabled={submittingExam}
                onClick={submitWrittenAssessment}
                className="w-full sm:w-auto rounded-xl bg-primary px-7 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 cursor-pointer"
              >
                {submittingExam ? "Grading..." : `Submit ${activeAssessment.mode}`}
              </button>
            ) : (
              <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border border-border/50 bg-background/50 p-5">
                <div className="flex items-center gap-4">
                  <div className="p-3 rounded-xl bg-primary/10 text-primary">
                    <Award size={28} />
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase text-muted-foreground">
                      Result Recorded · Mastery Updated
                    </p>
                    <p className="text-2xl font-extrabold tabular-nums">
                      {examScore}/{activeAssessment.questions.length} (
                      {Math.round(
                        (examScore / activeAssessment.questions.length) * 100
                      )}
                      %)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {missedCount > 0 && (
                    <button
                      type="button"
                      onClick={handleRetryWrongAnswers}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 px-4 py-2.5 text-xs font-bold text-amber-300 cursor-pointer"
                    >
                      <RotateCcw size={14} /> Retry {missedCount} Missed
                    </button>
                  )}
                  <Link
                    href="/revision"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border/60 px-4 py-2.5 text-xs font-bold hover:bg-foreground/5"
                  >
                    <RefreshCw size={14} /> Open Revision Queue
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* C. Assessment Builder */}
      {!activeAssessment && !activeFlashcardDeck && activeSubTab === "builder" && (
        <div className="rounded-3xl border border-border/60 bg-card/85 p-5 sm:p-8 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(
              [
                {
                  id: "Diagnostic",
                  label: "Diagnostic",
                  desc: "Baseline syllabus check",
                  icon: Target,
                },
                {
                  id: "Practice",
                  label: "Practice",
                  desc: "Hints & instant feedback",
                  icon: GraduationCap,
                },
                {
                  id: "Exam",
                  label: "Exam Sim",
                  desc: "Timed blueprint & no hints",
                  icon: Clock,
                },
                {
                  id: "Flashcards",
                  label: "Flashcards",
                  desc: "3D active recall deck",
                  icon: Flame,
                },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = format === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setFormat(m.id);
                    setItemCount(
                      m.id === "Exam" ? 20 : m.id === "Diagnostic" ? 10 : 8
                    );
                  }}
                  className={`rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                    active
                      ? "border-primary bg-primary/10"
                      : "border-border/50 bg-background/40 hover:border-border"
                  }`}
                >
                  <Icon
                    size={18}
                    className={active ? "text-primary mb-2" : "text-muted-foreground mb-2"}
                  />
                  <p className="text-sm font-bold">{m.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{m.desc}</p>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleGenerate} className="space-y-5 pt-3 border-t border-border/40">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Source Syllabus
                </label>
                <select
                  value={selectedSyllabusId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedSyllabusId(id);
                    setSelectedTopicFilter("all");
                    const found = syllabi.find((s) => s.id === id);
                    if (found) setTopic(found.course_title);
                  }}
                  className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold focus:border-primary focus:outline-none"
                >
                  <option value="custom">Custom Topic / Manual Input</option>
                  {syllabi.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.course_code ? `${s.course_code} · ` : ""}
                      {s.course_title} ({s.topics?.length ?? 0} topics)
                    </option>
                  ))}
                </select>
              </div>

              {selectedSyllabus && (selectedSyllabus.topics?.length ?? 0) > 0 ? (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Syllabus Topic Scope
                  </label>
                  <select
                    value={selectedTopicFilter}
                    onChange={(e) => setSelectedTopicFilter(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold focus:border-primary focus:outline-none"
                  >
                    <option value="all">
                      All {selectedSyllabus.topics?.length} syllabus topics
                    </option>
                    {selectedSyllabus.topics?.map((t) => (
                      <option key={t.id} value={t.title}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Course or Topic
                  </label>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="e.g. Thermodynamics, Electrolysis, CSC 201 Trees..."
                    className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold focus:border-primary focus:outline-none"
                    required
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Questions ({itemCount})
                </label>
                <input
                  type="range"
                  min={format === "Exam" ? 10 : 5}
                  max={format === "Exam" ? 50 : 20}
                  step={format === "Exam" ? 5 : 1}
                  value={itemCount}
                  onChange={(e) => setItemCount(Number(e.target.value))}
                  className="w-full accent-primary cursor-pointer"
                />
              </div>

              {format === "Practice" && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Difficulty
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) =>
                      setDifficulty(
                        e.target.value as "adaptive" | QuestionDifficulty
                      )
                    }
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold"
                  >
                    <option value="adaptive">Adaptive (Matches mastery)</option>
                    <option value="easy">Easy (Foundation)</option>
                    <option value="medium">Medium (Standard)</option>
                    <option value="hard">Hard (Challenge)</option>
                  </select>
                </div>
              )}

              {format === "Exam" && (
                <>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                      Blueprint Preset
                    </label>
                    <select
                      onChange={(e) => {
                        const bp = blueprints.find((b) => b.id === e.target.value);
                        if (bp) {
                          setObjectivePct(bp.objective_pct);
                          setDurationMinutes(bp.duration_minutes);
                          setItemCount(bp.question_count);
                        }
                      }}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold"
                    >
                      {blueprints.map((bp) => (
                        <option key={bp.id} value={bp.id}>
                          {bp.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5 tabular-nums">
                      Objective / Theory ({objectivePct}% / {100 - objectivePct}%)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={10}
                      value={objectivePct}
                      onChange={(e) => setObjectivePct(Number(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                  </div>
                </>
              )}
            </div>

            {generationError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-400 flex items-center gap-2">
                <AlertTriangle size={15} />
                <span>{generationError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <p className="text-xs text-muted-foreground">
                Labeled clearly as <strong className="text-foreground">AI-Generated Practice</strong>{" "}
                scoped to your selected syllabus topics.
              </p>
              <button
                type="submit"
                disabled={isGenerating || (!selectedSyllabus && !topic.trim())}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Preparing {format}...
                  </>
                ) : (
                  <>
                    <BrainCircuit size={16} /> Start {format}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* D. History Tab */}
      {!activeAssessment && !activeFlashcardDeck && activeSubTab === "history" && (
        <div className="space-y-4">
          {loadingUser ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              <Loader2 className="animate-spin inline-block mr-2" size={16} /> Loading
              history...
            </div>
          ) : user && user.quizAttempts.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {user.quizAttempts.map((attempt, idx) => (
                <div
                  key={attempt.id || idx}
                  className="rounded-2xl border border-border/60 bg-card/80 p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                      {attempt.type === "Exam" ? (
                        <Award size={18} />
                      ) : attempt.type === "Diagnostic" ? (
                        <Target size={18} />
                      ) : attempt.type === "Flashcards" ? (
                        <Flame size={18} />
                      ) : (
                        <BookOpenCheck size={18} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{attempt.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {attempt.type || "Practice"} · {attempt.date || "Just now"}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-sm font-extrabold text-primary">
                      {attempt.score}/{attempt.total}
                    </p>
                    <p className="text-xs font-semibold text-muted-foreground">
                      {attempt.grade} ({attempt.percentage}%)
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-border/50 bg-card/80 p-8 text-center space-y-2">
              <Calendar className="mx-auto text-muted-foreground/50" size={28} />
              <p className="text-sm font-bold">No assessments completed yet</p>
              <button
                onClick={() => setActiveSubTab("builder")}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground cursor-pointer"
              >
                Open Builder
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
