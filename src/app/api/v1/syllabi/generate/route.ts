import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import { generateInteractionJson, isAnyAiProviderConfigured } from "@/lib/ai/interactions";
import { buildFallbackCurriculum, paceDisplayLabel } from "@/lib/curriculum/generators";
import type { SyllabusDocumentRecord } from "@/types/database";

const generateSyllabusSchema = z.object({
  course_code: z.string().max(40).optional().default(""),
  course_title: z.string().trim().min(2).max(160),
  academic_level: z.string().max(80).optional().default(""),
  goals: z.string().max(500).optional().default(""),
  learning_pace: z.enum(["gentle", "steady", "intensive"]).optional().default("steady"),
  explanation_style: z.string().max(300).optional().default(""),
  student_category: z
    .enum(["university", "secondary", "external_exam", "polytechnic", "college_of_education"])
    .optional(),
});

const aiCurriculumSchema = z.object({
  course_code: z.string().default(""),
  course_title: z.string().min(2),
  summary_note: z.string().default(""),
  topics: z
    .array(
      z.object({
        title: z.string().min(2),
        subtopics: z.array(z.string().min(2)).min(2).max(6),
        learning_objectives: z.array(z.string().min(2)).min(1).max(4),
      })
    )
    .min(4)
    .max(10),
});

const AI_CURRICULUM_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    course_code: { type: "string" },
    course_title: { type: "string" },
    summary_note: { type: "string" },
    topics: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          subtopics: { type: "array", items: { type: "string" } },
          learning_objectives: { type: "array", items: { type: "string" } },
        },
        required: ["title", "subtopics", "learning_objectives"],
      },
    },
  },
  required: ["course_title", "topics"],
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

  const parsed = generateSyllabusSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const {
    course_code,
    course_title,
    academic_level,
    goals,
    learning_pace,
    explanation_style,
    student_category,
  } = parsed.data;

  const targetTopicsCount =
    learning_pace === "gentle" ? "5–6 bite-sized modules" : learning_pace === "intensive" ? "7–8 deep modules" : "6 well-balanced modules";

  let doc: SyllabusDocumentRecord;

  if (!isAnyAiProviderConfigured()) {
    doc = buildFallbackCurriculum({
      courseCode: course_code,
      courseTitle: course_title,
      academicLevel: academic_level,
      learningPace: learning_pace,
      explanationStyle: explanation_style,
      goals,
    });
  } else {
    try {
      const { data } = await generateInteractionJson({
        schema: aiCurriculumSchema,
        jsonSchema: AI_CURRICULUM_JSON_SCHEMA,
        systemInstruction: `You are a senior Nigerian curriculum designer (NUC/NBTE/NCCE/WAEC/NECO/JAMB standards).
Build a complete, accurate, logical progression of topics for the requested course/subject.
Pace: ${paceDisplayLabel(learning_pace)} (${targetTopicsCount}).
Preferred learning style: ${explanation_style || "clear real-life analogies and worked examples"}.
Student category: ${student_category || "university"}.
Level: ${academic_level || "Standard"}.
Each topic MUST have 3–5 concrete subtopics ordered from foundational to exam-ready, plus 1–3 measurable learning objectives.`,
        input: `Course Code: ${course_code || "Auto"}\nCourse/Subject: ${course_title}\nLevel: ${academic_level || "Not specified"}\nStudent goals: ${goals || "Master the entire course and pass exams strongly."}`,
        thinkingLevel: "low",
      });

      const now = new Date().toISOString();
      const syllabusId = `syl-${crypto.randomUUID()}`;
      doc = {
        id: syllabusId,
        institution_id: null,
        academic_level,
        course_code: course_code || data.course_code || "",
        course_title: data.course_title || course_title,
        source_type: "generated",
        original_filename: "",
        raw_text: data.summary_note || `Generated curriculum for ${course_title}`,
        extraction_confidence: 0.96,
        extraction_warnings: [],
        approval_status: "approved",
        version: 1,
        created_at: now,
        updated_at: now,
        topics: data.topics.map((t, idx) => ({
          id: crypto.randomUUID(),
          syllabus_id: syllabusId,
          parent_topic_id: null,
          title: t.title,
          subtopics: t.subtopics,
          learning_objectives: t.learning_objectives,
          prerequisite_topic_ids: [],
          position: idx,
          confidence: 0.96,
          needs_review: false,
          is_completed: false,
        })),
      };
    } catch {
      doc = buildFallbackCurriculum({
        courseCode: course_code,
        courseTitle: course_title,
        academicLevel: academic_level,
        learningPace: learning_pace,
        explanationStyle: explanation_style,
        goals,
      });
    }
  }

  // Persist to Supabase if authenticated non-demo user & table is migrated
  if (!auth.session.isDemo && auth.session.user) {
    try {
      const { data: insertedDoc } = await auth.session.supabase
        .from("syllabus_documents")
        .insert({
          id: doc.id,
          user_id: auth.session.user.id,
          academic_level: doc.academic_level,
          course_code: doc.course_code,
          course_title: doc.course_title,
          source_type: "paste",
          original_filename: "ai-generated",
          raw_text: doc.raw_text,
          extraction_confidence: doc.extraction_confidence,
          extraction_warnings: doc.extraction_warnings,
          approval_status: "approved",
          version: 1,
        })
        .select("id")
        .maybeSingle();

      if (insertedDoc && doc.topics && doc.topics.length > 0) {
        await auth.session.supabase.from("syllabus_topics").insert(
          doc.topics.map((t) => ({
            id: t.id,
            syllabus_id: insertedDoc.id,
            title: t.title,
            subtopics: t.subtopics,
            learning_objectives: t.learning_objectives,
            prerequisite_topic_ids: [],
            position: t.position,
            confidence: t.confidence,
            needs_review: false,
            is_completed: false,
          }))
        );
      }
    } catch {
      // Returned doc is still cached locally by the client even if migration is pending
    }
  }

  return NextResponse.json({ syllabus: doc });
}
