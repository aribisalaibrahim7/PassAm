/**
 * Centralized localStorage helpers for Demo mode and offline caches.
 * Prevents different pages from overwriting each other's fields in
 * `passam_demo_profile` or `passam_demo_arrays`.
 */

import type {
  AppNotificationItem,
  LearningPace,
  LearningRecommendationRecord,
  RevisionScheduleItem,
  StudentCategory,
  StudentGoalRecord,
  StudyAlarmItem,
  StudyPlanRow,
  StudySessionRow,
  SyllabusDocumentRecord,
  TopicMasteryRecord,
} from "@/types/database";

export interface DemoProfileStorage {
  name?: string;
  track?: "university" | "exam_prep";
  studentCategory?: StudentCategory;
  institutionId?: string;
  programmeId?: string;
  university?: string;
  classLevel?: string;
  academicLevel?: string;
  semester?: string;
  targetExam?: string;
  targetGpa?: string;
  currentGpa?: string;
  gpaScale?: string;
  completedCredits?: number;
  remainingCredits?: number;
  targetStanding?: string;
  examDate?: string;
  examSubjects?: string[];
  timezone?: string;
  lowDataMode?: boolean;
  studyStreak?: number;
  lastStudyDate?: string;
  cardsMastered?: number;
  academicGoals?: {
    courseLoad: number;
    studyHours: number;
    focusArea: string;
  };
}

export interface DemoArraysStorage {
  upcomingEvents?: Array<{
    id: string;
    title: string;
    type: "Test" | "Exam" | "Reading Session";
    time: string;
    duration: number;
  }>;
  recentSessions?: Array<{
    id: string;
    course: string;
    title: string;
    detail: string;
    time: string;
    created_at?: string;
  }>;
  quizAttempts?: Array<{
    id?: string;
    course?: string;
    title: string;
    type: string;
    score: number;
    total: number;
    percentage: number;
    grade: string;
    date: string;
    time?: string;
  }>;
}

export interface SurveyProfile {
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
}

export interface StoredStudyPlan extends StudyPlanRow {
  sessions: StudySessionRow[];
}

export interface OfflineChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
}

export interface OfflineChatSession {
  id: string;
  title: string;
  messages: OfflineChatMessage[];
  createdAt: number;
  updatedAt: number;
  created_at?: string;
}

export interface SavedResource {
  id: string;
  url: string;
  title: string;
  text: string;
  author?: string;
  savedAt: number;
}

export interface NetworkPrefs {
  aggressiveTextCaching: boolean;
  audioCompression: boolean;
}

const KEYS = {
  demoProfile: "passam_demo_profile",
  demoArrays: "passam_demo_arrays",
  demoSurvey: "passam_demo_survey",
  chatSessions: "passam_chat_sessions",
  savedResources: "passam_saved_resources",
  networkPrefs: "passam_network_prefs",
  syllabi: "passam_syllabi_v1",
  topicMastery: "passam_topic_mastery_v1",
  revisionQueue: "passam_revision_queue_v1",
  studentGoals: "passam_student_goals_v1",
  recommendations: "passam_recommendations_v1",
  todayDone: "passam_today_done_v1",
  alarms: "passam_alarms_v1",
  notifications: "passam_notifications_v1",
  demoStudyPlans: "passam_demo_study_plans",
  soundMuted: "passam_alarm_sound_muted_v1",
} as const;

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error(`Failed to write ${key} to localStorage:`, err);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isSurveyProfile(value: unknown): value is SurveyProfile {
  return (
    isRecord(value) &&
    typeof value.archetype === "string" &&
    typeof value.strength === "string" &&
    typeof value.weakness === "string" &&
    typeof value.strategy === "string"
  );
}

export function parseOfflineChatSessions(value: unknown): OfflineChatSession[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((session): OfflineChatSession[] => {
    if (!isRecord(session) || typeof session.id !== "string" || typeof session.title !== "string") {
      return [];
    }

    const messages = Array.isArray(session.messages)
      ? session.messages.flatMap((message): OfflineChatMessage[] => {
          if (
            !isRecord(message) ||
            typeof message.id !== "string" ||
            (message.role !== "user" && message.role !== "assistant") ||
            typeof message.content !== "string"
          ) {
            return [];
          }

          return [{
            id: message.id,
            role: message.role,
            content: message.content,
            timestamp:
              typeof message.timestamp === "number" && Number.isFinite(message.timestamp)
                ? message.timestamp
                : Date.now(),
          }];
        })
      : [];
    const createdAt =
      typeof session.createdAt === "number" && Number.isFinite(session.createdAt)
        ? session.createdAt
        : typeof session.created_at === "string"
          ? Date.parse(session.created_at)
          : Date.now();
    const validCreatedAt = Number.isFinite(createdAt) ? createdAt : Date.now();
    const updatedAt =
      typeof session.updatedAt === "number" && Number.isFinite(session.updatedAt)
        ? session.updatedAt
        : validCreatedAt;

    return [{
      id: session.id,
      title: session.title,
      messages,
      createdAt: validCreatedAt,
      updatedAt,
      ...(typeof session.created_at === "string" ? { created_at: session.created_at } : {}),
    }];
  });
}

