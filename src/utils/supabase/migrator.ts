import type { SupabaseClient, User } from "@supabase/supabase-js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === "string" && value ? value : fallback;
}

function isoDate(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") {
    return new Date().toISOString();
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

export async function migrateLegacyMetadata(user: User, supabase: SupabaseClient) {
  const meta = user.user_metadata;
  if (!meta) return;

  const legacyQuizAttempts = meta.quiz_attempts;
  const legacyRecentSessions = meta.recent_sessions;
  const legacyUpcomingEvents = meta.upcoming_events;
  const legacyChatSessions = meta.chat_sessions;

  const needsMigration = 
    Array.isArray(legacyQuizAttempts) || 
    Array.isArray(legacyRecentSessions) || 
    Array.isArray(legacyUpcomingEvents) || 
    Array.isArray(legacyChatSessions);

  if (!needsMigration) return;

  console.log("Legacy user metadata detected. Running database migration...");

  try {
    // 1. Migrate Quiz Attempts
    if (Array.isArray(legacyQuizAttempts) && legacyQuizAttempts.length > 0) {
      const attemptsToInsert = legacyQuizAttempts.filter(isRecord).map((item) => {
        const score = typeof item.score === "number" ? item.score : 0;
        const total = typeof item.total === "number" ? item.total : 0;
        const percentage =
          typeof item.percentage === "number"
            ? item.percentage
            : total > 0
              ? Math.round((score / total) * 100)
              : 0;
        return {
          user_id: user.id,
          course: stringValue(item.course, "General"),
          title: stringValue(item.title, "Quiz"),
          type: stringValue(item.type, "Quiz"),
          grade: stringValue(item.grade, "N/A"),
          score,
          total,
          percentage,
          time: isoDate(item.time),
        };
      });

      const { error } = await supabase.from("quiz_attempts").insert(attemptsToInsert);
      if (error) console.error("Error migrating quiz attempts:", error);
    }

    // 2. Migrate Recent Sessions
    if (Array.isArray(legacyRecentSessions) && legacyRecentSessions.length > 0) {
      const sessionsToInsert = legacyRecentSessions.filter(isRecord).map((item) => ({
        id: stringValue(item.id, `session-${Date.now()}-${Math.random()}`),
        user_id: user.id,
        course: stringValue(item.course, "General"),
        title: stringValue(item.title, "Study Session"),
        detail: stringValue(item.detail, ""),
        time: stringValue(item.time, "Just now"),
      }));

      const { error } = await supabase.from("recent_sessions").insert(sessionsToInsert);
      if (error) console.error("Error migrating recent sessions:", error);
    }

    // 3. Migrate Upcoming Events
    if (Array.isArray(legacyUpcomingEvents) && legacyUpcomingEvents.length > 0) {
      const eventsToInsert = legacyUpcomingEvents.filter(isRecord).map((item) => ({
        id: stringValue(item.id, `event-${Date.now()}-${Math.random()}`),
        user_id: user.id,
        title: stringValue(item.title, "Event"),
        type: stringValue(item.type, "Reading Session"),
        time: isoDate(item.time),
        duration: typeof item.duration === "number" ? item.duration : 60,
      }));

      const { error } = await supabase.from("upcoming_events").insert(eventsToInsert);
      if (error) console.error("Error migrating upcoming events:", error);
    }

    // 4. Migrate Chat Sessions
    if (Array.isArray(legacyChatSessions) && legacyChatSessions.length > 0) {
      const chatsToInsert = legacyChatSessions.filter(isRecord).map((item) => ({
        id: stringValue(item.id, `chat-${Date.now()}-${Math.random()}`),
        user_id: user.id,
        title: stringValue(item.title, "Chat History"),
        messages: Array.isArray(item.messages) ? item.messages : [],
      }));

      const { error } = await supabase.from("chat_sessions").insert(chatsToInsert);
      if (error) console.error("Error migrating chat sessions:", error);
    }

    // 5. Clean up auth metadata to shrink JWT/cookies
    const { error: updateError } = await supabase.auth.updateUser({
      data: {
        quiz_attempts: null,
        recent_sessions: null,
        upcoming_events: null,
        chat_sessions: null,
      },
    });

    if (updateError) {
      console.error("Failed to clean up legacy user metadata fields:", updateError);
    } else {
      console.log("Successfully migrated metadata to database and cleaned up JWT tokens!");
    }
  } catch (err) {
    console.error("Metadata migration process failed:", err);
  }
}
