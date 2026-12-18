import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getGradingProfileForInstitution } from "@/lib/institutions/directory";
import type { StudentCategory } from "@/types/database";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const category = (searchParams.get("category") ?? undefined) as
    | StudentCategory
    | undefined;

  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("grading_profiles")
      .select("*")
      .eq("institution_id", id)
      .order("is_verified", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (data) {
      return NextResponse.json({ gradingProfile: data });
    }
  } catch {
    // Fallback to verified regulator grading profiles
  }

  return NextResponse.json({
    gradingProfile: getGradingProfileForInstitution(id, category),
  });
}
