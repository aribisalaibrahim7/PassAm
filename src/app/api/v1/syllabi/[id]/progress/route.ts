import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";
import type { SyllabusTopicRecord, TopicMasteryRecord } from "@/types/database";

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
    .select("id, course_code, course_title, approval_status")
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

  const topicList = (topics ?? []) as SyllabusTopicRecord[];
  const keys = topicList.map((t) => `syllabus:${id}:${t.id}`);

  let masteryList: TopicMasteryRecord[] = [];
  if (keys.length > 0) {
    const { data: masteryRows } = await supabase
      .from("topic_mastery")
      .select("*")
      .eq("user_id", user.id)
      .in("topic_key", keys);
    masteryList = (masteryRows ?? []) as TopicMasteryRecord[];
  }

  const completedTopics = topicList.filter((t) => t.is_completed).length;
  const masteredTopics = masteryList.filter((m) => m.is_mastered).length;
  const coveragePct =
    topicList.length > 0 ? Math.round((completedTopics / topicList.length) * 100) : 0;

  return NextResponse.json({
    syllabusId: doc.id,
    courseTitle: doc.course_title,
    approvalStatus: doc.approval_status,
    totalTopics: topicList.length,
    completedTopics,
    masteredTopics,
    coveragePct,
    mastery: masteryList,
  });
}
