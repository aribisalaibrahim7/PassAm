import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
  BUILTIN_INSTITUTIONS,
  getProgrammesForInstitution,
} from "@/lib/institutions/directory";
import type { InstitutionCategory } from "@/types/database";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const categoryParam = searchParams.get("category") as InstitutionCategory | null;

  try {
    const supabase = await createClient();
    const { data: rows } = await supabase
      .from("academic_programmes")
      .select("*")
      .eq("institution_id", id)
      .order("name", { ascending: true });

    if (Array.isArray(rows) && rows.length > 0) {
      return NextResponse.json({ programmes: rows });
    }
  } catch {
    // Fallback to built-in programme catalog
  }

  const inst = BUILTIN_INSTITUTIONS.find((item) => item.id === id);
  const category: InstitutionCategory =
    categoryParam ?? inst?.category ?? "university";

  return NextResponse.json({
    programmes: getProgrammesForInstitution(id, category),
  });
}
