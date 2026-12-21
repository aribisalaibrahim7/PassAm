import { z } from "zod";

export const patchProfileSchema = z.object({
  full_name: z.string().trim().min(1).max(120).optional(),
  track: z.enum(["university", "exam_prep"]).optional(),
  university: z.string().trim().max(160).optional(),
  class_level: z.string().trim().max(60).optional(),
  target_exam: z.string().trim().max(60).optional(),
  gpa_scale: z.enum(["4.0", "5.0"]).optional(),
  current_gpa: z.string().trim().max(10).optional(),
  target_gpa: z.string().trim().max(10).optional(),
  timezone: z.string().trim().min(1).max(60).optional(),
  low_data_mode: z.boolean().optional(),
  academic_goals: z
    .object({
      courseLoad: z.number().int().min(1).max(20),
      studyHours: z.number().int().min(1).max(24),
      focusArea: z.string().trim().min(1).max(80),
    })
    .optional(),
});

export const generateQuizSchema = z.object({
  topic: z.string().trim().min(2).max(200),
  subject_id: z.string().uuid().optional().nullable(),
  topic_id: z.string().uuid().optional().nullable(),
  mode: z.enum(["practice", "exam"]).default("practice"),
  format: z.enum(["Quiz", "Test", "Exam"]).default("Quiz"),
  count: z.number().int().min(3).max(60).default(10),
  save_draft: z.boolean().default(true),
});

export const createQuizSchema = z.object({
  title: z.string().trim().min(2).max(200),
  subject_id: z.string().uuid().optional().nullable(),
  topic_id: z.string().uuid().optional().nullable(),
  mode: z.enum(["practice", "exam"]).default("practice"),
  duration_seconds: z.number().int().min(60).max(14400).optional().nullable(),
  questions: z
    .array(
      z.object({
        type: z.enum(["objective", "theory"]).default("objective"),
        prompt: z.string().trim().min(3).max(2000),
        options: z.array(z.string()).max(6).default([]),
        difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
        correct_option: z.number().int().min(0).max(5).nullable().optional(),
        sample_answer: z.string().max(4000).nullable().optional(),
        explanation: z.string().max(4000).default(""),
      })
    )
    .min(1)
    .max(100),
});

export const attemptAnswerSchema = z.object({
  question_id: z.string().uuid(),
  selected_option: z.number().int().min(0).max(10).nullable().optional(),
  theory_answer: z.string().max(8000).nullable().optional(),
  time_spent_ms: z.number().int().min(0).max(86_400_000).default(0),
});

export const submitAttemptSchema = z.object({
  client_attempt_id: z.string().uuid(),
  quiz_id: z.string().uuid(),
  started_at: z.string().datetime(),
  submitted_at: z.string().datetime(),
  answers: z.array(attemptAnswerSchema).max(200),
});

export const batchAttemptsSchema = z.object({
  attempts: z.array(submitAttemptSchema).min(1).max(20),
});

export const tutorMessageInputSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(24_000),
});

export const tutorRequestSchema = z.object({
  conversation_id: z.string().trim().min(1).max(120).optional(),
  messages: z.array(tutorMessageInputSchema).min(1).max(40),
  subject_id: z.string().uuid().optional().nullable(),
  topic_id: z.string().uuid().optional().nullable(),
  surveyProfile: z
    .object({
      archetype: z.string().max(120).optional(),
      strength: z.string().max(300).optional(),
      weakness: z.string().max(300).optional(),
      strategy: z.string().max(500).optional(),
    })
    .optional()
    .nullable(),
  low_data_mode: z.boolean().optional(),
  syllabus_context: z
    .object({
      course_title: z.string().max(200),
      topics: z.array(z.string().max(180)).max(40).default([]),
      weak_topics: z.array(z.string().max(180)).max(15).default([]),
      student_category: z.string().max(60).optional(),
    })
    .optional()
    .nullable(),
});

export const freeSlotSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startHour: z.number().int().min(0).max(23),
  durationMinutes: z.number().int().min(30).max(240),
});

export const createStudyPlanSchema = z.object({
  title: z.string().trim().min(2).max(160),
  track: z.enum(["university", "exam_prep"]).default("university"),
  exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD"),
  weekly_hours: z.number().min(1).max(60).default(10),
  subject_ids: z.array(z.string().uuid()).max(12).optional(),
  syllabus_ids: z.array(z.string().min(1).max(120)).max(12).optional(),
  free_slots: z.array(freeSlotSchema).max(28).optional(),
});

export const patchStudySessionSchema = z.object({
  status: z.enum(["scheduled", "done", "skipped", "rescheduled"]),
  starts_at: z.string().datetime().optional(),
  ends_at: z.string().datetime().optional(),
});

export const adminPatchUserSchema = z.object({
  role: z.enum(["student", "admin"]).optional(),
  is_active: z.boolean().optional(),
});

export const adminSubjectSchema = z.object({
  slug: z.string().trim().min(2).max(80),
  title: z.string().trim().min(2).max(160),
  track: z.enum(["university", "exam_prep", "both"]).default("both"),
  description: z.string().max(600).default(""),
  position: z.number().int().min(0).max(999).default(0),
  is_published: z.boolean().default(true),
});

export const adminTopicSchema = z.object({
  subject_id: z.string().uuid(),
  slug: z.string().trim().min(2).max(80),
  title: z.string().trim().min(2).max(160),
  position: z.number().int().min(0).max(999).default(0),
});

export const adminResourceSchema = z.object({
  id: z.string().uuid().optional(),
  subject_id: z.string().uuid().optional().nullable(),
  topic_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(200),
  type: z.enum(["note", "pdf", "link"]).default("note"),
  content_md: z.string().max(100_000).optional().nullable(),
  external_url: z.string().url().optional().nullable().or(z.literal("")),
  is_published: z.boolean().default(true),
});

