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

vi.mock("@/lib/ai/provider", () => ({
  generateStructuredWithFallback: vi.fn().mockImplementation(async () => ({
    provider: "mock",
    object: {
      title: "Mock Calculus Exam",
      questions: [
        {
          topic_title: "Limits",
          type: "objective",
          difficulty: "easy",
          prompt: "What is lim x->0 (sin x)/x?",
          options: ["1", "0", "Infinity", "-1"],
          hint: "Standard trigonometric limit.",
          correct_option: 0,
          sample_answer: null,
          rubric_points: [],
          explanation: "Standard calculus identity equals 1.",
        },
        {
          topic_title: "Limits",
          type: "objective",
          difficulty: "medium",
          prompt: "Evaluate lim x->2 (x^2 - 4)/(x - 2).",
          options: ["4", "2", "0", "Undefined"],
          hint: "Factor the numerator first.",
          correct_option: 0,
          sample_answer: null,
          rubric_points: [],
          explanation: "Factoring gives x + 2, which approaches 4.",
        },
        {
          topic_title: "Derivatives",
          type: "objective",
          difficulty: "medium",
          prompt: "Find d/dx (x^3).",
          options: ["3x^2", "x^2", "3x", "x^4/4"],
          hint: "Use the power rule.",
          correct_option: 0,
          sample_answer: null,
          rubric_points: [],
          explanation: "By power rule, d/dx(x^n) = n*x^(n-1).",
        },
        {
          topic_title: "Derivatives",
          type: "objective",
          difficulty: "hard",
          prompt: "Find d/dx (e^(2x)).",
          options: ["2e^(2x)", "e^(2x)", "2xe^(2x)", "e^x"],
          hint: "Apply the chain rule.",
          correct_option: 0,
          sample_answer: null,
          rubric_points: [],
          explanation: "Derivative of e^(u) is u'*e^(u).",
        },
      ],
    },
  })),
  streamTextWithFallback: vi.fn(),
}));

