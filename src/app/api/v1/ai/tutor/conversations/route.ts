import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError, parsePaginationParams } from "@/lib/api/errors";

export async function GET(req: Request) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { limit, cursor } = parsePaginationParams(req.url);
  const { supabase, user } = auth.session;

  let query = supabase
    .from("tutor_conversations")
    .select("*")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(limit + 1);

  if (cursor) query = query.lt("updated_at", cursor);

  const { data, error } = await query;
  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load tutor conversations.");
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? items[items.length - 1]?.updated_at ?? null : null;

  return NextResponse.json({ items, nextCursor });
}
