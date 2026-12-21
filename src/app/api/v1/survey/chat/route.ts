import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { generateInteractionJson, isAnyAiProviderConfigured } from "@/lib/ai/interactions";
import {
  buildFallbackSurveyStep,
  deriveBlueprintFromTranscript,
  isSecondaryOrExam,
} from "@/lib/survey/blueprint";
import type { SurveyProfile } from "@/utils/demo-storage";

const surveyChatSchema = z.object({
  turns: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(2000),
      })
    )
    .min(1)
    .max(24),
  studentCategory: z
    .enum(["university", "secondary", "external_exam", "polytechnic", "college_of_education"])
    .optional(),
  forceFinish: z.boolean().optional(),
});

const aiSurveyOutputSchema = z.object({
  reply: z.string().min(4),
  quickReplies: z.array(z.string()).max(4).default([]),
  progressPct: z.number().min(10).max(100),
  isComplete: z.boolean(),
  blueprint: z
    .object({
      archetype: z.string(),
      strength: z.string(),
      weakness: z.string(),
      strategy: z.string(),
      learningPace: z.enum(["gentle", "steady", "intensive"]),
      explanationStyle: z.string(),
      sessionMinutes: z.number().min(15).max(120),
      optimalWindow: z.string(),
      defaultAlarmTime: z.string(),
      struggleAreas: z.array(z.string()).default([]),
      strengths: z.array(z.string()).default([]),
      noteFormat: z.string(),
      goalsSummary: z.string(),
      conversationSummary: z.string(),
    })
    .optional(),
});

const AI_SURVEY_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    reply: { type: "string" },
    quickReplies: { type: "array", items: { type: "string" } },
    progressPct: { type: "number" },
    isComplete: { type: "boolean" },
    blueprint: {
      type: "object",
      properties: {
        archetype: { type: "string" },
        strength: { type: "string" },
        weakness: { type: "string" },
        strategy: { type: "string" },
        learningPace: { type: "string", enum: ["gentle", "steady", "intensive"] },
        explanationStyle: { type: "string" },
        sessionMinutes: { type: "number" },
        optimalWindow: { type: "string" },
        defaultAlarmTime: { type: "string" },
        struggleAreas: { type: "array", items: { type: "string" } },
        strengths: { type: "array", items: { type: "string" } },
        noteFormat: { type: "string" },
        goalsSummary: { type: "string" },
        conversationSummary: { type: "string" },
      },
      required: [
        "archetype",
        "strength",
        "weakness",
        "strategy",
        "learningPace",
        "explanationStyle",
        "sessionMinutes",
        "optimalWindow",
        "defaultAlarmTime",
        "noteFormat",
        "goalsSummary",
        "conversationSummary",
      ],
    },
  },
  required: ["reply", "quickReplies", "progressPct", "isComplete"],
};

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = surveyChatSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { turns, studentCategory, forceFinish } = parsed.data;
  const userTurnCount = turns.filter((t) => t.role === "user").length;
  const isSchool = isSecondaryOrExam(studentCategory);
  const shouldWrapUp = Boolean(forceFinish) || userTurnCount >= 5;

  if (!isAnyAiProviderConfigured()) {
    const fallback = shouldWrapUp
      ? {
          reply:
            "Thank you for sharing! I have captured how you learn best and built your personalized Learner Blueprint.",
          quickReplies: [],
          progressPct: 100,
          isComplete: true,
          blueprint: deriveBlueprintFromTranscript(turns, studentCategory),
        }
      : buildFallbackSurveyStep(turns, studentCategory);
    return NextResponse.json({ ...fallback, provider: "guided" });
  }

  const transcript = turns
    .map((t) => `${t.role === "user" ? "STUDENT" : "PASSAM"}: ${t.content}`)
    .join("\n");

  const systemInstruction = `You are PassAm's warm, insightful academic onboarding coach for Nigerian students.
You are having a short, natural conversation to understand EXACTLY what kind of learner this student is so we can design their custom curricula, analogies, pacing, notes, and study-time alarms.
Student category: ${studentCategory || "university"}.
${isSchool ? "CRITICAL: This student is a Secondary School or External Exam candidate. NEVER mention CGPA or GPA." : "This student is in tertiary education (university/polytechnic/college)."}
Rules:
- Keep each reply warm, human, concise (2–3 sentences), acknowledging what the student just shared before asking ONE thoughtful follow-up.
- Cover: academic goals, how concepts click best (analogies/visuals/worked examples/drills), preferred learning pace (gentle/steady/intensive & session minutes), biggest study struggles/distractions, preferred note format, and best daily study time / alarm time.
- Provide 3–4 short tap-to-send quickReplies matching your question so mobile students can reply effortlessly (or empty array if complete).
- ${shouldWrapUp ? "MUST set isComplete=true, progressPct=100, and return a complete, deeply tailored `blueprint` object using HH:MM 24-hour format for defaultAlarmTime (e.g. '19:00')." : "If we already have goals, pace, style, struggles, and study time, you may set isComplete=true with blueprint; otherwise set isComplete=false."}`;

  try {
    const { data, provider } = await generateInteractionJson({
      schema: aiSurveyOutputSchema,
      jsonSchema: AI_SURVEY_JSON_SCHEMA,
      systemInstruction,
      input: `Conversation so far (${userTurnCount} student replies):\n${transcript}\n\nProduce the next turn JSON.`,
      thinkingLevel: "low",
    });

    let finalBlueprint: SurveyProfile | undefined = data.blueprint
      ? {
          ...data.blueprint,
          updatedAt: new Date().toISOString(),
        }
      : undefined;

    if ((data.isComplete || shouldWrapUp) && !finalBlueprint) {
      finalBlueprint = deriveBlueprintFromTranscript(turns, studentCategory);
    }

    return NextResponse.json({
      reply: data.reply,
      quickReplies: data.isComplete || shouldWrapUp ? [] : data.quickReplies,
      progressPct: data.isComplete || shouldWrapUp ? 100 : data.progressPct,
      isComplete: data.isComplete || shouldWrapUp,
      ...(finalBlueprint ? { blueprint: finalBlueprint } : {}),
      provider,
    });
  } catch {
    const fallback = shouldWrapUp
      ? {
          reply:
            "Thank you for sharing! I have captured how you learn best and built your personalized Learner Blueprint.",
          quickReplies: [],
          progressPct: 100,
          isComplete: true,
          blueprint: deriveBlueprintFromTranscript(turns, studentCategory),
        }
      : buildFallbackSurveyStep(turns, studentCategory);
    return NextResponse.json({ ...fallback, provider: "guided" });
  }
}
