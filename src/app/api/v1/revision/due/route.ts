import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { reviewRevisionItemSchema } from "@/lib/validation/schemas";
import { computeNextRevision, isRevisionItemDue } from "@/lib/adaptive/revision-engine";
import type { RevisionScheduleItem } from "@/types/database";

export async function GET(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user, isDemo } = auth.session;
  if (isDemo || !user) {
    return NextResponse.json({ dueItems: [], allItems: [] });
  }

  try {
    const { data, error } = await supabase
      .from("revision_schedule")
      .select("*")
      .eq("user_id", user.id)
      .order("due_at", { ascending: true });

    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") {
        return NextResponse.json({ dueItems: [], allItems: [] });
      }
      return apiError(500, "INTERNAL_ERROR", error.message);
    }

    const allItems = (data ?? []) as RevisionScheduleItem[];
    const now = new Date();
    const dueItems = allItems.filter((item) => isRevisionItemDue(item, now));

    return NextResponse.json({ dueItems, allItems });
  } catch {
    return apiError(500, "INTERNAL_ERROR", "Failed to load revision queue.");
  }
}

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = reviewRevisionItemSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { item_id, quality } = parsed.data;
  const { supabase, user, isDemo } = auth.session;

  if (isDemo || !user) {
    return NextResponse.json({ updated: true, mode: "demo" });
  }

  try {
    const { data: existing, error: fetchErr } = await supabase
      .from("revision_schedule")
      .select("*")
      .eq("id", item_id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchErr) {
      return apiError(500, "INTERNAL_ERROR", fetchErr.message);
    }
    if (!existing) {
      return apiError(404, "NOT_FOUND", "Revision item not found.");
    }

    const next = computeNextRevision(existing as RevisionScheduleItem, quality);

    const { data: updated, error: updateErr } = await supabase
      .from("revision_schedule")
      .update({
        ease_factor: next.ease_factor,
        interval_days: next.interval_days,
        repetitions: next.repetitions,
        missed_count: next.missed_count,
        due_at: next.due_at,
        last_reviewed_at: next.last_reviewed_at,
      })
      .eq("id", item_id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updateErr) {
      return apiError(500, "INTERNAL_ERROR", updateErr.message);
    }

    return NextResponse.json({ item: updated });
  } catch {
    return apiError(500, "INTERNAL_ERROR", "Failed to record revision review.");
  }
}
