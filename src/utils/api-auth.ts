import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export interface ApiAuthResult {
  authorized: boolean;
  isDemo: boolean;
  userId: string | null;
  response?: NextResponse;
}

/**
 * Verifies that an incoming API request belongs to either an authenticated
 * Supabase user or an active PassAm demo session.
 */
export async function requireApiAuth(req: Request): Promise<ApiAuthResult> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      return { authorized: true, isDemo: false, userId: user.id };
    }
  } catch (err) {
    console.error("API auth check failed:", err);
  }

  const cookieHeader = req.headers.get("cookie") ?? "";
  const isDemo = cookieHeader
    .split(";")
    .some((part) => part.trim() === "passam_demo_session=true");

  if (isDemo) {
    return { authorized: true, isDemo: true, userId: null };
  }

  return {
    authorized: false,
    isDemo: false,
    userId: null,
    response: NextResponse.json(
      { error: "Unauthorized. Please sign in to continue." },
      { status: 401 }
    ),
  };
}
