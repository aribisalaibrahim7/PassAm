import { NextResponse } from "next/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const { supabase, user } = auth.session;

  const { data: conversation, error: convErr } = await supabase
    .from("tutor_conversations")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (convErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load conversation.");
  }
  if (!conversation) {
    return apiError(404, "NOT_FOUND", "Conversation not found.");
  }

  const { data: messages, error: msgErr } = await supabase
    .from("tutor_messages")
    .select("*")
    .eq("conversation_id", id)
    .order("created_at", { ascending: true });

  if (msgErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load messages.");
  }

  return NextResponse.json({ conversation, messages: messages ?? [] });
}
