import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { generateInteractionJson, isAnyAiProviderConfigured } from "@/lib/ai/interactions";
import { buildFallbackVerificationQuiz } from "@/lib/curriculum/generators";
import type { TopicVerificationQuestion } from "@/types/database";

const verifyQuizSchema = z.object({
  course_title: z.string().trim().min(2).max(160),
  topic_title: z.string().trim().min(2).max(200),
  subtopics: z.array(z.string()).max(10).default([]),
  lesson_summary: z.string().max(1500).optional().default(""),
  academic_level: z.string().max(80).optional().default(""),
});

const aiQuizSchema = z.object({
  questions: z
    .array(
      z.object({
        subtopic: z.string(),
        prompt: z.string().min(8),
        options: z.array(z.string()).length(4),
        correctIndex: z.number().int().min(0).max(3),
        explanation: z.string().min(6),
      })
    )
    .length(5),
});

const AI_QUIZ_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          subtopic: { type: "string" },
          prompt: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          correctIndex: { type: "integer" },
          explanation: { type: "string" },
        },
        required: ["subtopic", "prompt", "options", "correctIndex", "explanation"],
      },
    },
  },
  required: ["questions"],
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

  const parsed = verifyQuizSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { course_title, topic_title, subtopics, lesson_summary, academic_level } = parsed.data;

  if (!isAnyAiProviderConfigured()) {
    const questions = buildFallbackVerificationQuiz({ topicTitle: topic_title, subtopics });
    return NextResponse.json({ questions, passMarkPct: 70, provider: "guided" });
  }

  try {
    const { data, provider } = await generateInteractionJson({
      schema: aiQuizSchema,
      jsonSchema: AI_QUIZ_JSON_SCHEMA,
      systemInstruction: `You are a Nigerian examiner crafting a strict 5-question topic verification quiz to confirm a student truly understood the topic before marking it complete.
Every question MUST have exactly 4 plausible options, one unambiguously correct answer (correctIndex 0–3), a matching subtopic name, and a crisp teaching explanation.`,
      input: `Course: ${course_title}\nTopic: ${topic_title}\nLevel: ${academic_level || "Standard"}\nSubtopics: ${subtopics.join(", ") || topic_title}\nLesson context: ${lesson_summary || "Test core understanding and application."}\nGenerate exactly 5 multiple-choice questions.`,
      thinkingLevel: "low",
    });

    const questions: TopicVerificationQuestion[] = data.questions.map((q, idx) => ({
      id: `vq-${idx + 1}`,
      ...q,
    }));

    return NextResponse.json({ questions, passMarkPct: 70, provider });
  } catch {
    const questions = buildFallbackVerificationQuiz({ topicTitle: topic_title, subtopics });
    return NextResponse.json({ questions, passMarkPct: 70, provider: "guided" });
  }
}
