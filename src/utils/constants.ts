import type { StudentCategory, UserTrack } from "@/types/database";

export const SECONDARY_CLASS_LEVELS = [
  "JSS 1",
  "JSS 2",
  "JSS 3",
  "SS 1",
  "SS 2",
  "SS 3",
  "Exam candidate",
  "Other",
] as const;

export const EXAM_PREP_TARGETS = ["WAEC", "NECO", "JAMB", "Other"] as const;

export const STUDENT_CATEGORIES: Array<{
  value: StudentCategory;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: "university",
    label: "University Student",
    shortLabel: "University",
    description: "Undergraduate or postgraduate · CGPA, courses, semesters",
  },
  {
    value: "polytechnic",
    label: "Polytechnic / College Student",
    shortLabel: "Polytechnic",
    description: "ND, HND & technical programmes · institution grading rules",
  },
  {
    value: "college_of_education",
    label: "College of Education",
    shortLabel: "Col. of Ed.",
    description: "NCE & B.Ed. teacher training programmes",
  },
  {
    value: "secondary",
    label: "Secondary School Student",
    shortLabel: "Secondary",
    description: "JSS 1–3 & SS 1–3 · class subjects and term targets",
  },
  {
    value: "external_exam",
    label: "External Exam Candidate",
    shortLabel: "WAEC / JAMB",
    description: "WAEC, NECO & JAMB UTME candidates · target scores",
  },
];

export const NIGERIAN_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue",
  "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT Abuja",
  "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara",
  "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers",
  "Sokoto", "Taraba", "Yobe", "Zamfara",
] as const;

export const EXTERNAL_CANDIDATE_STATUSES = [
  "School candidate",
  "Private candidate",
  "Repeat candidate",
] as const;

export const STANDARD_SUBJECTS_BY_EXAM = [
  "Use of English",
  "Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "Economics",
  "Government",
  "Literature in English",
  "Christian Religious Studies",
  "Islamic Studies",
  "Agricultural Science",
  "Commerce",
  "Financial Accounting",
  "Geography",
  "Civic Education",
] as const;

export function categoryToTrack(category: StudentCategory | string | undefined): UserTrack {
  if (category === "secondary" || category === "external_exam") {
    return "exam_prep";
  }
  return "university";
}

export function getLevelsForCategory(
  category: StudentCategory,
  durationYears = 4
): string[] {
  if (category === "polytechnic") {
    return ["ND I", "ND II", "HND I", "HND II"];
  }
  if (category === "college_of_education") {
    return ["NCE I", "NCE II", "NCE III", "B.Ed. 100L", "B.Ed. 200L", "B.Ed. 300L", "B.Ed. 400L"];
  }
  if (category === "secondary") {
    return ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"];
  }
  if (category === "external_exam") {
    return ["School candidate", "Private candidate", "Repeat candidate"];
  }
  const years = Math.min(Math.max(durationYears, 3), 6);
  const levels: string[] = [];
  for (let y = 1; y <= years; y += 1) {
    levels.push(`${y * 100}L`);
  }
  levels.push("Postgraduate");
  return levels;
}
