import { describe, expect, it } from "vitest";
import { buildReplannedSessions } from "@/lib/goals/replan-engine";
import {
  buildFallbackCurriculum,
  buildFallbackTopicLesson,
  buildFallbackVerificationQuiz,
} from "@/lib/curriculum/generators";
import {
  formatDaysSummary,
  formatTime12Hour,
  safeInternalHref,
  shouldAlarmFireNow,
} from "@/lib/notifications/alarms";
import { generateStudyPlanIcs } from "@/lib/calendar/ics";
import { formatSessionAsMarkdown } from "@/lib/study/export-notes";
import { deriveBlueprintFromTranscript } from "@/lib/survey/blueprint";
import type { StudyAlarmItem, StudySessionRow } from "@/types/database";

describe("survey blueprint derivation", () => {
  it("extracts gentle analogy-first profile without mentioning CGPA for secondary students", () => {
    const bp = deriveBlueprintFromTranscript(
      [
        {
          role: "user",
          content: "I am preparing for WAEC Physics and Maths. Please go slow, step by step, using simple everyday analogies for 25 minutes at 7 pm.",
        },
      ],
      "secondary"
    );
    expect(bp.learningPace).toBe("gentle");
    expect(bp.sessionMinutes).toBe(25);
    expect(bp.archetype.toLowerCase()).toContain("analogy");
    expect(bp.strategy.toLowerCase()).not.toContain("cgpa");
  });
});

describe("study hub note exports", () => {
  it("formats chat session cleanly as Markdown with student and tutor headings", () => {
    const md = formatSessionAsMarkdown(
      {
        id: "s1",
        title: "Newton's Laws Revision",
        createdAt: Date.UTC(2026, 4, 1),
        updatedAt: Date.UTC(2026, 4, 1),
        messages: [
          { id: "m1", role: "user", content: "Explain inertia simply", timestamp: 1 },
          { id: "m2", role: "assistant", content: "Inertia resists changes in motion.", timestamp: 2 },
        ],
      },
      "PHY 101"
    );
    expect(md).toContain("# Newton's Laws Revision");
    expect(md).toContain("PHY 101");
    expect(md).toContain("### Student Question");
    expect(md).toContain("### PassAm Tutor Notes");
    expect(md).toContain("Explain inertia simply");
  });
});

describe("alarms and calendar VALARM reminders", () => {
  const baseAlarm: StudyAlarmItem = {
    id: "a1",
    label: "Evening Study",
    timeOfDay: "18:30",
    daysOfWeek: [1, 2, 3, 4, 5],
    leadMinutes: 15,
    soundEnabled: true,
    enabled: true,
    targetHref: "/study-plan",
    createdAt: new Date().toISOString(),
  };

  it("formats 12-hour times, weekday summaries, and sanitizes internal hrefs", () => {
    expect(formatTime12Hour("18:30")).toBe("6:30 PM");
    expect(formatTime12Hour("00:05")).toBe("12:05 AM");
    expect(formatDaysSummary([1, 2, 3, 4, 5])).toBe("Weekdays");
    expect(safeInternalHref("https://evil.example")).toBe("/dashboard");
    expect(safeInternalHref("//evil.example")).toBe("/dashboard");
    expect(safeInternalHref("/study-plan")).toBe("/study-plan");
  });

  it("triggers alarm only inside lead-time window on enabled weekday and deduplicates", () => {
    // Monday 2026-05-04 18:15:10 local time (15 min before 18:30)
    const hitTime = new Date(2026, 4, 4, 18, 15, 10);
    const key = shouldAlarmFireNow(baseAlarm, hitTime);
    expect(key).toBeTruthy();

    // Same key should not trigger again
    expect(shouldAlarmFireNow({ ...baseAlarm, lastTriggeredKey: key! }, hitTime)).toBeNull();

    // Saturday should not trigger weekday alarm
    const weekend = new Date(2026, 4, 9, 18, 15, 10);
    expect(shouldAlarmFireNow(baseAlarm, weekend)).toBeNull();
  });

  it("emits VALARM lead trigger in exported .ics", () => {
    const ics = generateStudyPlanIcs("JAMB Plan", [
      {
        id: "sess-1",
        title: "Optics Review",
        sessionType: "study",
        startsAt: "2026-05-10T17:00:00.000Z",
        endsAt: "2026-05-10T18:00:00.000Z",
        leadMinutes: 15,
      },
    ]);
    expect(ics).toContain("BEGIN:VALARM");
    expect(ics).toContain("TRIGGER:-PT15M");
    expect(ics).toContain("END:VALARM");
  });
});

