import { z } from "zod";
import { generateStructuredWithFallback } from "@/lib/ai/provider";

export interface ExtractedTopicDraft {
  title: string;
  subtopics: string[];
  learning_objectives: string[];
  confidence: number;
  needs_review: boolean;
}

export interface ExtractedSyllabusDraft {
  course_code: string;
  course_title: string;
  extraction_confidence: number;
  warnings: string[];
  topics: ExtractedTopicDraft[];
  extraction_source: "deterministic" | "ai_assisted";
}

const aiSyllabusSchema = z.object({
  course_code: z.string().max(40).default(""),
  course_title: z.string().max(200).default(""),
  warnings: z.array(z.string()).max(6).default([]),
  topics: z
    .array(
      z.object({
        title: z.string().min(2).max(180),
        subtopics: z.array(z.string().min(1).max(180)).max(15).default([]),
        learning_objectives: z.array(z.string().min(1).max(240)).max(8).default([]),
        needs_review: z.boolean().default(false),
      })
    )
    .min(1)
    .max(60),
});

const COURSE_CODE_REGEX = /\b([A-Z]{2,5}\s*-?\s*\d{3}[A-Z]?)\b/;

function cleanLine(raw: string): string {
  return raw.replace(/\r/g, "").replace(/\t/g, " ").replace(/\s+/g, " ").trim();
}

function isModuleOrTopicHeading(line: string): boolean {
  return (
    /^(?:week|module|unit|topic|chapter|part|theme|section)\s+\d+/i.test(line) ||
    /^\d+(?:\.\d+)?[).:-]\s+\S+/.test(line) ||
    /^[IVXLCDM]+[).:-]\s+\S+/i.test(line)
  );
}

function stripHeadingPrefix(line: string): string {
  return line
    .replace(/^(?:week|module|unit|topic|chapter|part|theme|section)\s+\d+(?:\s*[-–:]\s*\d+)?\s*[:.-]?\s*/i, "")
    .replace(/^\d+(?:\.\d+)?[).:-]\s+/, "")
    .replace(/^[IVXLCDM]+[).:-]\s+/i, "")
    .trim();
}

function isBulletLine(line: string): boolean {
  return /^[-•*–]\s+/.test(line) || /^\([a-z0-9]+\)\s+/i.test(line);
}

function stripBulletPrefix(line: string): string {
  return line
    .replace(/^[-•*–]\s+/, "")
    .replace(/^\([a-z0-9]+\)\s+/i, "")
    .trim();
}

/**
 * Deterministic outline parser that converts pasted/extracted syllabus text
 * into structured topics without ever inventing content absent from the input.
 */
