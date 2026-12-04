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
