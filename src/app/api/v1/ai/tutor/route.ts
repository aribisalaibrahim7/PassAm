import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { checkRateLimit, getClientRateKey } from "@/lib/api/rate-limit";
import { buildTutorSystemPrompt, enforceDailyAiQuota, trimTutorHistory } from "@/lib/ai/guardrails";
import { streamTutorWithFallback } from "@/lib/ai/provider";
import { tutorRequestSchema } from "@/lib/validation/schemas";

export const maxDuration = 30;

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user, isDemo } = auth.session;
  const rate = checkRateLimit(getClientRateKey(req, user?.id ?? null, "v1-ai-tutor"), 20, 60_000);
  if (!rate.allowed) return rate.response;

  const quota = await enforceDailyAiQuota(supabase, user?.id ?? null);
  if (!quota.ok) return quota.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = tutorRequestSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const {
    conversation_id,
    messages,
    subject_id,
    topic_id,
    surveyProfile,
    low_data_mode,
    syllabus_context,
  } = parsed.data;
  const trimmedMessages = trimTutorHistory(messages, 20);
  const systemPrompt = buildTutorSystemPrompt({
    surveyProfile,
    lowDataMode: low_data_mode,
    syllabusContext: syllabus_context,
  });

  const latestUserMessage = [...trimmedMessages].reverse().find((m) => m.role === "user");

  try {
    const { result, provider } = await streamTutorWithFallback({
      system: systemPrompt,
      messages: trimmedMessages,
      onFinish: async ({ text, provider: usedProvider }) => {
        if (isDemo || !user || !conversation_id) return;
        try {
          await supabase.from("tutor_conversations").upsert(
            {
              id: conversation_id,
              user_id: user.id,
              title: (latestUserMessage?.content ?? "Tutor Chat").slice(0, 60),
              subject_id: subject_id ?? null,
              topic_id: topic_id ?? null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          );

          const rows = [];
          if (latestUserMessage) {
            rows.push({
              conversation_id,
              user_id: user.id,
              role: "user",
              content: latestUserMessage.content,
              provider: usedProvider,
            });
          }
          if (text.trim()) {
            rows.push({
              conversation_id,
              user_id: user.id,
              role: "assistant",
              content: text,
              provider: usedProvider,
            });
          }
          if (rows.length > 0) {
            await supabase.from("tutor_messages").insert(rows);
          }
        } catch (persistErr) {
          console.warn("Tutor message persistence skipped:", persistErr);
        }
      },
    });

    const response = result.toTextStreamResponse();
    response.headers.set("X-PassAm-AI-Provider", provider);
    return response;
  } catch (err) {
    console.error("v1 tutor stream error:", err);
    return apiError(503, "SERVICE_UNAVAILABLE", "All AI tutor providers are currently unavailable.");
  }
}
