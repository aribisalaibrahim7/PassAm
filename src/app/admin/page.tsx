import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { AdminClient } from "./admin-client";

export default async function AdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name, email")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    redirect("/dashboard");
  }

  return (
    <AdminClient
      adminName={profile.full_name || user.email || "Admin"}
      adminEmail={profile.email || user.email || ""}
    />
  );
}
