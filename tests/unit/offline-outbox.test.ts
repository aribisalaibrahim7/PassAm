import "fake-indexeddb/auto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createOrResumeAttempt,
  getAttemptById,
  saveAttemptAnswer,
  submitOfflineAttempt,
} from "@/lib/offline/attempts";
import { getOfflineDb, type OfflineQuizPack } from "@/lib/offline/db";
import {
  countPendingOutbox,
  getDueOutboxEntries,
  removeOutboxEntry,
  scheduleOutboxRetry,
} from "@/lib/offline/outbox";

const practicePack: OfflineQuizPack = {
  quizId: "quiz-practice-1",
  subjectId: "sub-1",
  version: 1,
  downloadedAt: "2026-12-01T10:00:00.000Z",
  quiz: {
    id: "quiz-practice-1",
    title: "Practice Quiz",
    mode: "practice",
    duration_seconds: null,
    version: 1,
  },
  questions: [
    {
      id: "q-1",
      quiz_id: "quiz-practice-1",
      topic_id: "top-1",
      type: "objective",
      prompt: "1 + 1?",
      options: ["1", "2", "3", "4"],
      difficulty: "easy",
      position: 0,
      key: { correct_option: 1, sample_answer: null, explanation: "1 + 1 = 2" },
    },
    {
      id: "q-2",
      quiz_id: "quiz-practice-1",
      topic_id: "top-1",
      type: "objective",
      prompt: "2 + 2?",
      options: ["3", "4", "5", "6"],
      difficulty: "easy",
      position: 1,
      key: { correct_option: 1, sample_answer: null, explanation: "2 + 2 = 4" },
    },
  ],
};

const examPack: OfflineQuizPack = {
  quizId: "quiz-exam-1",
  subjectId: "sub-1",
  version: 1,
  downloadedAt: "2026-12-01T10:00:00.000Z",
  quiz: {
    id: "quiz-exam-1",
    title: "Exam Quiz",
    mode: "exam",
    duration_seconds: 600,
    version: 1,
  },
  questions: [
    {
      id: "q-ex-1",
      quiz_id: "quiz-exam-1",
      topic_id: "top-1",
      type: "objective",
      prompt: "Hidden key exam question",
      options: ["A", "B"],
      difficulty: "medium",
      position: 0,
      key: null,
    },
  ],
};

beforeAll(() => {
  if (typeof window === "undefined") {
    (globalThis as unknown as { window: unknown }).window = globalThis;
  }
});

beforeEach(async () => {
  const db = getOfflineDb();
  await Promise.all([db.packs.clear(), db.attempts.clear(), db.outbox.clear(), db.meta.clear()]);
});

describe("offline IndexedDB attempt lifecycle and outbox", () => {
  it("resumes an existing in_progress attempt and autosaves answers", async () => {
    const first = await createOrResumeAttempt({ userId: "user-1", pack: practicePack });
    const resumed = await createOrResumeAttempt({ userId: "user-1", pack: practicePack });

    expect(resumed.clientAttemptId).toBe(first.clientAttemptId);

    await saveAttemptAnswer({
      clientAttemptId: first.clientAttemptId,
      questionId: "q-1",
      selectedOption: 1,
      theoryAnswer: null,
      timeSpentMs: 1200,
    });

    const loaded = await getAttemptById(first.clientAttemptId);
    expect(loaded?.answers["q-1"]?.selected_option).toBe(1);
    expect(loaded?.answers["q-1"]?.time_spent_ms).toBe(1200);
  });

  it("atomically submits practice attempts to outbox with provisional score", async () => {
    const attempt = await createOrResumeAttempt({ userId: "user-1", pack: practicePack });
    await saveAttemptAnswer({
      clientAttemptId: attempt.clientAttemptId,
      questionId: "q-1",
      selectedOption: 1,
      theoryAnswer: null,
    });
    await saveAttemptAnswer({
      clientAttemptId: attempt.clientAttemptId,
      questionId: "q-2",
      selectedOption: 0, // wrong
      theoryAnswer: null,
    });

    const submitted = await submitOfflineAttempt({
      clientAttemptId: attempt.clientAttemptId,
      pack: practicePack,
    });

    expect(submitted.status).toBe("pending_sync");
    expect(submitted.provisionalScore).toBe(1);
    expect(submitted.percentage).toBe(50);
    expect(await countPendingOutbox("user-1")).toBe(1);

    const due = await getDueOutboxEntries("user-1");
    expect(due).toHaveLength(1);
    expect(due[0].clientAttemptId).toBe(attempt.clientAttemptId);
    expect(due[0].answers).toHaveLength(2);
  });

  it("withholds provisional score in exam mode and supports backoff + cleanup", async () => {
    const attempt = await createOrResumeAttempt({ userId: "user-1", pack: examPack });
    await saveAttemptAnswer({
      clientAttemptId: attempt.clientAttemptId,
      questionId: "q-ex-1",
      selectedOption: 0,
      theoryAnswer: null,
    });

    const submitted = await submitOfflineAttempt({
      clientAttemptId: attempt.clientAttemptId,
      pack: examPack,
    });

    expect(submitted.status).toBe("pending_sync");
    expect(submitted.provisionalScore).toBeNull();

    await scheduleOutboxRetry(attempt.clientAttemptId, 0, "503 Unavailable", 10_000);
    const dueImmediately = await getDueOutboxEntries("user-1");
    expect(dueImmediately).toHaveLength(0);

    await removeOutboxEntry(attempt.clientAttemptId);
    expect(await countPendingOutbox("user-1")).toBe(0);
  });
});
