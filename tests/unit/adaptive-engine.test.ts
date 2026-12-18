import { describe, expect, it } from "vitest";
import {
  batchApplyMasterySignals,
  recommendNextDifficulty,
  updateTopicMasteryRecord,
} from "@/lib/adaptive/mastery-engine";
import {
  computeNextRevision,
  createMissedQuestionRevisionItem,
  isRevisionItemDue,
} from "@/lib/adaptive/revision-engine";
import { generateAdaptiveRecommendations } from "@/lib/adaptive/recommendation-engine";
import { buildReplannedSessions } from "@/lib/goals/replan-engine";
import type { SyllabusDocumentRecord, TopicMasteryRecord } from "@/types/database";

describe("Deterministic adaptive mastery, SM-2 revision & replanning engines", () => {
  it("enforces >= 2 sessions AND >= 80% mastery before marking a topic mastered", () => {
    const afterOneSession = updateTopicMasteryRecord(null, [
      {
        topic_key: "syl:1:t1",
        topic_title: "Thermodynamics",
        course_title: "PHY 101",
        correct: true,
        confidence: 5,
      },
      {
        topic_key: "syl:1:t1",
        topic_title: "Thermodynamics",
        course_title: "PHY 101",
        correct: true,
        confidence: 5,
      },
    ]);

    expect(afterOneSession.mastery_score).toBe(100);
    expect(afterOneSession.evidence_sessions).toBe(1);
    expect(afterOneSession.is_mastered).toBe(false);

    const afterTwoSessions = updateTopicMasteryRecord(afterOneSession, [
      {
        topic_key: "syl:1:t1",
        topic_title: "Thermodynamics",
        course_title: "PHY 101",
        correct: true,
        confidence: 4,
      },
    ]);

    expect(afterTwoSessions.evidence_sessions).toBe(2);
    expect(afterTwoSessions.mastery_score).toBeGreaterThanOrEqual(80);
    expect(afterTwoSessions.is_mastered).toBe(true);
    expect(recommendNextDifficulty(afterTwoSessions.mastery_score)).toBe("hard");
  });

  it("penalizes high-confidence wrong answers and batches multiple topics", () => {
    const results = batchApplyMasterySignals(
      [],
      [
        {
          topic_key: "t-weak",
          topic_title: "Stoichiometry",
          course_title: "CHM 101",
          correct: false,
          confidence: 5,
          misconception_note: "Forgot mole ratio",
        },
        {
          topic_key: "t-ok",
          topic_title: "Atomic Structure",
          course_title: "CHM 101",
          correct: true,
          confidence: 4,
        },
      ]
    );

    const weak = results.find((r) => r.topic_key === "t-weak")!;
    expect(weak.mastery_score).toBe(0);
    expect(weak.current_difficulty).toBe("easy");
    expect(weak.misconceptions).toContain("Forgot mole ratio");
  });

  it("computes SM-2 spaced repetition intervals on Again / Good / Easy ratings", () => {
    const baseDate = new Date("2026-12-01T10:00:00.000Z");
    const item = createMissedQuestionRevisionItem({
      topic_key: "t1",
      title: "Ohm's Law",
      front_text: "State Ohm's Law",
      back_text: "V = IR at constant temperature",
      now: baseDate,
    });

    expect(isRevisionItemDue(item, baseDate)).toBe(true);

    const rev1 = computeNextRevision(item, 4, baseDate);
    expect(rev1.repetitions).toBe(1);
    expect(rev1.interval_days).toBe(1);
    expect(isRevisionItemDue(rev1, baseDate)).toBe(false);

    const rev2 = computeNextRevision(rev1, 4, new Date("2026-12-02T10:00:00.000Z"));
    expect(rev2.repetitions).toBe(2);
    expect(rev2.interval_days).toBe(6);

    const missedAgain = computeNextRevision(rev2, 1, new Date("2026-12-08T10:00:00.000Z"));
    expect(missedAgain.repetitions).toBe(0);
    expect(missedAgain.interval_days).toBe(1);
    expect(missedAgain.missed_count).toBe(2);
  });

  it("prioritizes due revision items and weak topics in Today's Focus recommendations", () => {
    const now = new Date("2026-12-10T10:00:00.000Z");
    const dueItem = createMissedQuestionRevisionItem({
      topic_key: "t-due",
      title: "Integration by Parts",
      front_text: "Formula?",
      back_text: "uv - integral v du",
      now,
    });

    const mastery: TopicMasteryRecord[] = [
      {
        topic_key: "t-weak",
        syllabus_topic_id: null,
        topic_id: null,
        topic_title: "Eigenvalues",
        course_title: "MTH 201",
        mastery_score: 38,
        attempts_count: 5,
        correct_count: 2,
        evidence_sessions: 2,
        avg_confidence: 2.5,
        current_difficulty: "easy",
        is_mastered: false,
        misconceptions: [],
        last_assessed_at: now.toISOString(),
      },
    ];

    const syllabi: SyllabusDocumentRecord[] = [
      {
        id: "syl-1",
        institution_id: null,
        academic_level: "200L",
        course_code: "MTH 201",
        course_title: "Linear Algebra",
        source_type: "paste",
        original_filename: "",
        raw_text: "",
        approval_status: "approved",
        extraction_confidence: 0.9,
        extraction_warnings: [],
        version: 1,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
        topics: [
          {
            id: "top-1",
            syllabus_id: "syl-1",
            parent_topic_id: null,
            title: "Vector Spaces",
            subtopics: [],
            learning_objectives: [],
            prerequisite_topic_ids: [],
            position: 0,
            confidence: 0.9,
            needs_review: false,
            is_completed: false,
          },
        ],
      },
    ];

    const recs = generateAdaptiveRecommendations({
      syllabi,
      mastery,
      revisionQueue: [dueItem],
      now,
    });

    expect(recs[0].action_type).toBe("spaced_revision");
    expect(recs.some((r) => r.topic_key === "t-weak")).toBe(true);
  });

  it("replans skipped sessions and weak topics automatically", () => {
    const replan = buildReplannedSessions({
      weeklyHours: 8,
      mastery: [
        {
          topic_key: "t-1",
          syllabus_topic_id: null,
          topic_id: null,
          topic_title: "Fourier Series",
          course_title: "MTH 301",
          mastery_score: 42,
          attempts_count: 4,
          correct_count: 1,
          evidence_sessions: 1,
          avg_confidence: 2,
          current_difficulty: "easy",
          is_mastered: false,
          misconceptions: [],
          last_assessed_at: null,
        },
      ],
      sessions: [
        {
          id: "sess-skip-1",
          plan_id: "plan-1",
          user_id: "user-1",
          subject_id: null,
          topic_id: null,
          title: "Complex Analysis Drill",
          session_type: "study",
          starts_at: "2026-12-01T18:00:00.000Z",
          ends_at: "2026-12-01T19:00:00.000Z",
          status: "skipped",
          notes: "",
          created_at: "2026-12-01T00:00:00.000Z",
        },
      ],
    });

    expect(replan.skippedRecoveredCount).toBe(1);
    expect(replan.prioritizedTopics).toContain("Fourier Series");
    expect(replan.prioritizedTopics).toContain("Complex Analysis Drill");
    expect(replan.updatedSessions[0].session_type).toBe("weak_topic_revisit");
  });
});
