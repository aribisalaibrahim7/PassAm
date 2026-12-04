import { describe, expect, it } from "vitest";
import { parseQuestionCsv } from "@/lib/admin/csv";

describe("CSV question bank parser", () => {
  it("parses headered CSV with quoted commas and letter/number answer keys", () => {
    const csv = [
      "prompt,option_a,option_b,option_c,option_d,correct_option,difficulty,explanation",
      '"What is 2 + 2, in base 10?","3","4","5","6",B,easy,"Basic addition."',
      '"Which unit measures current?","Volt","Ohm","Ampere","Watt",2,hard,"Current is in Amperes."',
    ].join("\n");

    const { questions, errors } = parseQuestionCsv(csv);
    expect(errors).toHaveLength(0);
    expect(questions).toHaveLength(2);
    expect(questions[0]).toEqual({
      prompt: "What is 2 + 2, in base 10?",
      options: ["3", "4", "5", "6"],
      correct_option: 1,
      difficulty: "easy",
      explanation: "Basic addition.",
    });
    expect(questions[1].correct_option).toBe(2);
    expect(questions[1].difficulty).toBe("hard");
  });

  it("reports malformed rows while keeping valid rows", () => {
    const csv = [
      "prompt,option_a,option_b,option_c,option_d,correct_option",
      '"Missing options","OnlyOne","","","","A"',
      '"Valid question","Yes","No","","","A"',
    ].join("\n");

    const { questions, errors } = parseQuestionCsv(csv);
    expect(questions).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Row 2");
  });
});
