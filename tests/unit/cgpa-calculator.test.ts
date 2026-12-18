import { describe, expect, it } from "vitest";
import {
  calculateRequiredFutureGpa,
  computeExamReadiness,
  evaluateDegreeClassification,
  scoreToGradePoint,
} from "@/lib/goals/cgpa-calculator";
import { GRADING_PROFILES } from "@/lib/institutions/directory";

describe("CGPA trajectory & grading scale engines", () => {
  it("computes required future GPA accurately on NUC 5.00 scale", () => {
    const result = calculateRequiredFutureGpa({
      currentCgpa: 3.8,
      targetCgpa: 4.5,
      completedCredits: 60,
      remainingCredits: 30,
      maxScale: 5.0,
    });
    // (4.5*90 - 3.8*60) / 30 = (405 - 228) / 30 = 177 / 30 = 5.9 -> exceeds 5.00
    expect(result.requiredFutureGpa).toBe(5.9);
    expect(result.feasible).toBe(false);
    expect(result.status).toBe("exceeds_scale");
    expect(result.summary).toContain("exceeds the 5.00 maximum scale");
  });

  it("reports on_track when target GPA is achievable within remaining credits", () => {
    const result = calculateRequiredFutureGpa({
      currentCgpa: 4.2,
      targetCgpa: 4.5,
      completedCredits: 60,
      remainingCredits: 60,
      maxScale: 5.0,
    });
    // (4.5*120 - 4.2*60) / 60 = 4.80 -> stretch (< 0.35 from 5.0)
    expect(result.requiredFutureGpa).toBe(4.8);
    expect(result.feasible).toBe(true);
    expect(result.status).toBe("stretch");

    const relaxed = calculateRequiredFutureGpa({
      currentCgpa: 3.4,
      targetCgpa: 3.7,
      completedCredits: 30,
      remainingCredits: 60,
      maxScale: 5.0,
    });
    // (3.7*90 - 3.4*30)/60 = (333 - 102)/60 = 3.85
    expect(relaxed.requiredFutureGpa).toBe(3.85);
    expect(relaxed.feasible).toBe(true);
    expect(relaxed.status).toBe("on_track");
  });

  it("supports 4.00 AUN and NBTE Polytechnic scales without cross-scale conversion", () => {
    const nbte = calculateRequiredFutureGpa({
      currentCgpa: 3.2,
      targetCgpa: 3.5,
      completedCredits: 40,
      remainingCredits: 40,
      maxScale: 4.0,
    });
    expect(nbte.requiredFutureGpa).toBe(3.8);
    expect(nbte.feasible).toBe(true);
    expect(nbte.assumptions[0]).toContain("4.00");

    expect(
      evaluateDegreeClassification(3.6, GRADING_PROFILES.poly_4_0_nbte.classifications)
    ).toBe("Distinction");
    expect(
      evaluateDegreeClassification(3.6, GRADING_PROFILES.uni_5_0_standard.classifications)
    ).toBe("Second Class Honours (Upper Division)");

    expect(scoreToGradePoint(75, GRADING_PROFILES.poly_4_0_nbte)).toEqual({
      grade: "A",
      points: 4.0,
    });
    expect(scoreToGradePoint(86, GRADING_PROFILES.uni_4_0_aun)).toEqual({
      grade: "A-",
      points: 3.7,
    });
  });

  it("computes exam readiness band and includes limitation note", () => {
    const ready = computeExamReadiness({
      avgAccuracyPct: 85,
      syllabusCoveragePct: 80,
      masteredTopicsCount: 8,
      totalTopicsCount: 10,
    });
    expect(ready.readinessPct).toBeGreaterThanOrEqual(75);
    expect(ready.band).toBe("Exam Ready");
    expect(ready.limitationNote).toContain("completed assessments");

    const early = computeExamReadiness({
      avgAccuracyPct: 30,
      syllabusCoveragePct: 20,
      masteredTopicsCount: 0,
      totalTopicsCount: 10,
    });
    expect(early.band).toBe("Early Stage");
  });
});
