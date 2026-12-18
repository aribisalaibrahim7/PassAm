import type { AssessmentBlueprintRecord, StudentCategory } from "@/types/database";

export const DEFAULT_ASSESSMENT_BLUEPRINTS: AssessmentBlueprintRecord[] = [
  {
    id: "bp-uni-70-30",
    name: "University Standard (70% Objective / 30% Theory)",
    student_category: "university",
    objective_pct: 70,
    theory_pct: 30,
    question_count: 20,
    duration_minutes: 40,
    rules: { negative_marking: false },
  },
  {
    id: "bp-uni-40-60",
    name: "Departmental Theory-Heavy (40% Objective / 60% Theory)",
    student_category: "university",
    objective_pct: 40,
    theory_pct: 60,
    question_count: 15,
    duration_minutes: 45,
    rules: { negative_marking: false },
  },
  {
    id: "bp-poly-60-40",
    name: "Polytechnic Applied Assessment (60% Objective / 40% Theory)",
    student_category: "polytechnic",
    objective_pct: 60,
    theory_pct: 40,
    question_count: 20,
    duration_minutes: 40,
    rules: { negative_marking: false },
  },
  {
    id: "bp-coe-50-50",
    name: "College of Education Mixed (50% Objective / 50% Theory)",
    student_category: "college_of_education",
    objective_pct: 50,
    theory_pct: 50,
    question_count: 20,
    duration_minutes: 40,
    rules: { negative_marking: false },
  },
  {
    id: "bp-jamb-cbt",
    name: "JAMB UTME CBT Simulation (100% Objective)",
    student_category: "external_exam",
    objective_pct: 100,
    theory_pct: 0,
    question_count: 30,
    duration_minutes: 30,
    rules: { negative_marking: false },
  },
  {
    id: "bp-waec-neco",
    name: "WAEC / NECO Paper Split (60% Objective / 40% Essay)",
    student_category: "secondary",
    objective_pct: 60,
    theory_pct: 40,
    question_count: 25,
    duration_minutes: 45,
    rules: { negative_marking: false },
  },
];

export function getBlueprintsForCategory(
  category: StudentCategory
): AssessmentBlueprintRecord[] {
  const matched = DEFAULT_ASSESSMENT_BLUEPRINTS.filter(
    (b) => b.student_category === category
  );
  return matched.length > 0 ? matched : DEFAULT_ASSESSMENT_BLUEPRINTS;
}

export function computeBlueprintCounts(
  totalQuestions: number,
  objectivePct: number
): { objectiveCount: number; theoryCount: number } {
  const clampedTotal = Math.max(1, Math.min(60, Math.round(totalQuestions)));
  const clampedObjPct = Math.max(0, Math.min(100, Math.round(objectivePct)));
  const objectiveCount = Math.round((clampedTotal * clampedObjPct) / 100);
  const theoryCount = Math.max(0, clampedTotal - objectiveCount);
  return { objectiveCount, theoryCount };
}
