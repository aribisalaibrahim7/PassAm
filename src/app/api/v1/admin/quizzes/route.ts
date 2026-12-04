import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/api/auth";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { parseQuestionCsv } from "@/lib/admin/csv";
import { apiError, handleZodError } from "@/lib/api/errors";
import { adminCsvImportSchema } from "@/lib/validation/schemas";

export async function GET() {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  const { supabase } = auth.session;
  const { data: quizzes, error } = await supabase
    .from("quizzes")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(80);

  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load quizzes.");
  }

  return NextResponse.json({ quizzes: quizzes ?? [] });
}

/**
 * Bulk CSV question-bank import creating a quiz, its questions, and protected keys.
 */
export async function POST(req: Request) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = adminCsvImportSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { questions, errors } = parseQuestionCsv(parsed.data.csv_text);
  if (questions.length === 0) {
    return apiError(422, "VALIDATION_ERROR", "No valid questions parsed from CSV.", errors);
  }

  const { supabase, user } = auth.session;
  const { data: quiz, error: quizErr } = await supabase
    .from("quizzes")
    .insert({
      title: parsed.data.title,
      subject_id: parsed.data.subject_id ?? null,
      topic_id: parsed.data.topic_id ?? null,
      mode: parsed.data.mode,
      status: parsed.data.publish_immediately ? "published" : "draft",
      source: "manual",
      owner_id: user.id,
      duration_seconds: parsed.data.duration_seconds ?? null,
    })
    .select("*")
    .single();

  if (quizErr || !quiz) {
    return apiError(500, "INTERNAL_ERROR", quizErr?.message ?? "Failed to create quiz.");
  }

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const { data: qRow, error: qErr } = await supabase
      .from("questions")
      .insert({
        quiz_id: quiz.id,
        topic_id: parsed.data.topic_id ?? null,
        type: "objective",
        prompt: q.prompt,
        options: q.options,
        difficulty: q.difficulty,
        position: i,
      })
      .select("id")
      .single();

    if (qErr || !qRow) {
      return apiError(500, "INTERNAL_ERROR", qErr?.message ?? "Failed to import questions.");
    }

    await supabase.from("question_keys").insert({
      question_id: qRow.id,
      correct_option: q.correct_option,
      explanation: q.explanation,
    });
  }

  await writeAdminAuditLog(supabase, {
    actorId: user.id,
    action: "quiz.csv_imported",
    entity: "quiz",
    entityId: quiz.id,
    details: { title: quiz.title, importedCount: questions.length, skippedRows: errors.length },
  });

  return NextResponse.json(
    {
      quiz,
      importedCount: questions.length,
      warnings: errors,
    },
    { status: 201 }
  );
}
