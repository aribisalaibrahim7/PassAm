import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { submitAdaptiveProgressSchema } from "@/lib/validation/schemas";
import { batchApplyMasterySignals } from "@/lib/adaptive/mastery-engine";
import { createMissedQuestionRevisionItem } from "@/lib/adaptive/revision-engine";
import type { RevisionScheduleItem, TopicMasteryRecord } from "@/types/database";

export async function GET(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user, isDemo } = auth.session;
  if (isDemo || !user) {
    return NextResponse.json({ mastery: [] });
  }

  try {
    const { data, error } = await supabase
      .from("topic_mastery")
      .select("*")
      .eq("user_id", user.id)
      .order("mastery_score", { ascending: true });

    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") {
        return NextResponse.json({ mastery: [] });
      }
      return apiError(500, "INTERNAL_ERROR", error.message);
    }

    return NextResponse.json({ mastery: (data ?? []) as TopicMasteryRecord[] });
  } catch {
    return apiError(500, "INTERNAL_ERROR", "Failed to load topic mastery.");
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

  const parsed = submitAdaptiveProgressSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const payload = parsed.data;
  const signals = payload.results.map((r) => ({
    topic_key: r.topic_key,
    topic_title: r.topic_title,
    course_title: payload.course_title,
    correct: r.correct,
    confidence: r.confidence,
    misconception_note: r.misconception_note,
  }));

  const missedRevisions: RevisionScheduleItem[] = payload.results
    .filter((r) => !r.correct && r.question_prompt)
    .map((r) =>
      createMissedQuestionRevisionItem({
        topic_key: r.topic_key,
        title: `${r.topic_title} (${payload.course_title})`,
        front_text: r.question_prompt || r.topic_title,
        back_text:
          r.correct_answer_summary ||
          r.misconception_note ||
          `Review ${r.topic_title} in your approved syllabus.`,
      })
    );

  const { supabase, user, isDemo } = auth.session;
  if (isDemo || !user) {
    const updated = batchApplyMasterySignals([], signals);
    return NextResponse.json({
      mastery: updated,
      addedRevisionItems: missedRevisions,
      mode: "demo",
    });
  }

  try {
    const topicKeys = Array.from(new Set(signals.map((s) => s.topic_key)));
    const { data: existingRows, error: fetchErr } = await supabase
      .from("topic_mastery")
      .select("*")
      .eq("user_id", user.id)
      .in("topic_key", topicKeys);

    if (fetchErr && (fetchErr.code === "42P01" || fetchErr.code === "PGRST205")) {
      return NextResponse.json({
        mastery: batchApplyMasterySignals([], signals),
        addedRevisionItems: missedRevisions,
        pendingMigration: true,
      });
    }

    const updatedMastery = batchApplyMasterySignals(
      (existingRows ?? []) as TopicMasteryRecord[],
      signals
    );

    const upsertRows = updatedMastery.map((m) => ({
      user_id: user.id,
      topic_key: m.topic_key,
      syllabus_topic_id: m.syllabus_topic_id,
      topic_id: m.topic_id,
      topic_title: m.topic_title,
      course_title: m.course_title,
      mastery_score: m.mastery_score,
      attempts_count: m.attempts_count,
      correct_count: m.correct_count,
      evidence_sessions: m.evidence_sessions,
      avg_confidence: m.avg_confidence,
      current_difficulty: m.current_difficulty,
      is_mastered: m.is_mastered,
      misconceptions: m.misconceptions,
      last_assessed_at: m.last_assessed_at,
      updated_at: new Date().toISOString(),
    }));

    await supabase
      .from("topic_mastery")
      .upsert(upsertRows, { onConflict: "user_id,topic_key" });

    if (missedRevisions.length > 0) {
      await supabase.from("revision_schedule").insert(
        missedRevisions.map((item) => ({
          user_id: user.id,
          item_type: item.item_type,
          topic_key: item.topic_key,
          title: item.title,
          front_text: item.front_text,
          back_text: item.back_text,
          ease_factor: item.ease_factor,
          interval_days: item.interval_days,
          repetitions: item.repetitions,
          missed_count: item.missed_count,
          due_at: item.due_at,
        }))
      );
    }

    return NextResponse.json({
      mastery: updatedMastery,
      addedRevisionItems: missedRevisions,
    });
  } catch {
    return apiError(500, "INTERNAL_ERROR", "Failed to update topic mastery.");
  }
}
