export type UserTrack = "university" | "exam_prep";
export type UserRole = "student" | "admin";
export type QuizMode = "practice" | "exam";
export type QuizStatus = "draft" | "published" | "archived";
export type QuizSource = "manual" | "ai";
export type QuestionType = "objective" | "theory";
export type QuestionDifficulty = "easy" | "medium" | "hard";
export type ResourceType = "note" | "pdf" | "link";

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  track: UserTrack;
  university: string;
  class_level: string;
  target_exam: string;
  gpa_scale: string;
  current_gpa: string;
  target_gpa: string;
  timezone: string;
  role: UserRole;
  is_active?: boolean;
  low_data_mode: boolean;
  study_streak: number;
  last_study_date: string;
  cards_mastered: number;
  survey_profile: {
    archetype: string;
    strength: string;
    weakness: string;
    strategy: string;
  } | null;
  academic_goals: {
    courseLoad: number;
    studyHours: number;
    focusArea: string;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface SubjectRow {
  id: string;
  slug: string;
  title: string;
  track: "university" | "exam_prep" | "both";
  description: string;
  position: number;
  is_published: boolean;
  created_at: string;
}

export interface TopicRow {
  id: string;
  subject_id: string;
  slug: string;
  title: string;
  position: number;
  created_at: string;
}

export interface ResourceRow {
  id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  type: ResourceType;
  content_md: string | null;
  storage_path: string | null;
  external_url: string | null;
  size_bytes: number;
  is_published: boolean;
  created_at: string;
}

export interface QuizRow {
  id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  mode: QuizMode;
  status: QuizStatus;
  version: number;
  parent_quiz_id: string | null;
  source: QuizSource;
  owner_id: string | null;
  duration_seconds: number | null;
  created_at: string;
}

export interface QuestionRow {
  id: string;
  quiz_id: string;
  topic_id: string | null;
  type: QuestionType;
  prompt: string;
  options: string[];
  difficulty: QuestionDifficulty;
  position: number;
}

export interface QuestionKeyRow {
  question_id: string;
  correct_option: number | null;
  sample_answer: string | null;
  explanation: string;
}

export interface QuizAttemptRow {
  id: string;
  user_id: string;
  client_attempt_id: string | null;
  quiz_id: string | null;
  course: string;
  title: string;
  type: string;
  grade: string;
  score: number;
  total: number;
  total_questions: number | null;
  percentage: number;
  started_at: string | null;
  submitted_at: string | null;
  received_at: string;
  time: string;
  created_at: string;
}

export interface TutorConversationRow {
  id: string;
  user_id: string;
  title: string;
  subject_id: string | null;
  topic_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface TutorMessageRow {
  id: string;
  conversation_id: string;
  user_id: string;
  role: "user" | "assistant";
  content: string;
  provider: string;
  tokens: number;
  created_at: string;
}

export interface AiUsageRow {
  user_id: string;
  day: string;
  requests: number;
  tokens: number;
}

export type StudySessionType = "study" | "quiz_checkpoint" | "weak_topic_revisit";
export type StudySessionStatus = "scheduled" | "done" | "skipped" | "rescheduled";

export interface StudyPlanRow {
  id: string;
  user_id: string;
  title: string;
  track: UserTrack;
  exam_date: string;
  weekly_hours: number;
  free_slots: Array<{ dayOfWeek: number; startHour: number; durationMinutes: number }>;
  status: "active" | "archived";
  rationale: string;
  created_at: string;
  updated_at: string;
}

export interface StudySessionRow {
  id: string;
  plan_id: string;
  user_id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  session_type: StudySessionType;
  starts_at: string;
  ends_at: string;
  status: StudySessionStatus;
  notes: string;
  created_at: string;
}

export interface TopicPerformanceRow {
  user_id: string;
  subject_id: string | null;
  subject_title: string;
  topic_id: string | null;
  topic_title: string;
  attempts_count: number;
  correct_count: number;
  accuracy_pct: number;
  last_practiced_at: string;
}

export interface DailyActivityRow {
  user_id: string;
  activity_day: string;
  attempts_count: number;
  questions_answered: number;
  avg_percentage: number;
}

export interface AuditLogRow {
  id: string;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string;
  details: Record<string, unknown>;
  created_at: string;
}
