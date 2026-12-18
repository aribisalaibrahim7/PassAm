import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { patchSyllabusSchema } from "@/lib/validation/schemas";
import type { SyllabusDocumentRecord, SyllabusTopicRecord } from "@/types/database";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { supabase, user } = auth.session;

  const { data: doc, error } = await supabase
    .from("syllabus_documents")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) return apiError(500, "INTERNAL_ERROR", error.message);
  if (!doc) return apiError(404, "NOT_FOUND", "Syllabus not found.");

  const { data: topics } = await supabase
    .from("syllabus_topics")
    .select("*")
    .eq("syllabus_id", id)
    .order("position", { ascending: true });

  return NextResponse.json({
    syllabus: {
      ...(doc as SyllabusDocumentRecord),
      topics: (topics ?? []) as SyllabusTopicRecord[],
    },
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = patchSyllabusSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const payload = parsed.data;

  const { data: existing, error: findErr } = await supabase
    .from("syllabus_documents")
    .select("id, version")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (findErr) return apiError(500, "INTERNAL_ERROR", findErr.message);
  if (!existing) return apiError(404, "NOT_FOUND", "Syllabus not found.");

  const { data: updatedDoc, error: updateErr } = await supabase
    .from("syllabus_documents")
    .update({
      ...(payload.course_code !== undefined ? { course_code: payload.course_code } : {}),
      ...(payload.course_title !== undefined ? { course_title: payload.course_title } : {}),
      ...(payload.academic_level !== undefined
        ? { academic_level: payload.academic_level }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (updateErr) return apiError(500, "INTERNAL_ERROR", updateErr.message);

  // Replace topic tree cleanly so reordering, additions, and removals stay consistent
  await supabase
    .from("syllabus_topics")
    .delete()
    .eq("syllabus_id", id)
    .eq("user_id", user.id);

  const topicRows = payload.topics.map((t, idx) => ({
    syllabus_id: id,
    user_id: user.id,
    title: t.title,
    subtopics: t.subtopics,
    learning_objectives: t.learning_objectives,
    prerequisite_topic_ids: t.prerequisite_topic_ids,
    position: idx,
    confidence: t.needs_review ? 0.7 : 0.95,
    needs_review: t.needs_review,
    is_completed: t.is_completed,
  }));

  const { data: topics, error: topicErr } = await supabase
    .from("syllabus_topics")
    .insert(topicRows)
    .select("*")
    .order("position", { ascending: true });

  if (topicErr) return apiError(500, "INTERNAL_ERROR", topicErr.message);

  return NextResponse.json({
    syllabus: {
      ...(updatedDoc as SyllabusDocumentRecord),
      topics: (topics ?? []) as SyllabusTopicRecord[],
    },
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { supabase, user } = auth.session;

  const { error } = await supabase
    .from("syllabus_documents")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return apiError(500, "INTERNAL_ERROR", error.message);

  return NextResponse.json({ deleted: true });
}
