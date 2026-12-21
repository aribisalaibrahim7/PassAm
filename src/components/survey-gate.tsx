"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { readDemoSurveyStorage } from "@/utils/demo-storage";
import { setPassamCookie } from "@/utils/cookies";

const LOCKED_PREFIXES = [
  "/dashboard",
  "/study",
  "/curriculum",
  "/study-plan",
  "/analytics",
  "/assessments",
  "/revision",
  "/resources",
  "/quizzes",
  "/profile",
  "/library",
  "/results",
  "/take",
];

/**
 * Client-side reinforcement of the first-time signup survey lock so client
 * navigations and Demo/Offline sessions always complete onboarding first.
 */
export function SurveyGate() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const isLockedPath = LOCKED_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
    if (!isLockedPath) return;

    const demoSurvey = readDemoSurveyStorage();
    const hasCookie = document.cookie
      .split(";")
      .some((c) => c.trim() === "passam_survey_done=true");

    if (demoSurvey.hasTakenSurvey && !hasCookie) {
      setPassamCookie("passam_survey_done", "true", 365);
      return;
    }

    const isDemo = document.cookie
      .split(";")
      .some((c) => c.trim() === "passam_demo_session=true");

    if (isDemo && !demoSurvey.hasTakenSurvey && !hasCookie) {
      router.replace("/survey");
    }
  }, [pathname, router]);

  return null;
}
