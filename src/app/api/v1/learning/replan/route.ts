import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { buildReplannedSessions } from "@/lib/goals/replan-engine";
import type { StudySessionRow, TopicMasteryRecord } from "@/types/database";

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user, isDemo } = auth.session;

  if (isDemo || !user) {
    const replan = buildReplannedSessions({
      sessions: [],
      mastery: [],
      weeklyHours: 8,
    });
    return NextResponse.json({ ...replan, mode: "demo" });
  }

  try {
    const [plansRes, sessionsRes, masteryRes] = await Promise.all([
      supabase
        .from("study_plans")
        .select("*")
        .eq("user_id", user.id)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from("study_sessions").select("*").eq("user_id", user.id),
      supabase.from("topic_mastery").select("*").eq("user_id", user.id),
    ]);

    const activePlan = plansRes.data;
    const sessions = (sessionsRes.data ?? []) as StudySessionRow[];
    const mastery = (masteryRes.data ?? []) as TopicMasteryRecord[];

    const replan = buildReplannedSessions({
      sessions,
      mastery,
      weeklyHours: Number(activePlan?.weekly_hours ?? 10),
    });

    if (activePlan) {
      for (const item of replan.updatedSessions) {
        const existingSkipped = sessions.find((s) => s.id === item.id);
        if (existingSkipped) {
          await supabase
            .from("study_sessions")
            .update({
              starts_at: item.starts_at,
              ends_at: item.ends_at,
              status: "rescheduled",
              notes: item.notes,
            })
            .eq("id", item.id)
            .eq("user_id", user.id);
        } else {
          await supabase.from("study_sessions").insert({
            plan_id: activePlan.id,
            user_id: user.id,
            title: item.title,
            session_type: item.session_type,
            starts_at: item.starts_at,
            ends_at: item.ends_at,
            status: "scheduled",
            notes: item.notes,
          });
        }
      }
    }

    return NextResponse.json(replan);
  } catch {
    const replan = buildReplannedSessions({
      sessions: [],
      mastery: [],
      weeklyHours: 10,
    });
    return NextResponse.json({ ...replan, pendingMigration: true });
  }
}
