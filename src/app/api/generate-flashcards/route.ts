import { z } from 'zod';
import { NextResponse } from 'next/server';
import { requireStudentOrDemo } from '@/lib/api/auth';
import { checkRateLimit, getClientRateKey } from '@/lib/api/rate-limit';
import { enforceDailyAiQuota } from '@/lib/ai/guardrails';
import { generateStructuredWithFallback } from '@/lib/ai/provider';

// Define the schema for the flashcards
const flashcardSchema = z.object({
  cards: z.array(
    z.object({
      front: z.string().describe("A concise academic question, concept term, or problem statement for the front page"),
      back: z.string().describe("The thorough, precise answer, proof, or definition on the back page with short memory aid details"),
    })
  ).describe("A list of highly relevant, high-quality study cards."),
});

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { supabase, user } = auth.session;
  const rate = checkRateLimit(getClientRateKey(req, user?.id ?? null, "api-generate-flashcards"), 10, 60_000);
  if (!rate.allowed) return rate.response;

  const quota = await enforceDailyAiQuota(supabase, user?.id ?? null);
  if (!quota.ok) return quota.response;

  try {
    const { topic, count } = await req.json();

    if (!topic || typeof topic !== "string" || !topic.trim()) {
      return NextResponse.json({ error: "Topic is required" }, { status: 400 });
    }

    const cleanTopic = topic.trim().slice(0, 200);
    const cardCount = Math.min(Math.max(parseInt(count) || 5, 5), 20);
    const classLevel =
      typeof user?.user_metadata?.class_level === "string" ? user.user_metadata.class_level : "";
    const targetExam =
      typeof user?.user_metadata?.target_exam === "string" ? user.user_metadata.target_exam : "";
    const learnerContext =
      user?.user_metadata?.track === "exam_prep"
        ? `a Nigerian secondary school or exam-prep learner${classLevel ? ` at ${classLevel}` : ""}${targetExam ? ` preparing for ${targetExam}` : ""}. Keep explanations clear and age-appropriate.`
        : "a Nigerian university or tertiary student";

    // Generate with Gemini primary and Groq fallback
    const { object } = await generateStructuredWithFallback({
      schema: flashcardSchema,
      prompt: `You are an expert Nigerian educator creating an active recall flashcard study deck for ${learnerContext}.
      Generate a set of EXACTLY ${cardCount} flashcards for the following topic: "${cleanTopic}".
      Each flashcard front must contain a clear question or conceptual challenge.
      Each flashcard back must contain a clear educational answer with the key definitions, methods, or details needed to master the topic.`,
    });

    return NextResponse.json({ flashcards: object.cards });
  } catch (error) {
    console.error("Flashcard Generation Error:", error);
    return NextResponse.json({ error: "Failed to generate flashcards" }, { status: 500 });
  }
}
