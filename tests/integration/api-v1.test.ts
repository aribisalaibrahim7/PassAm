import { describe, expect, it, vi, beforeEach } from "vitest";

const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
    rpc: mockRpc,
    from: mockFrom,
  }),
}));

import { POST as submitAttempt } from "@/app/api/v1/quiz-attempts/route";
import { GET as getAttemptDetail } from "@/app/api/v1/quiz-attempts/[id]/route";
import { POST as submitBatch } from "@/app/api/v1/quiz-attempts/batch/route";
import { GET as getQuizDetail } from "@/app/api/v1/quizzes/[id]/route";
import { GET as listAdminUsers } from "@/app/api/v1/admin/users/route";

describe("/api/v1 route handler contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces authentication on POST /api/v1/quiz-attempts", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const req = new Request("http://localhost:3000/api/v1/quiz-attempts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const res = await submitAttempt(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error.code).toBe("UNAUTHORIZED");
  });

  it("validates payload with Zod and returns 422 VALIDATION_ERROR", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { role: "student" } }),
        }),
      }),
    });

    const req = new Request("http://localhost:3000/api/v1/quiz-attempts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_attempt_id: "not-a-uuid" }),
    });

    const res = await submitAttempt(req);
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 201 on first attempt and 200 on duplicate retry via submit_quiz_attempt RPC", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { role: "student" } }),
        }),
      }),
    });

    const payload = {
      client_attempt_id: "6f1c2d3e-8b7a-4c1e-9d55-2f3b7a9c1e10",
      quiz_id: "3c9a0f52-6f1e-4d0b-8a77-1d2e9b7c5a41",
      started_at: "2026-12-04T08:00:00.000Z",
      submitted_at: "2026-12-04T08:10:00.000Z",
      answers: [
        {
          question_id: "a7d1c5e0-2b4f-4e63-9c18-5f0e7b3d2a96",
          selected_option: 1,
          time_spent_ms: 4000,
        },
      ],
    };

    mockRpc.mockResolvedValueOnce({
      data: { attempt_id: "att-1", duplicate: false, score: 1, total: 1 },
      error: null,
    });
    const res1 = await submitAttempt(
      new Request("http://localhost:3000/api/v1/quiz-attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
    );
    expect(res1.status).toBe(201);
    const json1 = await res1.json();

    mockRpc.mockResolvedValueOnce({
      data: { attempt_id: "att-1", duplicate: true, score: 1, total: 1 },
      error: null,
    });
    const res2 = await submitAttempt(
      new Request("http://localhost:3000/api/v1/quiz-attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
    );
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.duplicate).toBe(true);
    expect(json2.attempt_id).toBe(json1.attempt_id);
    expect(json2.score).toBe(json1.score);
    expect(json2.total).toBe(json1.total);
  });

  it("handles mixed batch attempt outcomes (created, duplicate, rejected)", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { role: "student" } }),
        }),
      }),
    });

    mockRpc
      .mockResolvedValueOnce({ data: { attempt_id: "a1", duplicate: false }, error: null })
      .mockResolvedValueOnce({ data: { attempt_id: "a2", duplicate: true }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "Quiz not found" } });

    const makeItem = (id: string) => ({
      client_attempt_id: id,
      quiz_id: "3c9a0f52-6f1e-4d0b-8a77-1d2e9b7c5a41",
      started_at: "2026-12-04T08:00:00.000Z",
      submitted_at: "2026-12-04T08:10:00.000Z",
      answers: [],
    });

    const res = await submitBatch(
      new Request("http://localhost:3000/api/v1/quiz-attempts/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attempts: [
            makeItem("6f1c2d3e-8b7a-4c1e-9d55-2f3b7a9c1e11"),
            makeItem("6f1c2d3e-8b7a-4c1e-9d55-2f3b7a9c1e12"),
            makeItem("6f1c2d3e-8b7a-4c1e-9d55-2f3b7a9c1e13"),
          ],
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.results.map((r: { status: string }) => r.status)).toEqual([
      "created",
      "duplicate",
      "rejected",
    ]);
  });

  it("withholds question_keys from students in exam mode", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "student-1" } } });
    mockFrom.mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { role: "student" } }),
            }),
          }),
        };
      }
      if (table === "quizzes") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "quiz-exam",
                  title: "Timed Exam",
                  mode: "exam",
                  status: "published",
                  owner_id: "admin-1",
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "questions") {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({
                data: [
                  {
                    id: "q1",
                    quiz_id: "quiz-exam",
                    topic_id: null,
                    type: "objective",
                    prompt: "Sample?",
                    options: ["A", "B"],
                    difficulty: "medium",
                    position: 0,
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected query on ${table}`);
    });

    const res = await getQuizDetail(
      new Request("http://localhost:3000/api/v1/quizzes/quiz-exam"),
      { params: Promise.resolve({ id: "quiz-exam" }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.questions[0].key).toBeUndefined();
  });

  it("blocks non-admin users from /api/v1/admin/* with 403 FORBIDDEN", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "student-1" } } });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { role: "student" } }),
        }),
      }),
    });

    const res = await listAdminUsers(
      new Request("http://localhost:3000/api/v1/admin/users")
    );
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error.code).toBe("FORBIDDEN");
  });

  it("returns attempt review breakdown from GET /api/v1/quiz-attempts/[id]", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "student-1" } } });
    mockFrom.mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { role: "student" } }),
            }),
          }),
        };
      }
      if (table === "quiz_attempts") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "0c5d8e21-93aa-4f7b-b6d4-8e1f2a3c4b50",
                    user_id: "student-1",
                    quiz_id: "3c9a0f52-6f1e-4d0b-8a77-1d2e9b7c5a41",
                    score: 1,
                    total_questions: 1,
                  },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === "attempt_answers") {
        return {
          select: () => ({
            eq: async () => ({
              data: [
                {
                  attempt_id: "0c5d8e21-93aa-4f7b-b6d4-8e1f2a3c4b50",
                  question_id: "a7d1c5e0-2b4f-4e63-9c18-5f0e7b3d2a96",
                  selected_option: 1,
                  theory_answer: null,
                  is_correct: true,
                  time_spent_ms: 1200,
                },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === "questions") {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({
                data: [
                  {
                    id: "a7d1c5e0-2b4f-4e63-9c18-5f0e7b3d2a96",
                    quiz_id: "3c9a0f52-6f1e-4d0b-8a77-1d2e9b7c5a41",
                    topic_id: null,
                    type: "objective",
                    prompt: "What is 1+1?",
                    options: ["1", "2"],
                    difficulty: "easy",
                    position: 0,
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "question_keys") {
        return {
          select: () => ({
            in: async () => ({
              data: [
                {
                  question_id: "a7d1c5e0-2b4f-4e63-9c18-5f0e7b3d2a96",
                  correct_option: 1,
                  sample_answer: null,
                  explanation: "1 + 1 equals 2.",
                },
              ],
              error: null,
            }),
          }),
        };
      }
      throw new Error(`Unexpected query on ${table}`);
    });

    const badRes = await getAttemptDetail(
      new Request("http://localhost:3000/api/v1/quiz-attempts/bad-id"),
      { params: Promise.resolve({ id: "bad-id" }) }
    );
    expect(badRes.status).toBe(422);

    const res = await getAttemptDetail(
      new Request("http://localhost:3000/api/v1/quiz-attempts/0c5d8e21-93aa-4f7b-b6d4-8e1f2a3c4b50"),
      { params: Promise.resolve({ id: "0c5d8e21-93aa-4f7b-b6d4-8e1f2a3c4b50" }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.attempt.score).toBe(1);
    expect(json.review).toHaveLength(1);
    expect(json.review[0].is_correct).toBe(true);
    expect(json.review[0].key.explanation).toBe("1 + 1 equals 2.");
  });
});
