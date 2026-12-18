import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { requireStudentStrict } from "@/lib/api/auth";
import { apiError, handleZodError } from "@/lib/api/errors";
import {
  getNigerianInstitutionDirectory,
  searchInstitutions,
} from "@/lib/institutions/directory";
import { submitInstitutionSchema } from "@/lib/validation/schemas";
import type { InstitutionRecord } from "@/types/database";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") ?? "";
  const category = searchParams.get("category") ?? "all";
  const ownership = searchParams.get("ownership") ?? "all";
  const state = searchParams.get("state") ?? "all";
  const forceRefresh = searchParams.get("refresh") === "true";

  const directory = await getNigerianInstitutionDirectory({ forceRefresh });

  // Merge verified and user-submitted institutions stored in Supabase when migrated
  const mergedMap = new Map<string, InstitutionRecord>();
  for (const inst of directory.institutions) {
    mergedMap.set(inst.id, inst);
  }

  try {
    const supabase = await createClient();
    const { data: rows } = await supabase
      .from("institutions")
      .select("*")
      .limit(400);
    if (Array.isArray(rows)) {
      for (const row of rows) {
        const rec: InstitutionRecord = {
          id: String(row.id),
          name: String(row.name),
          short_name: String(row.short_name ?? ""),
          aliases: Array.isArray(row.aliases) ? row.aliases.map(String) : [],
          category: row.category,
          ownership: row.ownership ?? "unknown",
          state: String(row.state ?? ""),
          regulator: row.regulator ?? "manual",
          website: String(row.website ?? ""),
          is_verified: Boolean(row.is_verified),
          source_url: typeof row.source_url === "string" ? row.source_url : undefined,
          last_synced_at:
            typeof row.last_synced_at === "string" ? row.last_synced_at : null,
        };
        mergedMap.set(rec.id, rec);
      }
    }
  } catch {
    // Table may not be migrated yet in standalone/demo setups
  }

  const all = Array.from(mergedMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  const filtered = searchInstitutions(all, { q, category, ownership, state });

  return NextResponse.json({
    institutions: filtered.slice(0, 150),
    total: filtered.length,
    liveSourcesSynced: directory.liveSourcesSynced,
    syncedAt: directory.syncedAt,
  });
}

export async function POST(req: Request) {
  const auth = await requireStudentStrict();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = submitInstitutionSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const payload = parsed.data;

  try {
    const { data, error } = await supabase
      .from("institutions")
      .insert({
        name: payload.name,
        short_name: payload.short_name,
        aliases: [],
        category: payload.category,
        ownership: payload.ownership,
        state: payload.state,
        regulator: "manual",
        website: payload.website,
        is_verified: false,
        submitted_by: user.id,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") {
        // Fallback so onboarding doesn't stall before SQL migration is applied
        return NextResponse.json(
          {
            institution: {
              id: crypto.randomUUID(),
              name: payload.name,
              short_name: payload.short_name,
              aliases: [],
              category: payload.category,
              ownership: payload.ownership,
              state: payload.state,
              regulator: "manual",
              website: payload.website,
              is_verified: false,
            },
            pendingMigration: true,
          },
          { status: 201 }
        );
      }
      return apiError(500, "INTERNAL_ERROR", error.message);
    }

    return NextResponse.json({ institution: data }, { status: 201 });
  } catch {
    return apiError(500, "INTERNAL_ERROR", "Failed to save institution submission.");
  }
}
