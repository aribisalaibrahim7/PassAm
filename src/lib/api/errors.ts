import { NextResponse } from "next/server";
import { ZodError } from "zod";

export type ApiErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "RATE_LIMITED"
  | "QUOTA_EXCEEDED"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export function apiError(
  status: number,
  code: ApiErrorCode,
  message: string,
  details: unknown[] = [],
  headers?: HeadersInit
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        details,
      },
    },
    { status, headers }
  );
}

export function handleZodError(err: ZodError) {
  const details = err.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
  return apiError(422, "VALIDATION_ERROR", "Invalid request payload", details);
}

export function parsePaginationParams(url: string) {
  const { searchParams } = new URL(url);
  const rawLimit = Number(searchParams.get("limit") ?? "20");
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50) : 20;
  const cursor = searchParams.get("cursor") || null;
  return { limit, cursor, searchParams };
}
