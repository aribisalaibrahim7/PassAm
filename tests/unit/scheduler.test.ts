import { describe, expect, it } from "vitest";
import {
  generateDeterministicSchedule,
  scoreTopicPriority,
  type TopicSignal,
} from "@/lib/planner/scheduler";

describe("deterministic study planner", () => {
  const sampleTopics: TopicSignal[] = [
    {
      subjectId: "sub-1",
      subjectTitle: "CSC 301",
      topicId: "top-1",
      topicTitle: "CPU Scheduling",
      accuracyPct: 85,
      attemptsCount: 10,
    },
    {
      subjectId: "sub-1",
      subjectTitle: "CSC 301",
      topicId: "top-2",
      topicTitle: "Deadlocks & Semaphores",
      accuracyPct: 35,
      attemptsCount: 6,
    },
    {
      subjectId: "sub-2",
      subjectTitle: "MTH 201",
      topicId: "top-3",
      topicTitle: "Eigenvalues",
      accuracyPct: null,
      attemptsCount: 0,
    },
  ];

  it("assigns higher priority to weaker topics and closer exams", () => {
    const weakScore = scoreTopicPriority(sampleTopics[1], 10);
    const strongScore = scoreTopicPriority(sampleTopics[0], 10);
    const farWeakScore = scoreTopicPriority(sampleTopics[1], 45);

    expect(weakScore).toBeGreaterThan(strongScore);
    expect(weakScore).toBeGreaterThan(farWeakScore);
  });

  it("produces identical schedules for identical inputs (deterministic)", () => {
    const startDate = new Date("2026-12-01T08:00:00Z");
    const input = {
      startDate,
      examDate: "2026-12-20",
      weeklyHours: 8,
      freeSlots: [
        { dayOfWeek: 1, startHour: 18, durationMinutes: 60 },
        { dayOfWeek: 3, startHour: 18, durationMinutes: 60 },
        { dayOfWeek: 5, startHour: 18, durationMinutes: 60 },
        { dayOfWeek: 6, startHour: 10, durationMinutes: 90 },
      ],
      topics: sampleTopics,
    };

    const run1 = generateDeterministicSchedule(input);
    const run2 = generateDeterministicSchedule(input);

    expect(run1).toEqual(run2);
    expect(run1.rankedTopics[0].topicTitle).toBe("Deadlocks & Semaphores");
    expect(run1.sessions.length).toBeGreaterThanOrEqual(4);
    expect(run1.sessions.some((s) => s.sessionType === "quiz_checkpoint")).toBe(true);
    expect(run1.sessions.some((s) => s.sessionType === "weak_topic_revisit")).toBe(true);
    expect(run1.rationale).toContain("Deadlocks & Semaphores");
  });
});
