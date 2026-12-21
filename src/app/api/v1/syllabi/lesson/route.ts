import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { generateInteractionJson, isAnyAiProviderConfigured } from "@/lib/ai/interactions";
import {
  buildFallbackTopicLesson,
  paceDisplayLabel,
  paceToMinutes,
} from "@/lib/curriculum/generators";
import type { TopicLessonPayload } from "@/types/database";

const lessonSchema = z.object({
  course_title: z.string().trim().min(2).max(160),
  topic_title: z.string().trim().min(2).max(200),
  subtopics: z.array(z.string()).max(10).default([]),
  learning_pace: z.enum(["gentle", "steady", "intensive"]).optional().default("steady"),
  explanation_style: z.string().max(300).optional().default(""),
  academic_level: z.string().max(80).optional().default(""),
});

const aiLessonSchema = z.object({
  summary: z.string().min(10),
  coreExplanation: z.string().min(20),
  subtopicAnalogies: z
    .array(
      z.object({
        subtopic: z.string(),
        explanation: z.string(),
        analogy: z.string(),
        keyTakeaway: z.string(),
      })
    )
    .min(1),
  workedExample: z.object({
    prompt: z.string(),
    steps: z.array(z.string()).min(2),
    solution: z.string(),
  }),
  keyTakeaways: z.array(z.string()).min(2).max(6),
});

const AI_LESSON_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    summary: { type: "string" },
    coreExplanation: { type: "string" },
    subtopicAnalogies: {
      type: "array",
      items: {
        type: "object",
        properties: {
          subtopic: { type: "string" },
          explanation: { type: "string" },
          analogy: { type: "string" },
          keyTakeaway: { type: "string" },
        },
        required: ["subtopic", "explanation", "analogy", "keyTakeaway"],
      },
    },
    workedExample: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        steps: { type: "array", items: { type: "string" } },
        solution: { type: "string" },
      },
      required: ["prompt", "steps", "solution"],
    },
    keyTakeaways: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "coreExplanation", "subtopicAnalogies", "workedExample", "keyTakeaways"],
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

  const parsed = lessonSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { course_title, topic_title, subtopics, learning_pace, explanation_style, academic_level } =
    parsed.data;

  if (!isAnyAiProviderConfigured()) {
    const lesson = buildFallbackTopicLesson({
      courseTitle: course_title,
      topicTitle: topic_title,
      subtopics,
      learningPace: learning_pace,
    });
    return NextResponse.json({ lesson, provider: "guided" });
  }

  const effectiveSubtopics =
    subtopics.length > 0
      ? subtopics
      : [`Core meaning of ${topic_title}`, `Key mechanism`, `Exam applications`];

  try {
    const { data, provider } = await generateInteractionJson({
      schema: aiLessonSchema,
      jsonSchema: AI_LESSON_JSON_SCHEMA,
      systemInstruction: `You are PassAm's master Nigerian educator.
Teach this curriculum topic clearly, warmly, and thoroughly at a ${paceDisplayLabel(learning_pace)}.
Style preference: ${explanation_style || "relatable everyday Nigerian analogies before formal definitions"}.
Level: ${academic_level || "Standard"}.
CRITICAL REQUIREMENT: Produce one dedicated item inside subtopicAnalogies for EVERY subtopic listed. Every analogy must be vivid, accurate, and grounded in everyday relatable Nigerian life (market, transport, generator, football, cooking, school, phone data, etc.) so the student instantly grasps it.`,
      input: `Course: ${course_title}\nTopic: ${topic_title}\nSubtopics to cover with analogies:\n${effectiveSubtopics.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
      thinkingLevel: "low",
    });

    const lesson: TopicLessonPayload = {
      ...data,
      paceLabel: paceDisplayLabel(learning_pace),
      estimatedMinutes: paceToMinutes(learning_pace),
      generatedAt: new Date().toISOString(),
    };

    return NextResponse.json({ lesson, provider });
  } catch {
    const lesson = buildFallbackTopicLesson({
      courseTitle: course_title,
      topicTitle: topic_title,
      subtopics,
      learningPace: learning_pace,
    });
    return NextResponse.json({ lesson, provider: "guided" });
  }
}
