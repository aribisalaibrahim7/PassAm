import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/utils/supabase/server";
import { apiError, handleZodError } from "@/lib/api/errors";
import { checkRateLimit, getClientRateKey } from "@/lib/api/rate-limit";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(200),
});

export async function POST(req: Request) {
  const rate = checkRateLimit(getClientRateKey(req, null, "v1-auth-login"), 10, 60_000);
  if (!rate.allowed) return rate.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error || !data.user) {
    return apiError(401, "UNAUTHORIZED", error?.message ?? "Invalid credentials.");
  }

  return NextResponse.json({
    user: {
      id: data.user.id,
      email: data.user.email,
      name: data.user.user_metadata?.name ?? data.user.email?.split("@")[0] ?? "Student",
    },
  });
}
