import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/api/auth";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { apiError, handleZodError } from "@/lib/api/errors";
import { adminPublishQuizSchema } from "@/lib/validation/schemas";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const parsed = adminPublishQuizSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const { data: existing, error: fetchErr } = await supabase
    .from("quizzes")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr) return apiError(500, "INTERNAL_ERROR", "Failed to load quiz.");
  if (!existing) return apiError(404, "NOT_FOUND", "Quiz not found.");

  // If immutable published quiz needs a new version, clone quiz + questions + keys
  if (parsed.data.create_new_version && existing.status === "published") {
    const { data: clonedQuiz, error: cloneErr } = await supabase
      .from("quizzes")
      .insert({
        subject_id: existing.subject_id,
        topic_id: existing.topic_id,
        title: parsed.data.title ?? existing.title,
        mode: parsed.data.mode ?? existing.mode,
        status: parsed.data.status,
        version: existing.version + 1,
        parent_quiz_id: existing.id,
        source: existing.source,
        owner_id: user.id,
        duration_seconds:
          parsed.data.duration_seconds !== undefined
            ? parsed.data.duration_seconds
            : existing.duration_seconds,
      })
      .select("*")
      .single();

    if (cloneErr || !clonedQuiz) {
      return apiError(500, "INTERNAL_ERROR", cloneErr?.message ?? "Failed to version quiz.");
    }

    const { data: oldQuestions } = await supabase
      .from("questions")
      .select("*, question_keys(*)")
      .eq("quiz_id", existing.id)
      .order("position", { ascending: true });

    for (const oldQ of oldQuestions ?? []) {
      const { data: newQ } = await supabase
        .from("questions")
        .insert({
          quiz_id: clonedQuiz.id,
          topic_id: oldQ.topic_id,
          type: oldQ.type,
          prompt: oldQ.prompt,
          options: oldQ.options,
          difficulty: oldQ.difficulty,
          position: oldQ.position,
        })
        .select("id")
        .single();

      const oldKey = Array.isArray(oldQ.question_keys)
        ? oldQ.question_keys[0]
        : oldQ.question_keys;

      if (newQ && oldKey) {
        await supabase.from("question_keys").insert({
          question_id: newQ.id,
          correct_option: oldKey.correct_option,
          sample_answer: oldKey.sample_answer,
          explanation: oldKey.explanation,
        });
      }
    }

    await writeAdminAuditLog(supabase, {
      actorId: user.id,
      action: "quiz.version_created",
      entity: "quiz",
      entityId: clonedQuiz.id,
      details: { parent_quiz_id: existing.id, version: clonedQuiz.version },
    });

    return NextResponse.json({ quiz: clonedQuiz }, { status: 201 });
  }

  const { data: updated, error: updErr } = await supabase
    .from("quizzes")
    .update({
      status: parsed.data.status,
      ...(parsed.data.mode ? { mode: parsed.data.mode } : {}),
      ...(parsed.data.title ? { title: parsed.data.title } : {}),
      ...(parsed.data.duration_seconds !== undefined
        ? { duration_seconds: parsed.data.duration_seconds }
        : {}),
    })
    .eq("id", id)
    .select("*")
    .single();

  if (updErr) return apiError(500, "INTERNAL_ERROR", updErr.message);

  await writeAdminAuditLog(supabase, {
    actorId: user.id,
    action: `quiz.${parsed.data.status}`,
    entity: "quiz",
    entityId: id,
    details: parsed.data,
  });

  return NextResponse.json({ quiz: updated });
}
