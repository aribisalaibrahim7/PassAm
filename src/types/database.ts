export type UserTrack = "university" | "exam_prep";
export type StudentCategory =
  | "university"
  | "secondary"
  | "external_exam"
  | "polytechnic"
  | "college_of_education";
export type InstitutionCategory =
  | "university"
  | "polytechnic"
  | "college_of_education"
  | "nursing_health"
  | "secondary"
  | "exam_board";
export type InstitutionOwnership = "federal" | "state" | "private" | "public" | "unknown";
export type InstitutionRegulator = "NUC" | "NBTE" | "NCCE" | "SUBEB" | "EXAM_BOARD" | "manual";

export type UserRole = "student" | "admin";
export type QuizMode = "practice" | "exam";
export type AssessmentExperienceMode = "diagnostic" | "practice" | "exam";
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
  student_category?: StudentCategory;
  institution_id?: string | null;
  programme_id?: string | null;
  university: string;
  class_level: string;
  target_exam: string;
  academic_level?: string;
  semester?: string;
  gpa_scale: string;
  current_gpa: string;
  target_gpa: string;
  completed_credits?: number;
  remaining_credits?: number;
  target_standing?: string;
  exam_date?: string;
  exam_subjects?: string[];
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
    learningPace?: LearningPace;
    explanationStyle?: string;
    sessionMinutes?: number;
    optimalWindow?: string;
    defaultAlarmTime?: string;
    struggleAreas?: string[];
    strengths?: string[];
    noteFormat?: string;
    goalsSummary?: string;
    conversationSummary?: string;
    updatedAt?: string;
  } | null;
  academic_goals: {
    courseLoad: number;
    studyHours: number;
    focusArea: string;
  } | null;
  created_at: string;
  updated_at: string;
}

export type LearningPace = "gentle" | "steady" | "intensive";

export interface SubtopicAnalogy {
  subtopic: string;
  explanation: string;
  analogy: string;
  keyTakeaway: string;
}

export interface TopicLessonPayload {
  summary: string;
  paceLabel: string;
  estimatedMinutes: number;
  coreExplanation: string;
  subtopicAnalogies: SubtopicAnalogy[];
  workedExample: {
    prompt: string;
    steps: string[];
    solution: string;
  };
  keyTakeaways: string[];
  generatedAt: string;
}

export interface TopicVerificationQuestion {
  id: string;
  subtopic: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface TopicVerificationResult {
  passed: boolean;
  score: number;
  total: number;
  percentage: number;
  missedSubtopics: string[];
  bestPercentage: number;
  attemptsCount: number;
  lastAttemptAt: string;
}

export type NotificationCategory =
  | "direction"
  | "reminder"
  | "alarm"
  | "achievement"
  | "warning"
  | "info";

export interface AppNotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  actionHref?: string;
  actionLabel?: string;
  createdAt: string;
  read: boolean;
}

export interface StudyAlarmItem {
  id: string;
  label: string;
  timeOfDay: string; // "HH:MM" 24-hour
  daysOfWeek: number[]; // 0 = Sun ... 6 = Sat
  leadMinutes: number; // 0, 5, 10, 15, 30
  soundEnabled: boolean;
  enabled: boolean;
  targetHref: string;
  lastTriggeredKey?: string;
  createdAt: string;
}

export interface GradeBand {
  grade: string;
  minScore: number;
  maxScore: number;
  points: number;
}

export interface DegreeClassification {
  label: string;
  minGpa: number;
}

export interface GradingProfileRecord {
  id: string;
  institution_id: string | null;
  programme_id: string | null;
  name: string;
  max_scale: number;
  grade_bands: GradeBand[];
  classifications: DegreeClassification[];
  effective_session: string;
  is_verified: boolean;
}

export interface AcademicProgrammeRecord {
  id: string;
  institution_id: string;
  name: string;
  faculty: string;
  department: string;
  degree_type: string;
  duration_years: number;
  level_prefix: string;
  is_verified: boolean;
}

export interface InstitutionRecord {
  id: string;
  name: string;
  short_name: string;
  aliases: string[];
  category: InstitutionCategory;
  ownership: InstitutionOwnership;
  state: string;
  regulator: InstitutionRegulator;
  website: string;
  is_verified: boolean;
  source_url?: string;
  last_synced_at?: string | null;
}

export interface SyllabusTopicRecord {
  id: string;
  syllabus_id: string;
  parent_topic_id: string | null;
  title: string;
  subtopics: string[];
  learning_objectives: string[];
  prerequisite_topic_ids: string[];
  position: number;
  confidence: number;
  needs_review: boolean;
  is_completed: boolean;
  lesson?: TopicLessonPayload | null;
  verification?: TopicVerificationResult | null;
}

export interface SyllabusDocumentRecord {
  id: string;
  user_id?: string;
  institution_id: string | null;
  academic_level: string;
  course_code: string;
  course_title: string;
  source_type: "pdf" | "docx" | "txt" | "paste" | "generated";
  original_filename: string;
  raw_text: string;
  extraction_confidence: number;
  extraction_warnings: string[];
  approval_status: "draft" | "approved" | "archived";
  version: number;
  created_at: string;
  updated_at: string;
  topics?: SyllabusTopicRecord[];
}

export interface TopicMasteryRecord {
  topic_key: string;
  syllabus_topic_id: string | null;
  topic_id: string | null;
  topic_title: string;
  course_title: string;
  mastery_score: number;
  attempts_count: number;
  correct_count: number;
  evidence_sessions: number;
  avg_confidence: number;
  current_difficulty: QuestionDifficulty;
  is_mastered: boolean;
  misconceptions: string[];
  last_assessed_at: string | null;
}

export interface LearningRecommendationRecord {
  id: string;
  topic_key: string;
  action_type:
    | "prerequisite_review"
    | "guided_lesson"
    | "practice_quiz"
    | "spaced_revision"
    | "timed_exam"
    | "challenge_problem";
  title: string;
  reason: string;
  priority: number;
  estimated_minutes: number;
  status: "pending" | "completed" | "dismissed";
}

export interface RevisionScheduleItem {
  id: string;
  item_type: "topic" | "flashcard" | "missed_question";
  topic_key: string;
  title: string;
  front_text: string;
  back_text: string;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  missed_count: number;
  due_at: string;
  last_reviewed_at: string | null;
}

export interface AssessmentBlueprintRecord {
  id: string;
  name: string;
  student_category: StudentCategory;
  objective_pct: number;
  theory_pct: number;
  question_count: number;
  duration_minutes: number;
  rules: Record<string, unknown>;
}

export interface StudentGoalRecord {
  id: string;
  student_category: StudentCategory;
  goal_type: "cgpa" | "exam_score" | "subject_grades" | "weekly_hours";
  target_value: string;
  current_value: string;
  completed_credits: number;
  remaining_credits: number;
  exam_date: string;
  weekly_hours: number;
  subject_targets: Record<string, string>;
  assumptions: Record<string, unknown>;
  status: "active" | "achieved" | "archived";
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
