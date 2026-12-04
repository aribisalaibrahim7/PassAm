import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, parsePaginationParams } from "@/lib/api/errors";

export async function GET(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { limit, cursor, searchParams } = parsePaginationParams(req.url);
  const subjectId = searchParams.get("subject_id");
  const topicId = searchParams.get("topic_id");

  let query = auth.session.supabase
    .from("resources")
    .select("id, subject_id, topic_id, title, type, size_bytes, external_url, is_published, created_at")
    .eq("is_published", true)
    .order("created_at", { ascending: false })
    .limit(limit + 1);

  if (subjectId) query = query.eq("subject_id", subjectId);
  if (topicId) query = query.eq("topic_id", topicId);
  if (cursor) query = query.lt("created_at", cursor);

  const { data, error } = await query;
  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load resources.");
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? items[items.length - 1]?.created_at ?? null : null;

  return NextResponse.json({ items, nextCursor });
}