describe("curriculum generators and non-duplicating replanner", () => {
  it("builds pace-aware curriculum, per-subtopic analogies, and 5-question verification quiz", () => {
    const gentle = buildFallbackCurriculum({
      courseTitle: "Chemistry",
      learningPace: "gentle",
    });
    expect(gentle.source_type).toBe("generated");
    expect(gentle.topics?.length).toBe(5);

    const lesson = buildFallbackTopicLesson({
      courseTitle: "Chemistry",
      topicTitle: "Acids and Bases",
      subtopics: ["pH scale", "Indicators", "Neutralisation"],
      learningPace: "gentle",
    });
    expect(lesson.subtopicAnalogies.length).toBe(3);
    expect(lesson.subtopicAnalogies.every((s) => s.analogy.length > 20)).toBe(true);

    const quiz = buildFallbackVerificationQuiz({
      topicTitle: "Acids and Bases",
      subtopics: ["pH scale", "Indicators", "Neutralisation"],
    });
    expect(quiz.length).toBe(5);
    expect(quiz.every((q) => q.options.length === 4)).toBe(true);
  });

  it("replans skipped and weak (< 70%) topics cleanly without duplicating sessions", () => {
    const existing: StudySessionRow[] = [
      {
        id: "d1",
        plan_id: "p1",
        user_id: "u1",
        subject_id: null,
        topic_id: null,
        title: "Finished Topic",
        session_type: "study",
        starts_at: "2026-05-01T17:00:00Z",
        ends_at: "2026-05-01T18:00:00Z",
        status: "done",
        notes: "",
        created_at: "2026-05-01T10:00:00Z",
      },
      {
        id: "sk1",
        plan_id: "p1",
        user_id: "u1",
        subject_id: null,
        topic_id: null,
        title: "Thermodynamics",
        session_type: "study",
        starts_at: "2026-05-02T17:00:00Z",
        ends_at: "2026-05-02T18:00:00Z",
        status: "skipped",
        notes: "",
        created_at: "2026-05-01T10:00:00Z",
      },
      {
        id: "sc1",
        plan_id: "p1",
        user_id: "u1",
        subject_id: null,
        topic_id: null,
        title: "Thermodynamics",
        session_type: "study",
        starts_at: "2026-05-03T17:00:00Z",
        ends_at: "2026-05-03T18:00:00Z",
        status: "scheduled",
        notes: "",
        created_at: "2026-05-01T10:00:00Z",
      },
    ];

    const result = buildReplannedSessions({
      sessions: existing,
      mastery: [
        {
          topic_key: "physics::thermodynamics",
          syllabus_topic_id: null,
          topic_id: null,
          topic_title: "Thermodynamics",
          course_title: "Physics",
          mastery_score: 62,
          attempts_count: 5,
          correct_count: 3,
          evidence_sessions: 1,
          avg_confidence: 3,
          current_difficulty: "easy",
          is_mastered: false,
          misconceptions: [],
          last_assessed_at: null,
        },
      ],
      weeklyHours: 8,
    });

    expect(result.recoveredSkippedIds).toEqual(["sk1"]);
    const thermoCount = result.updatedSessions.filter((s) =>
      s.title.toLowerCase().includes("thermodynamics")
    ).length;
    expect(thermoCount).toBe(1);
    expect(result.updatedSessions[0].session_type).toBe("weak_topic_revisit");
  });
});
