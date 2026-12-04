import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { apiError } from "./errors";
import type { UserRole } from "@/types/database";

export interface StudentSession {
  supabase: SupabaseClient;
  user: User;
  role: UserRole;
}

export interface FlexibleSession {
  supabase: SupabaseClient;
  user: User | null;
  isDemo: boolean;
  role: UserRole;
}

async function resolveUserRole(supabase: SupabaseClient, userId: string): Promise<UserRole> {
  try {
    const { data } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();
    if (data?.role === "admin") return "admin";
  } catch {
    // Profiles table may not be migrated yet in older environments
  }
  return "student";
}

/**
 * Requires a verified Supabase Auth user (no demo cookie bypass).
 * Use for database-backed mutations, idempotent quiz submissions, and quotas.
 */
export async function requireStudentStrict(): Promise<
  { ok: true; session: StudentSession } | { ok: false; response: ReturnType<typeof apiError> }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      response: apiError(401, "UNAUTHORIZED", "Authentication required."),
    };
  }

  const role = await resolveUserRole(supabase, user.id);
  return { ok: true, session: { supabase, user, role } };
}

/**
 * Allows either a verified Supabase user OR an active demo session cookie.
 */
export async function requireStudentOrDemo(req: Request): Promise<
  { ok: true; session: FlexibleSession } | { ok: false; response: ReturnType<typeof apiError> }
> {
  const supabase = await createClient();
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const role = await resolveUserRole(supabase, user.id);
      return { ok: true, session: { supabase, user, isDemo: false, role } };
    }
  } catch (err) {
    console.error("Supabase auth lookup failed:", err);
  }

  const cookieHeader = req.headers.get("cookie") ?? "";
  const isDemo = cookieHeader
    .split(";")
    .some((part) => part.trim() === "passam_demo_session=true");

  if (isDemo) {
    return {
      ok: true,
      session: { supabase, user: null, isDemo: true, role: "student" },
    };
  }

  return {
    ok: false,
    response: apiError(401, "UNAUTHORIZED", "Authentication required."),
  };
}

/**
 * Requires an authenticated admin user (`profiles.role === 'admin'`).
 */
export async function requireAdminAuth(): Promise<
  { ok: true; session: StudentSession } | { ok: false; response: ReturnType<typeof apiError> }
> {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth;

  if (auth.session.role !== "admin") {
    return {
      ok: false,
      response: apiError(403, "FORBIDDEN", "Administrator privileges required."),
    };
  }

  return auth;
}
