import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";

export async function GET(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  const { user, isDemo, role } = auth.session;
  return NextResponse.json({
    authenticated: true,
    isDemo,
    role,
    user: user
      ? {
          id: user.id,
          email: user.email,
          name: user.user_metadata?.name ?? user.email?.split("@")[0] ?? "Student",
        }
      : {
          id: null,
          email: "student@passam.app",
          name: "Demo Student",
        },
  });
}
