import { GoogleGenAI } from "@google/genai";
import { createGroq } from "@ai-sdk/groq";
import { generateObject, generateText } from "ai";
import type { z } from "zod";

const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-helium";
const DEFAULT_GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

let cachedClient: GoogleGenAI | null = null;

function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATION_API_KEY || "";
  return key.trim() ? key.trim() : null;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return cachedClient;
}

function getGroqModel() {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  return createGroq({ apiKey })(DEFAULT_GROQ_MODEL);
}

export function isAnyAiProviderConfigured(): boolean {
  return Boolean(getGeminiApiKey() || process.env.GROQ_API_KEY?.trim());
}

/**
 * Generates plain text using the @google/genai Interactions API (`gemini-helium`),
 * falling back to Groq if Gemini is unavailable or not configured.
 */
export async function generateInteractionText(params: {
  systemInstruction?: string;
  input: string;
  thinkingLevel?: "minimal" | "low" | "medium";
}): Promise<{ text: string; provider: "gemini" | "groq" }> {
  const ai = getGeminiClient();
  let lastError: unknown = null;

  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: DEFAULT_GEMINI_MODEL,
        input: params.input,
        ...(params.systemInstruction ? { system_instruction: params.systemInstruction } : {}),
        ...(params.thinkingLevel
          ? { generation_config: { thinking_level: params.thinkingLevel } }
          : {}),
        store: false,
      });
      const text = interaction.output_text?.trim() ?? "";
      if (text) {
        return { text, provider: "gemini" };
      }
      lastError = new Error("Gemini returned an empty response.");
    } catch (err) {
      lastError = err;
      console.warn("[InteractionsAI] Gemini call failed, attempting fallback:", err);
    }
  }

  const groq = getGroqModel();
  if (groq) {
    try {
      const result = await generateText({
        model: groq,
        ...(params.systemInstruction ? { system: params.systemInstruction } : {}),
        prompt: params.input,
      });
      return { text: result.text.trim(), provider: "groq" };
    } catch (err) {
      lastError = err;
      console.warn("[InteractionsAI] Groq fallback failed:", err);
    }
  }

  throw lastError ?? new Error("No AI provider key is configured on the server.");
}

/**
 * Generates structured JSON validated by Zod using the @google/genai Interactions API
 * `response_format` schema, falling back to Groq if Gemini is unavailable.
 */
export async function generateInteractionJson<TSchema extends z.ZodTypeAny>(params: {
  schema: TSchema;
  jsonSchema: Record<string, unknown>;
  systemInstruction?: string;
  input: string;
  thinkingLevel?: "minimal" | "low" | "medium";
}): Promise<{ data: z.infer<TSchema>; provider: "gemini" | "groq" }> {
  const ai = getGeminiClient();
  let lastError: unknown = null;

  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: DEFAULT_GEMINI_MODEL,
        input: params.input,
        ...(params.systemInstruction ? { system_instruction: params.systemInstruction } : {}),
        ...(params.thinkingLevel
          ? { generation_config: { thinking_level: params.thinkingLevel } }
          : {}),
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: params.jsonSchema,
        },
        store: false,
      });
      const raw = interaction.output_text?.trim() ?? "";
      const parsedJson = JSON.parse(raw);
      const validated = params.schema.parse(parsedJson);
      return { data: validated, provider: "gemini" };
    } catch (err) {
      lastError = err;
      console.warn("[InteractionsAI] Gemini JSON call failed, attempting fallback:", err);
    }
  }

  const groq = getGroqModel();
  if (groq) {
    try {
      const { object } = await generateObject<TSchema, "object", z.output<TSchema>>({
        model: groq,
        schema: params.schema,
        ...(params.systemInstruction ? { system: params.systemInstruction } : {}),
        prompt: params.input,
      });
      return { data: object, provider: "groq" };
    } catch (err) {
      lastError = err;
      console.warn("[InteractionsAI] Groq JSON fallback failed:", err);
    }
  }

  throw lastError ?? new Error("No AI provider key is configured on the server.");
}
