import { z } from 'zod';
import { NextResponse } from 'next/server';
import { requireStudentOrDemo } from '@/lib/api/auth';
import { checkRateLimit, getClientRateKey } from '@/lib/api/rate-limit';
import { enforceDailyAiQuota } from '@/lib/ai/guardrails';
import { generateStructuredWithFallback } from '@/lib/ai/provider';

// Define the mixed question schema supporting both objective (multiple-choice) and theory (short-answer) formats
// Allow nullable/empty options for theory questions so Gemini never triggers a min(2) validation failure
const examSchema = z.object({
  title: z.string().describe("Descriptive title of the assessment"),
  questions: z.array(
    z.object({
      q: z.string().describe("The question prompt, scenario, or analytical challenge"),
      type: z.enum(["objective", "theory"]).describe("Whether this is a multiple-choice ('objective') or short-answer text ('theory') question"),
      options: z.array(z.string()).max(5).nullable().optional().describe("For objective questions, provide 4 relevant choices. Leave null or omit for theory questions."),
      answer: z.number().nullable().optional().describe("For objective questions, provide the 0-indexed correct option matching the choices array. Leave null or omit for theory questions."),
      sampleAnswer: z.string().nullable().optional().describe("For theory questions, provide a clear model short answer to assist with student self-grading. Leave null or omit for objective questions."),
      explanation: z.string().describe("A deep educational explanation detailing why the correct answer is right and providing guidance for mastering the topic."),
    })
  ).describe("A list of highly relevant, academic questions matching the format guidelines."),
});

const ALLOWED_TYPES = new Set(["Quiz", "Test", "Exam"]);

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;
  const rate = checkRateLimit(getClientRateKey(req, user?.id ?? null, "api-generate-exam"), 10, 60_000);
  if (!rate.allowed) return rate.response;

  const quota = await enforceDailyAiQuota(supabase, user?.id ?? null);
  if (!quota.ok) return quota.response;

  try {
    const { topic, type, count } = await req.json();

    if (!topic || typeof topic !== "string" || !topic.trim()) {
      return NextResponse.json({ error: "Topic is required" }, { status: 400 });
    }

    if (!ALLOWED_TYPES.has(type)) {
      return NextResponse.json({ error: "Invalid assessment type" }, { status: 400 });
    }

    const cleanTopic = topic.trim().slice(0, 200);

    // Determine target question counts matching the user's instructions
    let questionCount = 5;
    if (type === "Quiz") {
      questionCount = Math.min(Math.max(parseInt(count) || 5, 5), 20);
    } else if (type === "Test") {
      questionCount = Math.min(Math.max(parseInt(count) || 5, 5), 10);
    } else if (type === "Exam") {
      questionCount = Math.min(Math.max(parseInt(count) || 20, 20), 60);
    }

    // Determine specific prompt instructions based on the assessment type
    let promptInstructions = "";
    if (type === "Quiz") {
      promptInstructions = `Generate exactly ${questionCount} multiple-choice ('objective') questions for the following topic: "${cleanTopic}". All questions must have type 'objective', a filled 4-item options list, and a precise 0-indexed answer.`;
    } else if (type === "Test") {
      promptInstructions = `Generate exactly ${questionCount} short-answer/written ('theory') questions for the following topic: "${cleanTopic}". All questions must have type 'theory', a detailed sampleAnswer block, and null/omitted options and answer fields.`;
    } else if (type === "Exam") {
      const theoryCount = Math.round(questionCount * 0.4);
      const objectiveCount = questionCount - theoryCount;
      promptInstructions = `Generate exactly ${questionCount} mixed questions for the following topic: "${cleanTopic}".
      Exactly ${objectiveCount} questions must be multiple-choice ('objective') and ${theoryCount} questions must be short-answer/written ('theory') representing a 40% theory and 60% objective split.`;
    }

    const classLevel =
      typeof user?.user_metadata?.class_level === "string" ? user.user_metadata.class_level : "";
    const targetExam =
      typeof user?.user_metadata?.target_exam === "string" ? user.user_metadata.target_exam : "";
    const learnerContext =
      user?.user_metadata?.track === "exam_prep"
        ? `a Nigerian secondary school or exam-prep learner${classLevel ? ` at ${classLevel}` : ""}${targetExam ? ` preparing for ${targetExam}` : ""}. Use age-appropriate language and align examples to the learner's level.`
        : "a Nigerian university or tertiary student";

    // Generate with Gemini primary and Groq fallback
    const { object } = await generateStructuredWithFallback({
      schema: examSchema,
      prompt: `You are an expert Nigerian educator creating a high-fidelity ${type} assessment for ${learnerContext}.
      ${promptInstructions}
      Ensure all questions are accurate, appropriately challenging, and follow the exact type parameters and schemas.`,
    });

    // Normalize optional/nullable fields cleanly for the client
    const normalizedExam = {
      title: object.title,
      questions: object.questions.map((q) =>
        q.type === "objective"
          ? {
              q: q.q,
              type: "objective" as const,
              options: q.options && q.options.length >= 2 ? q.options : ["Option A", "Option B"],
              answer: typeof q.answer === "number" ? q.answer : 0,
              explanation: q.explanation,
            }
          : {
              q: q.q,
              type: "theory" as const,
              sampleAnswer: q.sampleAnswer ?? "Review the key explanation below.",
              explanation: q.explanation,
            }
      ),
    };

    return NextResponse.json({ exam: normalizedExam });
  } catch (error) {
    console.error("Exam Generation Error:", error);
    return NextResponse.json({ error: "Failed to generate exam questions" }, { status: 500 });
  }
}
