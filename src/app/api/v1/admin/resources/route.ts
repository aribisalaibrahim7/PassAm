import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/api/auth";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { apiError, handleZodError } from "@/lib/api/errors";
import { adminResourceSchema } from "@/lib/validation/schemas";

export async function GET() {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.session.supabase
    .from("resources")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return apiError(500, "INTERNAL_ERROR", "Failed to load resources.");
  return NextResponse.json({ resources: data ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = adminResourceSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { supabase, user } = auth.session;
  const contentMd = parsed.data.content_md ?? null;
  const sizeBytes = contentMd ? new TextEncoder().encode(contentMd).length : 0;

  const { data, error } = await supabase
    .from("resources")
    .insert({
      subject_id: parsed.data.subject_id ?? null,
      topic_id: parsed.data.topic_id ?? null,
      title: parsed.data.title,
      type: parsed.data.type,
      content_md: contentMd,
      external_url: parsed.data.external_url || null,
      size_bytes: sizeBytes,
      is_published: parsed.data.is_published,
    })
    .select("*")
    .single();

  if (error) return apiError(500, "INTERNAL_ERROR", error.message);

  await writeAdminAuditLog(supabase, {
    actorId: user.id,
    action: "resource.created",
    entity: "resource",
    entityId: data.id,
    details: { title: data.title, type: data.type },
  });

  return NextResponse.json({ resource: data }, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  let body: { id?: string; is_published?: boolean; title?: string; content_md?: string };
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  if (!body.id) return apiError(400, "VALIDATION_ERROR", "Resource id is required.");

  const updates: Record<string, unknown> = {};
  if (typeof body.is_published === "boolean") updates.is_published = body.is_published;
  if (typeof body.title === "string") updates.title = body.title.trim();
  if (typeof body.content_md === "string") {
    updates.content_md = body.content_md;
    updates.size_bytes = new TextEncoder().encode(body.content_md).length;
  }

  const { supabase, user } = auth.session;
  const { data, error } = await supabase
    .from("resources")
    .update(updates)
    .eq("id", body.id)
    .select("*")
    .maybeSingle();

  if (error) return apiError(500, "INTERNAL_ERROR", error.message);
  if (!data) return apiError(404, "NOT_FOUND", "Resource not found.");

  await writeAdminAuditLog(supabase, {
    actorId: user.id,
    action: "resource.updated",
    entity: "resource",
    entityId: body.id,
    details: updates,
  });

  return NextResponse.json({ resource: data });
}

export async function DELETE(req: Request) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return apiError(400, "VALIDATION_ERROR", "id query parameter is required.");

  const { supabase, user } = auth.session;
  const { error } = await supabase.from("resources").delete().eq("id", id);
  if (error) return apiError(500, "INTERNAL_ERROR", error.message);

  await writeAdminAuditLog(supabase, {
    actorId: user.id,
    action: "resource.deleted",
    entity: "resource",
    entityId: id,
  });

  return NextResponse.json({ ok: true });
}
