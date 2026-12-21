"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import {
  getSidebarStateServerSnapshot,
  getSidebarStateSnapshot,
  subscribeToSidebarState,
} from "@/utils/browser-state";
import { SurveyGate } from "@/components/survey-gate";

export function ContentWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isCollapsed = useSyncExternalStore(
    subscribeToSidebarState,
    getSidebarStateSnapshot,
    getSidebarStateServerSnapshot
  );

  // Don't apply structural margins/paddings on landing, login, and survey pages
  const isAuthPage = pathname === "/" || pathname === "/login" || pathname === "/survey";

  return (
    <main 
      className={`flex-1 pb-[env(safe-area-inset-bottom)] md:pb-0 relative z-10 transition-all duration-300 ${
        isAuthPage ? "" : "pt-16 md:pt-0"
      } ${
        isAuthPage ? "" : isCollapsed ? "md:pl-20" : "md:pl-64"
      }`}
    >
      <SurveyGate />
      <div className="max-w-7xl mx-auto h-full w-full">
        {children}
      </div>
    </main>
  );
}
