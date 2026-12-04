import type { QuestionDifficulty } from "@/types/database";

export interface ParsedCsvQuestion {
  prompt: string;
  options: string[];
  correct_option: number;
  difficulty: QuestionDifficulty;
  explanation: string;
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseCorrectOptionIndex(raw: string, optionCount: number): number {
  const cleaned = raw.trim().toUpperCase();
  const letterMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, E: 4 };
  if (cleaned in letterMap) {
    return Math.min(letterMap[cleaned], Math.max(optionCount - 1, 0));
  }
  const num = Number(cleaned);
  if (Number.isInteger(num) && num >= 0 && num < optionCount) {
    return num;
  }
  return 0;
}

function normalizeDifficulty(raw: string | undefined): QuestionDifficulty {
  const val = (raw ?? "").trim().toLowerCase();
  if (val === "easy" || val === "hard") return val;
  return "medium";
}

/**
 * Parses CSV lines into objective questions.
 * Expected columns: prompt, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation
 */
export function parseQuestionCsv(csvText: string): {
  questions: ParsedCsvQuestion[];
  errors: string[];
} {
  const rawLines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) {
    return { questions: [], errors: ["CSV input is empty."] };
  }

  const firstCols = parseCsvLine(rawLines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCols.includes("prompt") ||
    firstCols.includes("question") ||
    firstCols.includes("option_a");

  const startIdx = hasHeader ? 1 : 0;
  const questions: ParsedCsvQuestion[] = [];
  const errors: string[] = [];

  for (let i = startIdx; i < rawLines.length; i++) {
    const cols = parseCsvLine(rawLines[i]);
    const prompt = cols[0] ?? "";
    const options = [cols[1], cols[2], cols[3], cols[4]].filter(
      (opt): opt is string => Boolean(opt && opt.trim().length > 0)
    );

    if (!prompt || options.length < 2) {
      errors.push(`Row ${i + 1}: requires a prompt and at least 2 options.`);
      continue;
    }

    const correct_option = parseCorrectOptionIndex(cols[5] ?? "A", options.length);
    const difficulty = normalizeDifficulty(cols[6]);
    const explanation = cols[7] ?? "";

    questions.push({
      prompt,
      options,
      correct_option,
      difficulty,
      explanation,
    });
  }

  return { questions, errors };
}