export function readOfflineChatSessions(): OfflineChatSession[] {
  return parseOfflineChatSessions(safeReadJson<unknown>(KEYS.chatSessions, null));
}

export function readDemoProfileStorage(): DemoProfileStorage {
  return safeReadJson<DemoProfileStorage>(KEYS.demoProfile, {});
}

export function mergeDemoProfileStorage(
  patch: Partial<DemoProfileStorage>
): DemoProfileStorage {
  const current = readDemoProfileStorage();
  const next = { ...current, ...patch };
  safeWriteJson(KEYS.demoProfile, next);
  return next;
}

export function readDemoArraysStorage(): DemoArraysStorage {
  return safeReadJson<DemoArraysStorage>(KEYS.demoArrays, {});
}

export function mergeDemoArraysStorage(
  patch: Partial<DemoArraysStorage>
): DemoArraysStorage {
  const current = readDemoArraysStorage();
  const next = { ...current, ...patch };
  safeWriteJson(KEYS.demoArrays, next);
  return next;
}

export function readDemoSurveyStorage(): {
  hasTakenSurvey: boolean;
  surveyProfile: SurveyProfile | null;
} {
  const parsed = safeReadJson<{
    has_taken_survey?: boolean;
    survey_profile?: SurveyProfile | null;
  }>(KEYS.demoSurvey, {});
  return {
    hasTakenSurvey: !!parsed.has_taken_survey,
    surveyProfile: parsed.survey_profile ?? null,
  };
}

export function writeDemoSurveyStorage(profile: SurveyProfile): void {
  safeWriteJson(KEYS.demoSurvey, {
    has_taken_survey: true,
    survey_profile: profile,
    completed_at: new Date().toISOString(),
  });
}

export function readLocalAlarms(): StudyAlarmItem[] {
  const list = safeReadJson<StudyAlarmItem[]>(KEYS.alarms, []);
  return Array.isArray(list) ? list : [];
}

export function writeLocalAlarms(alarms: StudyAlarmItem[]): void {
  safeWriteJson(KEYS.alarms, alarms.slice(0, 50));
}

export function readLocalNotifications(): AppNotificationItem[] {
  const list = safeReadJson<AppNotificationItem[]>(KEYS.notifications, []);
  return Array.isArray(list) ? list : [];
}

export function writeLocalNotifications(items: AppNotificationItem[]): void {
  safeWriteJson(KEYS.notifications, items.slice(0, 60));
}

export function readDemoStudyPlans(): StoredStudyPlan[] {
  const list = safeReadJson<StoredStudyPlan[]>(KEYS.demoStudyPlans, []);
  return Array.isArray(list) ? list : [];
}

export function writeDemoStudyPlans(plans: StoredStudyPlan[]): void {
  safeWriteJson(KEYS.demoStudyPlans, plans.slice(0, 20));
}

export function readAlarmMuted(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(KEYS.soundMuted) === "true";
}

export function writeAlarmMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEYS.soundMuted, muted ? "true" : "false");
  } catch {
    /* ignore */
  }
}

export function readSavedResources(): SavedResource[] {
  const list = safeReadJson<SavedResource[]>(KEYS.savedResources, []);
  return Array.isArray(list) ? list : [];
}

export function saveOfflineResource(
  resource: Omit<SavedResource, "savedAt"> & { savedAt?: number }
): SavedResource[] {
  const current = readSavedResources();
  if (current.some((item) => item.url === resource.url)) {
    return current;
  }
  const savedResource: SavedResource = {
    ...resource,
    savedAt: resource.savedAt ?? Date.now(),
  };
  const next = [savedResource, ...current].slice(0, 50);
  safeWriteJson(KEYS.savedResources, next);
  return next;
}

export function removeOfflineResource(url: string): SavedResource[] {
  const next = readSavedResources().filter((item) => item.url !== url);
  safeWriteJson(KEYS.savedResources, next);
  return next;
}

