import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";

export async function GET(req: Request) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();

  let query = auth.session.supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (q) {
    query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
  }

  const { data, error } = await query;
  if (error) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load users.");
  }

  return NextResponse.json({ users: data ?? [] });
}
