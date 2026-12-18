import { NextResponse } from "next/server";
import { requireStudentOrDemo, requireStudentStrict } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { parseSyllabusSchema } from "@/lib/validation/schemas";
import { extractSyllabusStructured } from "@/lib/syllabus/syllabus-extractor";
import type { SyllabusDocumentRecord, SyllabusTopicRecord } from "@/types/database";

export async function GET(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user, isDemo } = auth.session;
  if (isDemo || !user) {
    return NextResponse.json({ syllabi: [] });
  }

  try {
    const { data: docs, error } = await supabase
      .from("syllabus_documents")
      .select("*")
      .eq("user_id", user.id)
      .neq("approval_status", "archived")
      .order("updated_at", { ascending: false });

    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") {
        return NextResponse.json({ syllabi: [] });
      }
      return apiError(500, "INTERNAL_ERROR", error.message);
    }

    const docIds = (docs ?? []).map((d) => d.id);
    const topicsByDoc = new Map<string, SyllabusTopicRecord[]>();
    if (docIds.length > 0) {
      const { data: topicRows } = await supabase
        .from("syllabus_topics")
        .select("*")
        .in("syllabus_id", docIds)
        .order("position", { ascending: true });

      for (const row of topicRows ?? []) {
        const sid = String(row.syllabus_id);
        const list = topicsByDoc.get(sid) ?? [];
        list.push(row as SyllabusTopicRecord);
        topicsByDoc.set(sid, list);
      }
    }

    const syllabi: SyllabusDocumentRecord[] = (docs ?? []).map((doc) => ({
      ...(doc as SyllabusDocumentRecord),
      topics: topicsByDoc.get(String(doc.id)) ?? [],
    }));

    return NextResponse.json({ syllabi });
  } catch {
    return apiError(500, "INTERNAL_ERROR", "Failed to fetch syllabi.");
  }
}

export async function POST(req: Request) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = parseSyllabusSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const payload = parsed.data;
  const extracted = await extractSyllabusStructured({
    rawText: payload.raw_text,
    courseTitle: payload.course_title,
    courseCode: payload.course_code,
  });

  const now = new Date().toISOString();

  try {
    const { data: doc, error } = await supabase
      .from("syllabus_documents")
      .insert({
        user_id: user.id,
        institution_id: payload.institution_id ?? null,
        academic_level: payload.academic_level,
        course_code: extracted.course_code || payload.course_code,
        course_title: extracted.course_title || payload.course_title,
        source_type: payload.source_type,
        original_filename: payload.original_filename,
        raw_text: payload.raw_text,
        extraction_confidence: extracted.extraction_confidence,
        extraction_warnings: extracted.warnings,
        approval_status: "draft",
        version: 1,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") {
        const localId = crypto.randomUUID();
        return NextResponse.json(
          {
            syllabus: {
              id: localId,
              institution_id: payload.institution_id ?? null,
              academic_level: payload.academic_level,
              course_code: extracted.course_code || payload.course_code,
              course_title: extracted.course_title || payload.course_title,
              source_type: payload.source_type,
              original_filename: payload.original_filename,
              raw_text: payload.raw_text,
              extraction_confidence: extracted.extraction_confidence,
              extraction_warnings: extracted.warnings,
              approval_status: "draft",
              version: 1,
              created_at: now,
              updated_at: now,
              topics: extracted.topics.map((t, idx) => ({
                id: crypto.randomUUID(),
                syllabus_id: localId,
                parent_topic_id: null,
                title: t.title,
                subtopics: t.subtopics,
                learning_objectives: t.learning_objectives,
                prerequisite_topic_ids: [],
                position: idx,
                confidence: t.confidence,
                needs_review: t.needs_review,
                is_completed: false,
              })),
            },
            pendingMigration: true,
          },
          { status: 201 }
        );
      }
      return apiError(500, "INTERNAL_ERROR", error.message);
    }

    const topicInserts = extracted.topics.map((t, idx) => ({
      syllabus_id: doc.id,
      user_id: user.id,
      title: t.title,
      subtopics: t.subtopics,
      learning_objectives: t.learning_objectives,
      prerequisite_topic_ids: [],
      position: idx,
      confidence: t.confidence,
      needs_review: t.needs_review,
      is_completed: false,
    }));

    const { data: insertedTopics } = await supabase
      .from("syllabus_topics")
      .insert(topicInserts)
      .select("*")
      .order("position", { ascending: true });

    return NextResponse.json(
      {
        syllabus: {
          ...(doc as SyllabusDocumentRecord),
          topics: (insertedTopics ?? []) as SyllabusTopicRecord[],
        },
      },
      { status: 201 }
    );
  } catch {
    return apiError(500, "INTERNAL_ERROR", "Failed to save syllabus.");
  }
}