import { POST as submitAttempt } from "@/app/api/v1/quiz-attempts/route";
import { GET as getAttemptDetail } from "@/app/api/v1/quiz-attempts/[id]/route";
import { POST as submitBatch } from "@/app/api/v1/quiz-attempts/batch/route";
import { GET as getQuizDetail } from "@/app/api/v1/quizzes/[id]/route";
import { GET as listAdminUsers } from "@/app/api/v1/admin/users/route";
import { GET as listInstitutions } from "@/app/api/v1/institutions/route";
import { GET as listProgrammes } from "@/app/api/v1/institutions/[id]/programmes/route";
import { GET as getGradingProfile } from "@/app/api/v1/institutions/[id]/grading-profile/route";
import { POST as parseSyllabus } from "@/app/api/v1/syllabi/parse/route";
import { POST as generateExam } from "@/app/api/v1/exams/generate/route";
import { POST as submitExam } from "@/app/api/v1/exams/submit/route";
import { POST as postMastery } from "@/app/api/v1/learning/mastery/route";
import { GET as getRecommendations } from "@/app/api/v1/learning/recommendations/route";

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

  it("returns Nigerian institutions, programmes, and grading profiles", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("", { status: 200 }));
    mockFrom.mockReturnValue({
      select: () => ({
        limit: async () => ({ data: [], error: null }),
      }),
    });

    const instRes = await listInstitutions(
      new Request("http://localhost:3000/api/v1/institutions?q=UNILAG")
    );
    expect(instRes.status).toBe(200);
    const instJson = await instRes.json();
    expect(instJson.institutions.some((i: { short_name: string }) => i.short_name === "UNILAG")).toBe(
      true
    );

    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          order: async () => ({ data: [], error: null }),
        }),
      }),
    });
    const progRes = await listProgrammes(
      new Request("http://localhost:3000/api/v1/institutions/10000000-0000-4000-8000-000000000001/programmes"),
      { params: Promise.resolve({ id: "10000000-0000-4000-8000-000000000001" }) }
    );
    expect(progRes.status).toBe(200);
    const progJson = await progRes.json();
    expect(progJson.programmes.length).toBeGreaterThan(0);

    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        }),
      }),
    });
    const gpRes = await getGradingProfile(
      new Request(
        "http://localhost:3000/api/v1/institutions/10000000-0000-4000-8000-000000000015/grading-profile"
      ),
      { params: Promise.resolve({ id: "10000000-0000-4000-8000-000000000015" }) }
    );
    expect(gpRes.status).toBe(200);
    const gpJson = await gpRes.json();
    expect(gpJson.gradingProfile.max_scale).toBe(4.0);

    fetchSpy.mockRestore();
  });

  it("parses pasted syllabus outline in demo mode via POST /api/v1/syllabi/parse", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const res = await parseSyllabus(
      new Request("http://localhost:3000/api/v1/syllabi/parse", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: "passam_demo_session=true",
        },
        body: JSON.stringify({
          course_title: "Organic Chemistry",
          course_code: "CHM 202",
          source_type: "paste",
          raw_text: "Module 1: Alkanes and Alkenes\n- Nomenclature\n- Isomerism\nModule 2: Alcohols\n- Reactions",
        }),
      })
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.syllabus.course_code).toBe("CHM 202");
    expect(json.syllabus.topics.length).toBeGreaterThanOrEqual(2);
    expect(json.syllabus.approval_status).toBe("draft");
  });

  it("withholds answer keys before exam submission and scores after POST /api/v1/exams/submit", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "student-exam-1" } } });
    mockRpc.mockResolvedValue({ data: [{ allowed: true, requests_used: 1, daily_limit: 30 }], error: null });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { role: "student" } }),
        }),
      }),
    });

    const genRes = await generateExam(
      new Request("http://localhost:3000/api/v1/exams/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "exam",
          course_title: "MTH 101 Calculus",
          topic_titles: ["Limits", "Derivatives"],
          question_count: 4,
          objective_pct: 100,
          duration_minutes: 20,
        }),
      })
    );

    expect(genRes.status).toBe(200);
    const genJson = await genRes.json();
    expect(genJson.examToken).toBeTruthy();
    expect(genJson.questions.length).toBe(4);
    for (const q of genJson.questions) {
      expect(q.correct_option).toBeUndefined();
      expect(q.sample_answer).toBeUndefined();
      expect(q.explanation).toBeUndefined();
      expect(q.hint).toBeUndefined();
    }

    // Wrong user cannot submit someone else's examToken
    mockGetUser.mockResolvedValue({ data: { user: { id: "other-student" } } });
    const forbiddenSubmit = await submitExam(
      new Request("http://localhost:3000/api/v1/exams/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examToken: genJson.examToken,
          answers: [],
        }),
      })
    );
    expect(forbiddenSubmit.status).toBe(403);

    // Owner submits and receives scored breakdown with answer keys revealed
    mockGetUser.mockResolvedValue({ data: { user: { id: "student-exam-1" } } });
    const submitRes = await submitExam(
      new Request("http://localhost:3000/api/v1/exams/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examToken: genJson.examToken,
          answers: genJson.questions.map((q: { id: string }) => ({
            questionId: q.id,
            selectedOption: 0,
          })),
        }),
      })
    );
    expect(submitRes.status).toBe(200);
    const submitJson = await submitRes.json();
    expect(submitJson.total).toBe(4);
    expect(typeof submitJson.percentage).toBe("number");
    expect(submitJson.questions[0].explanation).toBeTruthy();
  });

  it("updates topic mastery and generates recommendations in demo mode", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const masteryRes = await postMastery(
      new Request("http://localhost:3000/api/v1/learning/mastery", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: "passam_demo_session=true",
        },
        body: JSON.stringify({
          course_title: "PHY 101",
          mode: "practice",
          results: [
            {
              topic_key: "syl:1:t1",
              topic_title: "Kinematics",
              correct: false,
              confidence: 4,
              question_prompt: "State v^2 = u^2 + 2as",
              correct_answer_summary: "Third equation of uniformly accelerated motion.",
            },
          ],
        }),
      })
    );

    expect(masteryRes.status).toBe(200);
    const masteryJson = await masteryRes.json();
    expect(masteryJson.mastery[0].is_mastered).toBe(false);
    expect(masteryJson.addedRevisionItems).toHaveLength(1);

    const recRes = await getRecommendations(
      new Request("http://localhost:3000/api/v1/learning/recommendations", {
        headers: { cookie: "passam_demo_session=true" },
      })
    );
    expect(recRes.status).toBe(200);
    const recJson = await recRes.json();
    expect(recJson.recommendations.length).toBeGreaterThan(0);
  });
});
