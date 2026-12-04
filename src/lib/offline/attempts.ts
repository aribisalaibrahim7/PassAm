import {
  getOfflineDb,
  type OfflineAttemptAnswer,
  type OfflineAttemptRecord,
  type OfflineQuizPack,
} from "./db";

function computeGrade(percentage: number): string {
  if (percentage >= 75) return "A";
  if (percentage >= 60) return "B";
  if (percentage >= 45) return "C";
  return "F";
}

export async function createOrResumeAttempt(params: {
  userId: string;
  pack: OfflineQuizPack;
}): Promise<OfflineAttemptRecord> {
  const db = getOfflineDb();
  const existing = await db.attempts
    .where("userId")
    .equals(params.userId)
    .and((row) => row.quizId === params.pack.quizId && row.status === "in_progress")
    .first();

  if (existing) {
    return existing;
  }

  const now = new Date().toISOString();
  const clientAttemptId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const record: OfflineAttemptRecord = {
    clientAttemptId,
    userId: params.userId,
    quizId: params.pack.quizId,
    quizTitle: params.pack.quiz.title,
    mode: params.pack.quiz.mode,
    status: "in_progress",
    answers: {},
    provisionalScore: null,
    serverScore: null,
    totalQuestions: params.pack.questions.length,
    percentage: null,
    grade: null,
    serverAttemptId: null,
    lastError: null,
    startedAt: now,
    submittedAt: null,
    updatedAt: now,
  };

  await db.attempts.put(record);
  return record;
}

export async function saveAttemptAnswer(params: {
  clientAttemptId: string;
  questionId: string;
  selectedOption: number | null;
  theoryAnswer: string | null;
  timeSpentMs?: number;
}): Promise<void> {
  const db = getOfflineDb();
  const attempt = await db.attempts.get(params.clientAttemptId);
  if (!attempt || attempt.status !== "in_progress") return;

  const existingAnswer = attempt.answers[params.questionId];
  const nextAnswer: OfflineAttemptAnswer = {
    question_id: params.questionId,
    selected_option: params.selectedOption,
    theory_answer: params.theoryAnswer,
    time_spent_ms: (existingAnswer?.time_spent_ms ?? 0) + Math.max(params.timeSpentMs ?? 0, 0),
  };

  await db.attempts.update(params.clientAttemptId, {
    answers: {
      ...attempt.answers,
      [params.questionId]: nextAnswer,
    },
    updatedAt: new Date().toISOString(),
  });
}

export async function submitOfflineAttempt(params: {
  clientAttemptId: string;
  pack: OfflineQuizPack;
}): Promise<OfflineAttemptRecord> {
  const db = getOfflineDb();
  const submittedAt = new Date().toISOString();

  return db.transaction("rw", db.attempts, db.outbox, async () => {
    const attempt = await db.attempts.get(params.clientAttemptId);
    if (!attempt) {
      throw new Error("Attempt not found on this device.");
    }
    if (attempt.status !== "in_progress") {
      return attempt;
    }

    const answerList = params.pack.questions.map((q) => {
      const saved = attempt.answers[q.id];
      return {
        question_id: q.id,
        selected_option: saved?.selected_option ?? null,
        theory_answer: saved?.theory_answer ?? null,
        time_spent_ms: saved?.time_spent_ms ?? 0,
      };
    });

    // Compute provisional score locally for practice packs (where keys exist)
    let provisionalScore: number | null = null;
    let percentage: number | null = null;
    let grade: string | null = null;

    if (params.pack.quiz.mode === "practice") {
      let score = 0;
      for (const q of params.pack.questions) {
        const ans = attempt.answers[q.id];
        if (q.type === "objective" && q.key && ans?.selected_option === q.key.correct_option) {
          score += 1;
        }
      }
      provisionalScore = score;
      percentage =
        params.pack.questions.length > 0
          ? Math.round((score / params.pack.questions.length) * 100)
          : 0;
      grade = computeGrade(percentage);
    }

    const isLocalOnly = params.pack.isLocalDraft === true || attempt.userId === "demo";

    const updated: OfflineAttemptRecord = {
      ...attempt,
      status: isLocalOnly ? "synced" : "pending_sync",
      provisionalScore,
      serverScore: isLocalOnly ? provisionalScore : null,
      percentage,
      grade,
      submittedAt,
      updatedAt: submittedAt,
    };

    await db.attempts.put(updated);

    if (!isLocalOnly) {
      await db.outbox.put({
        clientAttemptId: attempt.clientAttemptId,
        userId: attempt.userId,
        quizId: attempt.quizId,
        startedAt: attempt.startedAt,
        submittedAt,
        answers: answerList,
        retryCount: 0,
        nextRetryAt: Date.now(),
        lastError: null,
      });
    }

    return updated;
  });
}

export async function getAttemptById(
  clientAttemptId: string
): Promise<OfflineAttemptRecord | null> {
  const db = getOfflineDb();
  return (await db.attempts.get(clientAttemptId)) ?? null;
}

export async function listUserAttempts(userId?: string): Promise<OfflineAttemptRecord[]> {
  const db = getOfflineDb();
  const all = await db.attempts.orderBy("updatedAt").reverse().toArray();
  if (!userId) return all;
  return all.filter((row) => row.userId === userId);
}
