import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError, handleZodError, parsePaginationParams } from "@/lib/api/errors";
import { submitAttemptSchema } from "@/lib/validation/schemas";

export async function GET(req: Request) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { limit, cursor } = parsePaginationParams(req.url);
  const { supabase, user } = auth.session;

  let query = supabase
    .from("quiz_attempts")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(limit + 1);

  if (cursor) query = query.lt("created_at", cursor);

  const { data, error } = await query;
  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to fetch quiz attempts.");
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? items[items.length - 1]?.created_at ?? null : null;

  return NextResponse.json({ items, nextCursor });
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

  const parsed = submitAttemptSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase } = auth.session;
  const payload = parsed.data;

  const { data, error } = await supabase.rpc("submit_quiz_attempt", {
    p_client_attempt_id: payload.client_attempt_id,
    p_quiz_id: payload.quiz_id,
    p_started_at: payload.started_at,
    p_submitted_at: payload.submitted_at,
    p_answers: payload.answers,
  });

  if (error) {
    if (error.code === "P0002") {
      return apiError(404, "NOT_FOUND", error.message);
    }
    return apiError(500, "INTERNAL_ERROR", error.message);
  }

  const isDuplicate = Boolean(data?.duplicate);
  return NextResponse.json(data, { status: isDuplicate ? 200 : 201 });
}
