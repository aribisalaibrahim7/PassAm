import type { DegreeClassification, GradingProfileRecord } from "@/types/database";

export interface CgpaTrajectoryInput {
  currentCgpa: number;
  targetCgpa: number;
  completedCredits: number;
  remainingCredits: number;
  maxScale: number;
}

export interface CgpaTrajectoryResult {
  currentCgpa: number;
  targetCgpa: number;
  maxScale: number;
  completedCredits: number;
  remainingCredits: number;
  requiredFutureGpa: number | null;
  feasible: boolean;
  status: "achieved" | "on_track" | "stretch" | "exceeds_scale" | "needs_credits";
  summary: string;
  assumptions: string[];
}

export function calculateRequiredFutureGpa(input: CgpaTrajectoryInput): CgpaTrajectoryResult {
  const maxScale = Math.max(input.maxScale || 5.0, 1);
  const currentCgpa = Math.min(Math.max(input.currentCgpa || 0, 0), maxScale);
  const targetCgpa = Math.min(Math.max(input.targetCgpa || 0, 0), maxScale);
  const completedCredits = Math.max(input.completedCredits || 0, 0);
  const remainingCredits = Math.max(input.remainingCredits || 0, 0);

  const assumptions = [
    `Uses an unmodified ${maxScale.toFixed(2)} grading scale (no cross-institution conversion).`,
    `Assumes ${completedCredits} completed credit unit(s) and ${remainingCredits} remaining credit unit(s).`,
  ];

  if (remainingCredits <= 0) {
    return {
      currentCgpa,
      targetCgpa,
      maxScale,
      completedCredits,
      remainingCredits,
      requiredFutureGpa: null,
      feasible: currentCgpa >= targetCgpa,
      status: currentCgpa >= targetCgpa ? "achieved" : "needs_credits",
      summary:
        currentCgpa >= targetCgpa
          ? `Your current CGPA (${currentCgpa.toFixed(2)}) already meets your target (${targetCgpa.toFixed(2)}).`
          : "Add your remaining credit units so PassAm can calculate your required semester GPA.",
      assumptions,
    };
  }

  const earnedPoints = currentCgpa * completedCredits;
  const totalCredits = completedCredits + remainingCredits;
  const targetTotalPoints = targetCgpa * totalCredits;
  const rawRequired = (targetTotalPoints - earnedPoints) / remainingCredits;
  const requiredFutureGpa = Math.round(Math.max(rawRequired, 0) * 100) / 100;

  if (currentCgpa >= targetCgpa && targetCgpa > 0) {
    return {
      currentCgpa,
      targetCgpa,
      maxScale,
      completedCredits,
      remainingCredits,
      requiredFutureGpa,
      feasible: true,
      status: "achieved",
      summary: `You are currently at ${currentCgpa.toFixed(2)}/${maxScale.toFixed(2)}. Maintaining at least ${requiredFutureGpa.toFixed(2)} across your remaining ${remainingCredits} units keeps you at or above ${targetCgpa.toFixed(2)}.`,
      assumptions,
    };
  }

  if (requiredFutureGpa > maxScale) {
    const maxPossibleCgpa =
      Math.round(((earnedPoints + maxScale * remainingCredits) / totalCredits) * 100) / 100;
    return {
      currentCgpa,
      targetCgpa,
      maxScale,
      completedCredits,
      remainingCredits,
      requiredFutureGpa,
      feasible: false,
      status: "exceeds_scale",
      summary: `Reaching ${targetCgpa.toFixed(2)} requires ${requiredFutureGpa.toFixed(2)}, which exceeds the ${maxScale.toFixed(2)} maximum scale. A perfect ${maxScale.toFixed(2)} across ${remainingCredits} remaining units reaches ${maxPossibleCgpa.toFixed(2)}.`,
      assumptions,
    };
  }

  const gapToMax = maxScale - requiredFutureGpa;
  const status = gapToMax < 0.35 ? "stretch" : "on_track";

  return {
    currentCgpa,
    targetCgpa,
    maxScale,
    completedCredits,
    remainingCredits,
    requiredFutureGpa,
    feasible: true,
    status,
    summary: `Your target is ${targetCgpa.toFixed(2)}/${maxScale.toFixed(2)}. Based on ${completedCredits} completed units and ${remainingCredits} remaining units, you need an average GPA of ${requiredFutureGpa.toFixed(2)} across your remaining courses.`,
    assumptions,
  };
}

export function evaluateDegreeClassification(
  cgpa: number,
  classifications: DegreeClassification[]
): string {
  const sorted = [...classifications].sort((a, b) => b.minGpa - a.minGpa);
  const match = sorted.find((c) => cgpa >= c.minGpa);
  return match ? match.label : "Below Pass Threshold";
}

export function scoreToGradePoint(
  scorePct: number,
  profile: GradingProfileRecord
): { grade: string; points: number } {
  const sorted = [...profile.grade_bands].sort((a, b) => b.minScore - a.minScore);
  const match = sorted.find((b) => scorePct >= b.minScore);
  return match ? { grade: match.grade, points: match.points } : { grade: "F", points: 0 };
}

export function computeExamReadiness(params: {
  avgAccuracyPct: number;
  syllabusCoveragePct: number;
  masteredTopicsCount: number;
  totalTopicsCount: number;
}): {
  readinessPct: number;
  band: "Exam Ready" | "Building Momentum" | "Early Stage";
  limitationNote: string;
} {
  const masteryRatio =
    params.totalTopicsCount > 0
      ? (params.masteredTopicsCount / params.totalTopicsCount) * 100
      : 0;
  const readinessPct = Math.round(
    params.avgAccuracyPct * 0.45 +
      params.syllabusCoveragePct * 0.25 +
      masteryRatio * 0.3
  );
  const band =
    readinessPct >= 75
      ? "Exam Ready"
      : readinessPct >= 45
        ? "Building Momentum"
        : "Early Stage";

  return {
    readinessPct,
    band,
    limitationNote:
      "Readiness blends topic accuracy, verified mastery, and syllabus coverage from completed assessments; timed mocks strengthen accuracy.",
  };
}