export function readNetworkPrefs(): NetworkPrefs {
  return safeReadJson<NetworkPrefs>(KEYS.networkPrefs, {
    aggressiveTextCaching: true,
    audioCompression: true,
  });
}

export function writeNetworkPrefs(prefs: NetworkPrefs): void {
  safeWriteJson(KEYS.networkPrefs, prefs);
}

export function getEffectiveLowDataMode(): boolean {
  if (typeof window === "undefined") return false;
  const profile = readDemoProfileStorage();
  if (typeof profile.lowDataMode === "boolean") {
    return profile.lowDataMode;
  }
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}

export function getOfflineCacheStats(): {
  chatCount: number;
  resourceCount: number;
  totalBytes: number;
} {
  if (typeof window === "undefined") {
    return { chatCount: 0, resourceCount: 0, totalBytes: 0 };
  }
  const chats = safeReadJson<unknown[]>(KEYS.chatSessions, []);
  const resources = readSavedResources();
  const encoder = new TextEncoder();
  let totalBytes = 0;

  Object.values(KEYS).forEach((key) => {
    try {
      const val = localStorage.getItem(key);
      if (val) totalBytes += encoder.encode(val).length;
    } catch {
      /* ignore */
    }
  });

  return {
    chatCount: Array.isArray(chats) ? chats.length : 0,
    resourceCount: resources.length,
    totalBytes,
  };
}

export function purgeOfflineCaches(): void {
  if (typeof window === "undefined") return;
  [KEYS.chatSessions, KEYS.savedResources, KEYS.demoArrays].forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  });
}

export function readLocalSyllabi(): SyllabusDocumentRecord[] {
  const list = safeReadJson<SyllabusDocumentRecord[]>(KEYS.syllabi, []);
  return Array.isArray(list) ? list : [];
}

export function saveLocalSyllabus(doc: SyllabusDocumentRecord): SyllabusDocumentRecord[] {
  const current = readLocalSyllabi();
  const idx = current.findIndex((item) => item.id === doc.id);
  const next =
    idx >= 0
      ? current.map((item) => (item.id === doc.id ? doc : item))
      : [doc, ...current];
  safeWriteJson(KEYS.syllabi, next.slice(0, 30));
  return next;
}

export function deleteLocalSyllabus(id: string): SyllabusDocumentRecord[] {
  const next = readLocalSyllabi().filter((item) => item.id !== id);
  safeWriteJson(KEYS.syllabi, next);
  return next;
}

export function readLocalTopicMastery(): TopicMasteryRecord[] {
  const list = safeReadJson<TopicMasteryRecord[]>(KEYS.topicMastery, []);
  return Array.isArray(list) ? list : [];
}

export function writeLocalTopicMastery(records: TopicMasteryRecord[]): void {
  safeWriteJson(KEYS.topicMastery, records.slice(0, 200));
}

export function readLocalRevisionQueue(): RevisionScheduleItem[] {
  const list = safeReadJson<RevisionScheduleItem[]>(KEYS.revisionQueue, []);
  return Array.isArray(list) ? list : [];
}

export function writeLocalRevisionQueue(items: RevisionScheduleItem[]): void {
  safeWriteJson(KEYS.revisionQueue, items.slice(0, 300));
}

export function readLocalStudentGoals(): StudentGoalRecord[] {
  const list = safeReadJson<StudentGoalRecord[]>(KEYS.studentGoals, []);
  return Array.isArray(list) ? list : [];
}

export function writeLocalStudentGoals(goals: StudentGoalRecord[]): void {
  safeWriteJson(KEYS.studentGoals, goals.slice(0, 20));
}

export function readLocalRecommendations(): LearningRecommendationRecord[] {
  const list = safeReadJson<LearningRecommendationRecord[]>(KEYS.recommendations, []);
  return Array.isArray(list) ? list : [];
}

export function writeLocalRecommendations(items: LearningRecommendationRecord[]): void {
  safeWriteJson(KEYS.recommendations, items.slice(0, 40));
}

export function readTodayDoneTasks(): Record<string, string> {
  return safeReadJson<Record<string, string>>(KEYS.todayDone, {});
}

export function toggleTodayDoneTask(taskId: string): Record<string, string> {
  const today = new Date().toISOString().slice(0, 10);
  const current = readTodayDoneTasks();
  const next: Record<string, string> = {};
  for (const [k, d] of Object.entries(current)) {
    if (d === today) next[k] = d;
  }
  if (next[taskId] === today) {
    delete next[taskId];
  } else {
    next[taskId] = today;
  }
  safeWriteJson(KEYS.todayDone, next);
  return next;
}
