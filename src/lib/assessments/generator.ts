import { z } from "zod";
import { generateStructuredWithFallback } from "@/lib/ai/provider";
import { computeBlueprintCounts } from "./blueprints";
import type {
  AssessmentExperienceMode,
  QuestionDifficulty,
  QuestionType,
  StudentCategory,
} from "@/types/database";

export interface GeneratedAdaptiveQuestion {
  id: string;
  position: number;
  topic_title: string;
  type: QuestionType;
  difficulty: QuestionDifficulty;
  prompt: string;
  options: string[];
  hint: string;
  correct_option: number | null;
  sample_answer: string | null;
  rubric_points: string[];
  explanation: string;
}

export interface GeneratedAdaptiveAssessment {
  title: string;
  mode: AssessmentExperienceMode;
  sourceLabel: "AI-Generated Practice";
  durationSeconds: number | null;
  questions: GeneratedAdaptiveQuestion[];
  provider: string;
}

const aiAssessmentSchema = z.object({
  title: z.string(),
  questions: z
    .array(
      z.object({
        topic_title: z.string(),
        type: z.enum(["objective", "theory"]),
        difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
        prompt: z.string(),
        options: z.array(z.string()).max(5).default([]),
        hint: z.string().default(""),
        correct_option: z.number().int().min(0).max(4).nullable().optional(),
        sample_answer: z.string().nullable().optional(),
        rubric_points: z.array(z.string()).max(5).default([]),
        explanation: z.string(),
      })
    )
    .min(1),
});

export async function generateAdaptiveAssessment(params: {
  mode: AssessmentExperienceMode;
  courseTitle: string;
  topicTitles: string[];
  studentCategory: StudentCategory;
  questionCount: number;
  objectivePct: number;
  durationMinutes?: number;
  difficulty: "adaptive" | QuestionDifficulty;
  targetExam?: string;
}): Promise<GeneratedAdaptiveAssessment> {
  const topics = params.topicTitles.slice(0, 12);
  const effectiveObjectivePct =
    params.mode === "diagnostic" ? 100 : params.objectivePct;
  const { objectiveCount, theoryCount } = computeBlueprintCounts(
    params.questionCount,
    effectiveObjectivePct
  );

  const modeRules =
    params.mode === "diagnostic"
      ? `Create a baseline Diagnostic Test spanning these topics with progressive easy, medium, and hard objective questions so weak topics surface clearly.`
      : params.mode === "practice"
        ? `Create an Adaptive Practice set at "${params.difficulty}" difficulty with helpful non-spoiler hints and step-by-step explanations.`
        : `Create an Examination Simulation for ${params.studentCategory.replace(/_/g, " ")}${params.targetExam ? ` (${params.targetExam})` : ""} with ${objectiveCount} objective and ${theoryCount} theory/essay questions. For theory questions, include concise rubric_points for marking.`;

  const prompt = `You are a Nigerian academic assessment designer creating original "AI-Generated Practice" items (never claim these are official past exam papers).
Course / Subject: ${params.courseTitle}
Syllabus Topics Boundary (stay strictly inside these topics): ${topics.join(" | ")}
Student Category: ${params.studentCategory}
${modeRules}
Total Questions: ${objectiveCount + theoryCount} (${objectiveCount} objective, ${theoryCount} theory).
For every objective question, provide 4 plausible options (A-D) and correct_option index 0..3.
For every theory question, provide empty options [], correct_option: null, a concise sample_answer, and 2-3 rubric_points.`;

  const { object, provider } = await generateStructuredWithFallback({
    schema: aiAssessmentSchema,
    prompt,
  });

  const questions: GeneratedAdaptiveQuestion[] = object.questions.map((q, idx) => {
    const matchedTopic =
      topics.find((t) =>
        t.toLowerCase().includes(q.topic_title.toLowerCase()) ||
        q.topic_title.toLowerCase().includes(t.toLowerCase())
      ) ?? topics[idx % topics.length];

    return {
      id: crypto.randomUUID(),
      position: idx,
      topic_title: matchedTopic || q.topic_title,
      type: q.type,
      difficulty: q.difficulty,
      prompt: q.prompt,
      options:
        q.type === "objective"
          ? q.options.length >= 2
            ? q.options
            : ["Option A", "Option B", "Option C", "Option D"]
          : [],
      hint: q.hint || "",
      correct_option:
        q.type === "objective"
          ? typeof q.correct_option === "number"
            ? q.correct_option
            : 0
          : null,
      sample_answer: q.type === "theory" ? q.sample_answer || q.explanation : null,
      rubric_points: q.type === "theory" ? q.rubric_points : [],
      explanation: q.explanation,
    };
  });

  const durationSeconds =
    params.mode === "exam"
      ? (params.durationMinutes ?? Math.max(15, questions.length * 2)) * 60
      : null;

  return {
    title: object.title || `${params.courseTitle} — ${params.mode.toUpperCase()}`,
    mode: params.mode,
    sourceLabel: "AI-Generated Practice",
    durationSeconds,
    questions,
    provider,
  };
}
