import type { SupabaseClient } from "@supabase/supabase-js";

export async function writeAdminAuditLog(
  supabase: SupabaseClient,
  params: {
    actorId: string;
    action: string;
    entity: string;
    entityId?: string;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    await supabase.from("audit_logs").insert({
      actor_id: params.actorId,
      action: params.action,
      entity: params.entity,
      entity_id: params.entityId ?? "",
      details: params.details ?? {},
    });
  } catch (err) {
    console.warn("Failed to write audit log:", err);
  }
}
