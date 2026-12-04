import { NextResponse } from "next/server";
import { requireAdminAuth, requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError, parsePaginationParams } from "@/lib/api/errors";
import { createQuizSchema } from "@/lib/validation/schemas";

export async function GET(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { limit, cursor, searchParams } = parsePaginationParams(req.url);
  const subjectId = searchParams.get("subject_id");
  const topicId = searchParams.get("topic_id");
  const mode = searchParams.get("mode");

  let query = auth.session.supabase
    .from("quizzes")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit + 1);

  if (subjectId) query = query.eq("subject_id", subjectId);
  if (topicId) query = query.eq("topic_id", topicId);
  if (mode === "practice" || mode === "exam") query = query.eq("mode", mode);
  if (cursor) query = query.lt("created_at", cursor);

  const { data, error } = await query;
  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to list quizzes.");
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? items[items.length - 1]?.created_at ?? null : null;

  return NextResponse.json({ items, nextCursor });
}

export async function POST(req: Request) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = createQuizSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const { title, subject_id, topic_id, mode, duration_seconds, questions } = parsed.data;

  const { data: quiz, error: quizErr } = await supabase
    .from("quizzes")
    .insert({
      title,
      subject_id: subject_id ?? null,
      topic_id: topic_id ?? null,
      mode,
      status: "draft",
      source: "manual",
      owner_id: user.id,
      duration_seconds: duration_seconds ?? null,
    })
    .select("*")
    .single();

  if (quizErr || !quiz) {
    return apiError(500, "INTERNAL_ERROR", quizErr?.message ?? "Failed to create quiz.");
  }

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const { data: insertedQ, error: qErr } = await supabase
      .from("questions")
      .insert({
        quiz_id: quiz.id,
        topic_id: topic_id ?? null,
        type: q.type,
        prompt: q.prompt,
        options: q.options,
        difficulty: q.difficulty,
        position: i,
      })
      .select("id")
      .single();

    if (qErr || !insertedQ) {
      return apiError(500, "INTERNAL_ERROR", qErr?.message ?? "Failed to insert quiz questions.");
    }

    const { error: keyErr } = await supabase.from("question_keys").insert({
      question_id: insertedQ.id,
      correct_option: q.correct_option ?? null,
      sample_answer: q.sample_answer ?? null,
      explanation: q.explanation,
    });

    if (keyErr) {
      return apiError(500, "INTERNAL_ERROR", keyErr.message);
    }
  }

  return NextResponse.json({ quiz }, { status: 201 });
}
