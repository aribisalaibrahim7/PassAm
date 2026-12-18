import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";
import type { SyllabusDocumentRecord, SyllabusTopicRecord } from "@/types/database";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { supabase, user } = auth.session;

  const { data: doc, error } = await supabase
    .from("syllabus_documents")
    .update({
      approval_status: "approved",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .maybeSingle();

  if (error) return apiError(500, "INTERNAL_ERROR", error.message);
  if (!doc) return apiError(404, "NOT_FOUND", "Syllabus not found.");

  const { data: topics } = await supabase
    .from("syllabus_topics")
    .select("*")
    .eq("syllabus_id", id)
    .order("position", { ascending: true });

  const topicList = (topics ?? []) as SyllabusTopicRecord[];

  // Seed initial topic_mastery rows for approved syllabus topics if not yet assessed
  if (topicList.length > 0) {
    const masterySeeds = topicList.map((t) => ({
      user_id: user.id,
      topic_key: `syllabus:${id}:${t.id}`,
      syllabus_topic_id: t.id,
      topic_title: t.title,
      course_title: doc.course_code
        ? `${doc.course_code} · ${doc.course_title}`
        : doc.course_title,
      mastery_score: 0,
      attempts_count: 0,
      correct_count: 0,
      evidence_sessions: 0,
      avg_confidence: 0,
      current_difficulty: "medium",
      is_mastered: false,
      misconceptions: [],
    }));

    try {
      await supabase
        .from("topic_mastery")
        .upsert(masterySeeds, { onConflict: "user_id,topic_key", ignoreDuplicates: true });
    } catch {
      // Non-fatal if mastery table isn't migrated yet
    }
  }

  return NextResponse.json({
    syllabus: {
      ...(doc as SyllabusDocumentRecord),
      topics: topicList,
    },
  });
}
