import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/utils/supabase/server";
import { apiError, handleZodError } from "@/lib/api/errors";
import { checkRateLimit, getClientRateKey } from "@/lib/api/rate-limit";

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(200),
  full_name: z.string().trim().min(1).max(120),
  track: z.enum(["university", "exam_prep"]).default("university"),
  university: z.string().trim().max(160).optional(),
  class_level: z.string().trim().max(60).optional(),
  target_exam: z.string().trim().max(60).optional(),
});

export async function POST(req: Request) {
  const rate = checkRateLimit(getClientRateKey(req, null, "v1-auth-register"), 5, 60_000);
  if (!rate.allowed) return rate.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) return handleZodError(parsed.error);

  const { email, password, full_name, track, university, class_level, target_exam } = parsed.data;
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
      data: {
        name: full_name,
        track,
        university: university ?? "",
        class_level: class_level ?? "",
        target_exam: target_exam ?? "",
      },
    },
  });

  if (error) {
    return apiError(400, "VALIDATION_ERROR", error.message);
  }

  return NextResponse.json(
    {
      user: data.user ? { id: data.user.id, email: data.user.email } : null,
      requires_verification: !data.session,
    },
    { status: 201 }
  );
}