export function extractSyllabusDeterministically(params: {
  rawText: string;
  fallbackCourseTitle?: string;
  fallbackCourseCode?: string;
}): ExtractedSyllabusDraft {
  const lines = params.rawText
    .split(/\n+/)
    .map(cleanLine)
    .filter((l) => l.length > 0);

  const warnings: string[] = [];
  let detectedCode = params.fallbackCourseCode?.trim() || "";
  let detectedTitle = params.fallbackCourseTitle?.trim() || "";

  for (const line of lines.slice(0, 6)) {
    const codeMatch = line.match(COURSE_CODE_REGEX);
    if (codeMatch && !detectedCode) {
      detectedCode = codeMatch[1].replace(/\s+/g, " ").toUpperCase();
    }
    if (!detectedTitle && !isModuleOrTopicHeading(line) && !isBulletLine(line) && line.length <= 120) {
      detectedTitle = line.replace(COURSE_CODE_REGEX, "").replace(/^[:\-\s]+/, "").trim() || line;
    }
  }

  const topics: ExtractedTopicDraft[] = [];
  let current: ExtractedTopicDraft | null = null;

  for (const line of lines) {
    // Skip pure metadata header lines
    if (
      /^(course\s*(code|title|outline|description)|credit\s*units?|lecturer|semester|session)\s*:/i.test(
        line
      )
    ) {
      if (/^course\s*title\s*:/i.test(line) && !detectedTitle) {
        detectedTitle = line.split(":").slice(1).join(":").trim();
      }
      if (/^course\s*code\s*:/i.test(line) && !detectedCode) {
        detectedCode = line.split(":").slice(1).join(":").trim().toUpperCase();
      }
      continue;
    }

    if (isModuleOrTopicHeading(line)) {
      const stripped = stripHeadingPrefix(line);
      if (stripped.length >= 2) {
        if (current) topics.push(current);
        current = {
          title: stripped.slice(0, 180),
          subtopics: [],
          learning_objectives: [],
          confidence: 0.9,
          needs_review: stripped.length < 4,
        };
        continue;
      }
    }

    if (isBulletLine(line)) {
      const cleaned = stripBulletPrefix(line);
      if (!cleaned) continue;
      if (!current) {
        current = {
          title: cleaned.slice(0, 160),
          subtopics: [],
          learning_objectives: [],
          confidence: 0.72,
          needs_review: false,
        };
      } else if (/^(explain|define|describe|calculate|analyze|compare|identify|state|list)\b/i.test(cleaned)) {
        current.learning_objectives.push(cleaned.slice(0, 240));
      } else {
        current.subtopics.push(cleaned.slice(0, 180));
      }
      continue;
    }

    // Semicolon or comma separated inline subtopics when under a heading
    if (current && (line.includes(";") || (line.split(",").length >= 3 && line.length < 220))) {
      const parts = line
        .split(/[;,]/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2);
      for (const p of parts.slice(0, 12)) {
        current.subtopics.push(p.slice(0, 180));
      }
      continue;
    }

    // Unlabelled prose line: promote to topic only if it reads like a distinct line item
    if (!current && line.length >= 4 && line.length <= 120) {
      if (
        (detectedTitle && (line === detectedTitle || line.includes(detectedTitle))) ||
        (detectedCode && COURSE_CODE_REGEX.test(line) && line.length < 90)
      ) {
        continue;
      }
      topics.push({
        title: line,
        subtopics: [],
        learning_objectives: [],
        confidence: 0.65,
        needs_review: true,
      });
    } else if (current && line.length <= 160 && current.subtopics.length < 12) {
      current.subtopics.push(line);
    }
  }

  if (current) topics.push(current);

  if (topics.length === 0 && lines.length > 0) {
    // Last deterministic pass: split sentences/clauses from submitted text without fabricating
    const fragments = params.rawText
      .split(/[\n;]+/)
      .map(cleanLine)
      .filter((f) => f.length >= 4 && f !== detectedTitle)
      .slice(0, 12);

    for (const frag of fragments) {
      topics.push({
        title: frag.slice(0, 160),
        subtopics: [],
        learning_objectives: [],
        confidence: 0.55,
        needs_review: true,
      });
    }
    warnings.push(
      "The outline did not have numbered weeks or headings, so lines were grouped tentatively. Please edit and confirm the topic titles."
    );
  }

  if (topics.some((t) => t.needs_review)) {
    warnings.push(
      "Some topics have lower extraction confidence and are flagged for your review."
    );
  }

  const avgConfidence =
    topics.length > 0
      ? Math.round(
          (topics.reduce((acc, t) => acc + t.confidence, 0) / topics.length) * 100
        ) / 100
      : 0.3;

  return {
    course_code: detectedCode,
    course_title: detectedTitle || params.fallbackCourseTitle || "Untitled Course",
    extraction_confidence: avgConfidence,
    warnings,
    topics: topics.slice(0, 80),
    extraction_source: "deterministic",
  };
}

/**
 * Extracts structured syllabus topics deterministically, calling AI only when
 * deterministic parsing finds <= 1 topic or unstructured prose AND AI keys exist.
 */
export async function extractSyllabusStructured(params: {
  rawText: string;
  courseTitle?: string;
  courseCode?: string;
}): Promise<ExtractedSyllabusDraft> {
  const deterministic = extractSyllabusDeterministically({
    rawText: params.rawText,
    fallbackCourseTitle: params.courseTitle,
    fallbackCourseCode: params.courseCode,
  });

  const hasEnoughStructure =
    deterministic.topics.length >= 3 && deterministic.extraction_confidence >= 0.78;
  const hasAiKey = Boolean(
    process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_GENERATION_API_KEY ||
      process.env.GROQ_API_KEY
  );

  if (hasEnoughStructure || !hasAiKey) {
    return deterministic;
  }

  try {
    const prompt = `Extract ONLY the topics, subtopics, and learning objectives explicitly present in the student's uploaded syllabus below.
STRICT RULES:
- Never invent or pad topics not clearly supported by the text.
- If a section is unclear or incomplete, mark needs_review: true and add a brief warning.
- Keep course_code and course_title accurate to the text or fallback.

Fallback Course Code: ${params.courseCode || "Unknown"}
Fallback Course Title: ${params.courseTitle || "Unknown"}

SYLLABUS TEXT:
${params.rawText.slice(0, 14000)}`;

    const { object } = await generateStructuredWithFallback({
      schema: aiSyllabusSchema,
      prompt,
    });

    return {
      course_code: object.course_code || deterministic.course_code,
      course_title: object.course_title || deterministic.course_title,
      extraction_confidence: 0.84,
      warnings: object.warnings.length > 0 ? object.warnings : deterministic.warnings,
      topics: object.topics.map((t) => ({
        title: t.title,
        subtopics: t.subtopics,
        learning_objectives: t.learning_objectives,
        confidence: t.needs_review ? 0.65 : 0.88,
        needs_review: t.needs_review,
      })),
      extraction_source: "ai_assisted",
    };
  } catch {
    return deterministic;
  }
}
