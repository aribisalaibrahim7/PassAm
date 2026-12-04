import { apiError } from "./errors";

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

/**
 * Simple in-memory sliding-window rate limiter per key (userId or IP + route).
 * Good as a first-line guard on serverless instances; pair with DB quotas for AI.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: true } | { allowed: false; response: ReturnType<typeof apiError> } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const entry = buckets.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSec = Math.max(Math.ceil((oldest + windowMs - now) / 1000), 1);
    buckets.set(key, entry);
    return {
      allowed: false,
      response: apiError(
        429,
        "RATE_LIMITED",
        `Too many requests. Retry in ${retryAfterSec}s.`,
        [],
        { "Retry-After": String(retryAfterSec) }
      ),
    };
  }

  entry.timestamps.push(now);
  buckets.set(key, entry);

  // Prevent unbounded memory growth across long-lived processes
  if (buckets.size > 2000) {
    for (const [k, b] of buckets.entries()) {
      if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] <= cutoff) {
        buckets.delete(k);
      }
    }
  }

  return { allowed: true };
}

export function getClientRateKey(req: Request, userId: string | null, scope: string): string {
  if (userId) return `${scope}:user:${userId}`;
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return `${scope}:ip:${forwarded}`;
}
