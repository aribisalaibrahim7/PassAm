import { requireStudentOrDemo } from "@/lib/api/auth";
import { checkRateLimit, getClientRateKey } from "@/lib/api/rate-limit";
import { buildTutorSystemPrompt, enforceDailyAiQuota, trimTutorHistory } from "@/lib/ai/guardrails";
import { streamTutorWithFallback } from "@/lib/ai/provider";

// Allow streaming responses up to 30 seconds
export const maxDuration = 30;

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;
  const rate = checkRateLimit(getClientRateKey(req, user?.id ?? null, "api-chat"), 20, 60_000);
  if (!rate.allowed) return rate.response;

  const quota = await enforceDailyAiQuota(supabase, user?.id ?? null);
  if (!quota.ok) return quota.response;

  try {
    const body = await req.json();
    const { messages, surveyProfile } = body ?? {};

    if (!Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: "Messages array is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Sanitize messages: flatten any parts-based messages into plain string content
    const formattedMessages = trimTutorHistory(
      messages
        .filter((m: unknown): m is { role: string; content?: unknown; parts?: unknown[] } =>
          Boolean(m && typeof m === "object" && "role" in m && (m.role === "user" || m.role === "assistant"))
        )
        .map((m) => {
          let content = "";
          if (typeof m.content === "string") {
            content = m.content;
          } else if (m.parts && Array.isArray(m.parts)) {
            content = m.parts
              .map((part: unknown) => {
                if (typeof part === "string") return part;
                if (part && typeof part === "object" && "type" in part && part.type === "text" && "text" in part) {
                  return typeof part.text === "string" ? part.text : "";
                }
                return "";
              })
              .join("");
          }
          return {
            role: m.role as "user" | "assistant",
            content,
          };
        })
        .filter((m) => m.content.trim().length > 0),
      30
    );

    if (formattedMessages.length === 0) {
      return new Response(JSON.stringify({ error: "No valid message content provided" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { result, provider } = await streamTutorWithFallback({
      system: buildTutorSystemPrompt({ surveyProfile }),
      messages: formattedMessages,
      temperature: 0.7,
    });

    // toTextStreamResponse() streams plain text chunks that the client reads via fetch()
    const response = result.toTextStreamResponse();
    response.headers.set("X-PassAm-AI-Provider", provider);
    return response;
  } catch (error) {
    console.error("Chat API Error:", error);
    return new Response(JSON.stringify({ error: "Failed to generate response" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
