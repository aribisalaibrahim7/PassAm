import { createGroq } from "@ai-sdk/groq";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateObject, streamText } from "ai";
import type { z } from "zod";

export type AIProviderName = "groq" | "gemini";

export interface TutorMessage {
  role: "user" | "assistant";
  content: string;
}

export interface StreamTutorInput {
  system: string;
  messages: TutorMessage[];
  temperature?: number;
  onFinish?: (info: { text: string; provider: AIProviderName }) => Promise<void> | void;
}

function getGroqModel() {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  const modelId = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
  return createGroq({ apiKey: key })(modelId);
}

function getGeminiModel() {
  const key = process.env.GOOGLE_GENERATION_API_KEY || process.env.GEMINI_API_KEY;
  if (!key) return null;
  const modelId = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  return createGoogleGenerativeAI({ apiKey: key })(modelId);
}

function getProviderOrder(): AIProviderName[] {
  const primary = process.env.AI_PRIMARY_PROVIDER === "gemini" ? "gemini" : "groq";
  return primary === "gemini" ? ["gemini", "groq"] : ["groq", "gemini"];
}

/**
 * Streams a tutor reply using the configured primary AI provider,
 * falling back automatically to the secondary provider if initialization fails.
 */
export async function streamTutorWithFallback(input: StreamTutorInput) {
  const order = getProviderOrder();
  let lastError: unknown = null;

  for (const providerName of order) {
    const model = providerName === "groq" ? getGroqModel() : getGeminiModel();
    if (!model) continue;

    try {
      const result = streamText({
        model,
        system: input.system,
        messages: input.messages,
        temperature: input.temperature ?? 0.7,
        onFinish: async ({ text }) => {
          if (input.onFinish) {
            await input.onFinish({ text, provider: providerName });
          }
        },
      });

      return { result, provider: providerName };
    } catch (err) {
      lastError = err;
      console.warn(`[AIProvider] ${providerName} stream failed, trying fallback...`, err);
    }
  }

  throw lastError ?? new Error("No AI provider API key is configured.");
}

/**
 * Generates Zod-validated structured JSON using Gemini first (best schema adherence),
 * falling back to Groq if Gemini is unavailable or errors.
 */
export async function generateStructuredWithFallback<TSchema extends z.ZodTypeAny>(params: {
  schema: TSchema;
  prompt: string;
}): Promise<{ object: z.infer<TSchema>; provider: AIProviderName }> {
  const order: AIProviderName[] = ["gemini", "groq"];
  let lastError: unknown = null;

  for (const providerName of order) {
    const model = providerName === "gemini" ? getGeminiModel() : getGroqModel();
    if (!model) continue;

    try {
      const { object } = await generateObject<TSchema, "object", z.output<TSchema>>({
        model,
        schema: params.schema,
        prompt: params.prompt,
      });
      return { object, provider: providerName };
    } catch (err) {
      lastError = err;
      console.warn(`[AIProvider] ${providerName} generateObject failed, trying fallback...`, err);
    }
  }

  throw lastError ?? new Error("No AI provider API key is configured.");
}
