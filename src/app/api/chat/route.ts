import { createGroq } from "@ai-sdk/groq";
import { streamText, tool, stepCountIs, zodSchema } from "ai";
import { z } from "zod";
import Exa from "exa-js";
import { createClient } from "@/utils/supabase/server";

// Use the official @ai-sdk/groq provider — always targets /v1/chat/completions
// @ai-sdk/openai v3+ defaults to the new Responses API which Groq does not support
const groqProvider = createGroq({
  apiKey: process.env.GROQ_API_KEY,
});

// Allow streaming responses up to 30 seconds
export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    const { messages } = await req.json();

    const cookieHeader = req.headers.get("cookie") || "";
    const isDemo = cookieHeader.includes("passam_demo_session=true");

    // Sanitize messages: flatten any parts-based messages into plain string content
    const formattedMessages = messages
      .filter((m: any) => m.role === "user" || m.role === "assistant")
      .map((m: any) => {
        let content = "";
        if (typeof m.content === "string") {
          content = m.content;
        } else if (m.parts && Array.isArray(m.parts)) {
          content = m.parts
            .map((part: any) => {
              if (typeof part === "string") return part;
              if (part && part.type === "text") return part.text ?? "";
              return "";
            })
            .join("");
        }
        return {
          role: m.role as "user" | "assistant",
          content,
        };
      })
      .filter((m: any) => m.content.trim().length > 0);

    const result = streamText({
      model: groqProvider("llama-3.3-70b-versatile"),
      system: `You are an expert AI agent named PassAm, specifically tailored for Nigerian university students.
Your goal is to help them understand complex academic topics efficiently and help manage their studies.
You are equipped with tools to search the web, schedule study calendar events, and retrieve the student's study progress.
If a student asks a vague question, gently prompt them for more context (e.g., course code or specific topic).
When a student asks you to schedule a study block, or check on their grades/streak, use the appropriate tools.
For web search, use the Exa search tool whenever the user asks for references, syllabus notes, or past papers.`,
      messages: formattedMessages,
      temperature: 0.7,
      stopWhen: stepCountIs(5),
      tools: {
        searchAcademicWeb: tool({
          description: "Search academic resources, syllabus notes, past questions, and textbooks on the web",
          inputSchema: zodSchema(z.object({
            query: z.string().describe("The search query for academic search"),
          })),
          execute: async ({ query }) => {
            const exaKey = process.env.EXA_API_KEY;
            if (!exaKey) return { error: "Exa API key not configured on server" };
            const exa = new Exa(exaKey);
            const response = await exa.searchAndContents(query, {
              type: "neural",
              useAutoprompt: true,
              numResults: 4,
              text: { maxCharacters: 300 }
            });
            return { results: response.results };
          }
        }),
        scheduleStudyEvent: tool({
          description: "Schedule an upcoming study session, quiz test, or exam reminder in the calendar",
          inputSchema: zodSchema(z.object({
            title: z.string().describe("The title of the study session or event"),
            type: z.enum(["Reading Session", "Test", "Exam"]).describe("The category type of the event"),
            time: z.string().describe("The scheduled datetime, e.g., '2026-06-16T14:00:00'"),
            duration: z.number().describe("The duration in minutes"),
          })),
          execute: async ({ title, type, time, duration }) => {
            if (isDemo) {
              return { success: true, isDemo: true, message: "Demo mode simulated study event write successful." };
            }
            try {
              const supabase = await createClient();
              const { data: { user } } = await supabase.auth.getUser();
              if (!user) return { error: "Not authenticated" };
              const { error } = await supabase.from("upcoming_events").insert({
                id: "ev-" + Date.now(),
                user_id: user.id,
                title,
                type,
                time: new Date(time).toISOString(),
                duration
              });
              if (error) throw error;
              return { success: true, message: "Successfully scheduled study block in Supabase database." };
            } catch (err: any) {
              return { error: err.message || "Failed to schedule event" };
            }
          }
        }),
        retrieveStudyProgress: tool({
          description: "Fetch the student's study progress metrics, streak, and recent quiz attempts",
          inputSchema: zodSchema(z.object({})),
          execute: async () => {
            if (isDemo) {
              return { isDemo: true, message: "Study metrics are saved in client-side localStorage in demo mode." };
            }
            try {
              const supabase = await createClient();
              const { data: { user } } = await supabase.auth.getUser();
              if (!user) return { error: "Not authenticated" };
              const { data: attempts } = await supabase.from("quiz_attempts").select("*").order("time", { ascending: false }).limit(3);
              const { data: events } = await supabase.from("upcoming_events").select("*").order("time", { ascending: true }).limit(3);
              return {
                streak: user.user_metadata?.study_streak ?? 0,
                cardsMastered: user.user_metadata?.cards_mastered ?? 0,
                recentQuizAttempts: attempts || [],
                upcomingEvents: events || []
              };
            } catch (err: any) {
              return { error: err.message || "Failed to retrieve student progress metrics" };
            }
          }
        })
      }
    });

    // toTextStreamResponse() streams plain text chunks that the client reads via fetch()
    return result.toTextStreamResponse();
  } catch (error) {
    console.error("Chat API Error:", error);
    return new Response(JSON.stringify({ error: "Failed to generate response" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
