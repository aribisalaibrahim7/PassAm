import type { GeneratedAdaptiveQuestion } from "@/lib/assessments/generator";

export interface StoredExamSession {
  userId: string;
  createdAt: number;
  questions: GeneratedAdaptiveQuestion[];
}

// Server-side key vault for timed exam simulations so answer keys are never leaked prior to submission
const examKeyVault = new Map<string, StoredExamSession>();

export function storeExamSession(examToken: string, session: StoredExamSession): void {
  const now = Date.now();
  for (const [k, v] of examKeyVault.entries()) {
    if (now - v.createdAt > 6 * 60 * 60 * 1000) {
      examKeyVault.delete(k);
    }
  }
  examKeyVault.set(examToken, session);
}

export function getStoredExamSession(examToken: string): StoredExamSession | null {
  const now = Date.now();
  for (const [k, v] of examKeyVault.entries()) {
    if (now - v.createdAt > 6 * 60 * 60 * 1000) {
      examKeyVault.delete(k);
    }
  }
  return examKeyVault.get(examToken) ?? null;
}
