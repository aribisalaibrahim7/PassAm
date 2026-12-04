import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export async function POST() {
  const cookieStore = await cookies();
  ["passam_demo_session", "passam_demo_profile", "passam_demo_survey"].forEach((name) => {
    cookieStore.set(name, "", { path: "/", maxAge: -1 });
  });

  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch {
    // Ignore if no active Supabase session
  }

  return NextResponse.json({ ok: true });
}