export const adminCsvImportSchema = z.object({
  title: z.string().trim().min(2).max(200),
  subject_id: z.string().uuid().optional().nullable(),
  topic_id: z.string().uuid().optional().nullable(),
  mode: z.enum(["practice", "exam"]).default("practice"),
  duration_seconds: z.number().int().min(60).max(14_400).optional().nullable(),
  publish_immediately: z.boolean().default(false),
  csv_text: z.string().trim().min(5).max(200_000),
});

export const adminPublishQuizSchema = z.object({
  status: z.enum(["draft", "published", "archived"]).default("published"),
  mode: z.enum(["practice", "exam"]).optional(),
  title: z.string().trim().min(2).max(200).optional(),
  duration_seconds: z.number().int().min(60).max(14_400).optional().nullable(),
  create_new_version: z.boolean().default(false),
});

export const studentCategoryEnum = z.enum([
  "university",
  "secondary",
  "external_exam",
  "polytechnic",
  "college_of_education",
]);

export const patchProfileExtendedSchema = patchProfileSchema.extend({
  student_category: studentCategoryEnum.optional(),
  institution_id: z.string().uuid().optional().nullable(),
  programme_id: z.string().uuid().optional().nullable(),
  academic_level: z.string().trim().max(60).optional(),
  semester: z.string().trim().max(60).optional(),
  completed_credits: z.number().min(0).max(500).optional(),
  remaining_credits: z.number().min(0).max(500).optional(),
  target_standing: z.string().trim().max(80).optional(),
  exam_date: z.string().trim().max(20).optional(),
  exam_subjects: z.array(z.string().trim().min(1).max(80)).max(15).optional(),
});

export const submitInstitutionSchema = z.object({
  name: z.string().trim().min(3).max(200),
  short_name: z.string().trim().max(40).default(""),
  category: z.enum([
    "university",
    "polytechnic",
    "college_of_education",
    "nursing_health",
    "secondary",
    "exam_board",
  ]),
  ownership: z.enum(["federal", "state", "private", "public", "unknown"]).default("unknown"),
  state: z.string().trim().min(2).max(60),
  website: z.string().trim().max(200).default(""),
});

export const parseSyllabusSchema = z.object({
  syllabus_id: z.string().uuid().optional(),
  course_code: z.string().trim().max(40).default(""),
  course_title: z.string().trim().min(2).max(200),
  academic_level: z.string().trim().max(60).default(""),
  institution_id: z.string().uuid().optional().nullable(),
  source_type: z.enum(["pdf", "docx", "txt", "paste"]).default("paste"),
  original_filename: z.string().trim().max(200).default(""),
  raw_text: z.string().trim().min(10).max(120_000),
});

export const patchSyllabusSchema = z.object({
  course_code: z.string().trim().max(40).optional(),
  course_title: z.string().trim().min(2).max(200).optional(),
  academic_level: z.string().trim().max(60).optional(),
  topics: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().trim().min(2).max(200),
        subtopics: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
        learning_objectives: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
        prerequisite_topic_ids: z.array(z.string()).max(10).default([]),
        position: z.number().int().min(0).max(200),
        is_completed: z.boolean().default(false),
        needs_review: z.boolean().default(false),
      })
    )
    .min(1)
    .max(100),
});

export const generateAdaptiveAssessmentSchema = z.object({
  mode: z.enum(["diagnostic", "practice", "exam"]),
  syllabus_id: z.string().uuid().optional().nullable(),
  topic_titles: z.array(z.string().trim().min(1).max(200)).min(1).max(30),
  course_title: z.string().trim().min(1).max(200).default("General Course"),
  student_category: studentCategoryEnum.default("university"),
  question_count: z.number().int().min(3).max(60).default(10),
  duration_minutes: z.number().int().min(5).max(240).optional(),
  objective_pct: z.number().int().min(0).max(100).default(100),
  theory_pct: z.number().int().min(0).max(100).default(0),
  difficulty: z.enum(["adaptive", "easy", "medium", "hard"]).default("adaptive"),
  target_exam: z.string().trim().max(60).optional(),
});

export const submitAdaptiveProgressSchema = z.object({
  course_title: z.string().trim().min(1).max(200),
  mode: z.enum(["diagnostic", "practice", "exam"]),
  results: z
    .array(
      z.object({
        topic_key: z.string().trim().min(1).max(160),
        topic_title: z.string().trim().min(1).max(200),
        correct: z.boolean(),
        confidence: z.number().int().min(1).max(5).optional(),
        question_prompt: z.string().trim().max(2000).optional(),
        correct_answer_summary: z.string().trim().max(1000).optional(),
        misconception_note: z.string().trim().max(500).optional(),
      })
    )
    .min(1)
    .max(100),
});

export const createStudentGoalSchema = z.object({
  student_category: studentCategoryEnum,
  goal_type: z.enum(["cgpa", "exam_score", "subject_grades", "weekly_hours"]).default("cgpa"),
  target_value: z.string().trim().min(1).max(40),
  current_value: z.string().trim().max(40).default("0"),
  completed_credits: z.number().min(0).max(500).default(0),
  remaining_credits: z.number().min(0).max(500).default(30),
  exam_date: z.string().trim().max(20).default(""),
  weekly_hours: z.number().int().min(1).max(80).default(10),
  subject_targets: z.record(z.string(), z.string()).default({}),
  assumptions: z.record(z.string(), z.unknown()).default({}),
});

export const reviewRevisionItemSchema = z.object({
  item_id: z.string().min(1),
  quality: z.number().int().min(0).max(5),
});

