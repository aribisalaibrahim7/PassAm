import { NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/api/auth";
import { writeAdminAuditLog } from "@/lib/admin/audit";
import { apiError, handleZodError } from "@/lib/api/errors";
import { adminSubjectSchema, adminTopicSchema } from "@/lib/validation/schemas";

export async function GET() {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  const { supabase } = auth.session;
  const [{ data: subjects, error: sErr }, { data: topics, error: tErr }] = await Promise.all([
    supabase.from("subjects").select("*").order("position", { ascending: true }),
    supabase.from("topics").select("*").order("position", { ascending: true }),
  ]);

  if (sErr || tErr) {
    return apiError(500, "INTERNAL_ERROR", "Failed to load curriculum taxonomy.");
  }

  return NextResponse.json({ subjects: subjects ?? [], topics: topics ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  let body: { kind?: string };
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const { supabase, user } = auth.session;

  if (body.kind === "topic") {
    const parsed = adminTopicSchema.safeParse(body);
    if (!parsed.success) return handleZodError(parsed.error);

    const { data, error } = await supabase
      .from("topics")
      .insert(parsed.data)
      .select("*")
      .single();

    if (error) return apiError(500, "INTERNAL_ERROR", error.message);

    await writeAdminAuditLog(supabase, {
      actorId: user.id,
      action: "topic.created",
      entity: "topic",
      entityId: data.id,
      details: parsed.data,
    });
    return NextResponse.json({ topic: data }, { status: 201 });
  }

  const parsed = adminSubjectSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { data, error } = await supabase
    .from("subjects")
    .insert(parsed.data)
    .select("*")
    .single();

  if (error) return apiError(500, "INTERNAL_ERROR", error.message);

  await writeAdminAuditLog(supabase, {
    actorId: user.id,
    action: "subject.created",
    entity: "subject",
    entityId: data.id,
    details: parsed.data,
  });
  return NextResponse.json({ subject: data }, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  let body: { id?: string; is_published?: boolean };
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  if (!body.id || typeof body.is_published !== "boolean") {
    return apiError(400, "VALIDATION_ERROR", "Subject id and is_published boolean are required.");
  }

  const { supabase, user } = auth.session;
  const { data, error } = await supabase
    .from("subjects")
    .update({ is_published: body.is_published })
    .eq("id", body.id)
    .select("*")
    .maybeSingle();

  if (error) return apiError(500, "INTERNAL_ERROR", error.message);
  if (!data) return apiError(404, "NOT_FOUND", "Subject not found.");

  await writeAdminAuditLog(supabase, {
    actorId: user.id,
    action: "subject.updated",
    entity: "subject",
    entityId: body.id,
    details: { is_published: body.is_published },
  });

  return NextResponse.json({ subject: data });
}

export async function DELETE(req: Request) {
  const auth = await requireAdminAuth();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const kind = searchParams.get("kind") ?? "subject";

  if (!id) {
    return apiError(400, "VALIDATION_ERROR", "id query parameter is required.");
  }

  const { supabase, user } = auth.session;
  const table = kind === "topic" ? "topics" : "subjects";
  const { error } = await supabase.from(table).delete().eq("id", id);

  if (error) return apiError(500, "INTERNAL_ERROR", error.message);

  await writeAdminAuditLog(supabase, {
    actorId: user.id,
    action: `${kind}.deleted`,
    entity: kind,
    entityId: id,
  });

  return NextResponse.json({ ok: true });
}
