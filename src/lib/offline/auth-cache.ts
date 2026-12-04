import { createClient } from "@/utils/supabase/client";
import { cacheUserIdentity, getCachedUserIdentity, type CachedUserIdentity } from "./db";

/**
 * Resolves the active user identity, caching Supabase sessions into IndexedDB
 * so offline pages still work if connectivity drops or the JWT expires offline.
 */
export async function resolveOfflineUser(): Promise<CachedUserIdentity | null> {
  if (typeof window === "undefined") return null;

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const identity: CachedUserIdentity = {
        userId: user.id,
        email: user.email ?? "",
        name: user.user_metadata?.name ?? user.email?.split("@")[0] ?? "Student",
        isDemo: false,
        cachedAt: new Date().toISOString(),
      };
      await cacheUserIdentity(identity);
      return identity;
    }
  } catch {
    // Offline or network error — fall back to cached identity
  }

  const cached = await getCachedUserIdentity();
  if (cached) return cached;

  const isDemo = document.cookie
    .split(";")
    .some((part) => part.trim() === "passam_demo_session=true");
  if (isDemo) {
    return {
      userId: "demo",
      email: "student@passam.app",
      name: "Demo Student",
      isDemo: true,
      cachedAt: new Date().toISOString(),
    };
  }

  return null;
}
