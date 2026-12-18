import { describe, expect, it } from "vitest";
import { extractSyllabusDeterministically } from "@/lib/syllabus/syllabus-extractor";

describe("Deterministic syllabus extractor", () => {
  it("extracts course code, modules, bullets, and high confidence from structured outlines", () => {
    const raw = `
      CSC 201: Computer Programming II
      Module 1: Object-Oriented Design
      - Classes, objects and encapsulation
      - Inheritance and polymorphism
      Module 2: Data Structures in Practice
      - Linked lists and stacks
      - Recursion and complexity
    `;

    const result = extractSyllabusDeterministically({ rawText: raw });
    expect(result.course_code).toBe("CSC 201");
    expect(result.topics.length).toBe(2);
    expect(result.topics[0].title).toBe("Object-Oriented Design");
    expect(result.topics[0].subtopics).toEqual([
      "Classes, objects and encapsulation",
      "Inheritance and polymorphism",
    ]);
    expect(result.extraction_confidence).toBeGreaterThanOrEqual(0.75);
  });

  it("emits review warnings without inventing topics for unstructured paragraphs", () => {
    const messy =
      "Students are expected to attend lectures regularly and complete all laboratory exercises before the final examination period begins.";
    const result = extractSyllabusDeterministically({
      rawText: messy,
      fallbackCourseTitle: "General Physics",
    });

    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.topics.every((t) => t.needs_review)).toBe(true);
    expect(result.extraction_confidence).toBeLessThan(0.75);
  });
});
