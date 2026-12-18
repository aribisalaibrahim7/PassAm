"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, MessageSquare, Library, User, BrainCircuit, Sparkles, Menu, X, HardDrive, BookOpen, Calendar, BarChart3, Shield, MoreHorizontal, BookMarked, RefreshCw } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { readCookieProfile } from "@/utils/cookies";
import {
  getOnlineStatusServerSnapshot,
  getOnlineStatusSnapshot,
  getSidebarStateServerSnapshot,
  getSidebarStateSnapshot,
  setSidebarState,
  subscribeToOnlineStatus,
  subscribeToSidebarState,
} from "@/utils/browser-state";
import { PWAInstallButton } from "@/components/pwa-install-button";

export function Navigation() {
  const pathname = usePathname();
  const [userState, setUserState] = useState<{ name: string; email: string; isDemo: boolean; isAdmin?: boolean } | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const drawerTriggerRef = useRef<HTMLButtonElement>(null);
  const isCollapsed = useSyncExternalStore(
    subscribeToSidebarState,
    getSidebarStateSnapshot,
    getSidebarStateServerSnapshot
  );
  const isOnline = useSyncExternalStore(
    subscribeToOnlineStatus,
    getOnlineStatusSnapshot,
    getOnlineStatusServerSnapshot
  );

  const supabase = createClient();

  useEffect(() => {
    async function checkUser() {
      // 1. Check Supabase
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          let isAdmin = false;
          try {
            const res = await fetch("/api/v1/auth/session", { cache: "no-store" });
            if (res.ok) {
              const sessionData = await res.json();
              isAdmin = sessionData?.role === "admin";
            }
          } catch {
            // Offline or unavailable
          }
          setUserState({
            name: user.user_metadata?.name || user.email?.split("@")[0] || "Student",
            email: user.email || "student@passam.app",
            isDemo: false,
            isAdmin,
          });
          return;
        }
      } catch (err) {
        console.error("Supabase user get error:", err);
      }

      // 2. Check Demo Cookie
      const isDemo = document.cookie.split(";").some((c) => c.trim() === "passam_demo_session=true");
      if (isDemo) {
        const cp = readCookieProfile();
        setUserState({
          name: cp.name || "Demo Student",
          email: "student@passam.app",
          isDemo: true,
        });
      } else {
        setUserState(null);
      }
    }

    checkUser();

    const handleProfileUpdate = () => checkUser();
    window.addEventListener("passam-profile-updated", handleProfileUpdate);

    // Subscribe to auth state updates
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      checkUser();
    });

    return () => {
      subscription.unsubscribe();
      window.removeEventListener("passam-profile-updated", handleProfileUpdate);
    };
  }, [supabase.auth]);

  useEffect(() => {
    document.documentElement.classList.toggle("sidebar-collapsed", isCollapsed);
  }, [isCollapsed]);

  useEffect(() => {
    if (!mobileDrawerOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawerCloseRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileDrawerOpen(false);
        drawerTriggerRef.current?.focus();
        return;
      }

      if (event.key !== "Tab" || !drawerRef.current) return;
      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileDrawerOpen]);

  const toggleSidebar = () => {
    const nextState = !isCollapsed;
    setSidebarState(nextState);
  };

  const navItems = [
    { name: "Dashboard", href: "/dashboard", icon: Home, mobile: true },
    { name: "My Curriculum", href: "/curriculum", icon: BookMarked, mobile: false },
    { name: "Study Hub", href: "/study", icon: MessageSquare, mobile: true },
    { name: "Assessments", href: "/assessments", icon: BrainCircuit, mobile: true },
    { name: "Revision", href: "/revision", icon: RefreshCw, mobile: false },
    { name: "Offline Quizzes", href: "/quizzes", icon: HardDrive, mobile: false },
    { name: "Study Plan", href: "/study-plan", icon: Calendar, mobile: false },
    { name: "Analytics", href: "/analytics", icon: BarChart3, mobile: false },
    { name: "Saved Notes", href: "/library", icon: BookOpen, mobile: false },
    { name: "Search", href: "/resources", icon: Library, mobile: true },
    { name: "Profile", href: "/profile", icon: User, mobile: true },
    ...(userState?.isAdmin
      ? [{ name: "Admin Studio", href: "/admin", icon: Shield, mobile: false }]
      : []),
  ];
  const mobilePrimaryItems = navItems.filter((item) =>
    ["Dashboard", "Study Hub", "Assessments"].includes(item.name)
  );

  // Don't show full navigation sidebar/bottom nav on root/landing page, login, or offline fallback
  const isAuthPage = pathname === "/" || pathname === "/login" || pathname === "/offline";
  if (isAuthPage) return null;

  const initials = userState
    ? userState.name.split(" ").map(n => n[0]).join("").toUpperCase().substring(0, 2)
    : "ST";

  return (
    <>
      {/* Mobile Top Header Bar */}
      <header className="md:hidden fixed top-0 left-0 right-0 h-16 border-b border-border/50 bg-background/95 backdrop-blur-xl flex items-center justify-between px-4 z-40">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-primary to-accent">
            PassAm
          </h1>
          {userState?.isDemo && (
            <span className="text-[9px] uppercase font-black bg-primary/20 text-primary border border-primary/30 px-2 py-0.5 rounded-full flex items-center gap-0.5 glow-primary">
              <Sparkles size={8} className="animate-pulse" /> Demo
            </span>
          )}
        </div>
        
        <button 
          ref={drawerTriggerRef}
          onClick={() => setMobileDrawerOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={mobileDrawerOpen}
          aria-controls="mobile-navigation-drawer"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-foreground/80 transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
        >
          <Menu size={22} />
        </button>
      </header>

      {/* Mobile Drawer (Slide-out Overlay Drawer) */}
      {mobileDrawerOpen && (
        <div className="md:hidden fixed inset-0 z-[60] flex">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileDrawerOpen(false)}
            className="absolute inset-0 bg-background/75 backdrop-blur-sm"
          />
          
          <div
            ref={drawerRef}
            id="mobile-navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-navigation-title"
            onClick={(event) => event.stopPropagation()}
            className="relative flex h-full w-[min(21rem,88vw)] flex-col border-r border-border/60 bg-background shadow-2xl animate-in slide-in-from-left duration-200"
          >
            <div className="flex min-h-0 flex-1 flex-col p-5 pt-[calc(1.25rem+env(safe-area-inset-top))]">
              <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-5">
                <div className="min-w-0">
                  <h2 id="mobile-navigation-title" className="text-xl font-extrabold tracking-tight text-foreground">
                    PassAm Menu
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">Your learning space</p>
                </div>
                <button
                  ref={drawerCloseRef}
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                >
                  <X size={21} />
                </button>
              </div>

              {userState && (
                <div className="mt-5 flex items-center gap-3 rounded-2xl border border-border/50 bg-card/70 p-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-sm font-bold text-primary">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">{userState.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{userState.email}</p>
                  </div>
                </div>
              )}

              <nav aria-label="Main navigation" className="mt-5 flex-1 space-y-1 overflow-y-auto">
                {navItems.map((item) => {
                  const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
                  const Icon = item.icon;

                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      onClick={() => setMobileDrawerOpen(false)}
                      aria-current={isActive ? "page" : undefined}
                      className={`flex min-h-12 items-center gap-3 rounded-xl px-4 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        isActive
                          ? "bg-primary/12 text-primary"
                          : "text-foreground hover:bg-foreground/5"
                      }`}
                    >
                      <Icon size={20} className={isActive ? "text-primary" : "text-muted-foreground"} />
                      <span className="text-base font-semibold">{item.name}</span>
                      {isActive && <span className="ml-auto h-2 w-2 rounded-full bg-primary" />}
                    </Link>
                  );
                })}
              </nav>

              <PWAInstallButton variant="drawer" />

              <div className="mt-4 flex items-center justify-between border-t border-border/50 pt-4 pb-[env(safe-area-inset-bottom)]">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Connection</span>
                <span className={`flex items-center gap-2 text-sm font-bold ${isOnline ? "text-green-500" : "text-amber-500"}`}>
                  <span className={`h-2.5 w-2.5 rounded-full ${isOnline ? "bg-green-500" : "bg-amber-400"}`} />
                  {isOnline ? "Online" : "Offline"}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className={`hidden md:flex flex-col h-screen fixed top-0 left-0 border-r border-border/40 glass z-50 transition-all duration-300 ease-in-out ${
        isCollapsed ? "w-20" : "w-64"
      }`}>
        <div className="flex flex-col shrink-0">
          <div className={`p-6 flex items-center ${isCollapsed ? "justify-center" : "justify-between"}`}>
            {!isCollapsed ? (
              <div className="flex items-center gap-2">
                <h1 className="text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-primary to-accent animate-pulse">
                  PassAm
                </h1>
                {userState?.isDemo && (
                  <span className="text-[9px] uppercase font-black bg-primary/20 text-primary border border-primary/30 px-2 py-0.5 rounded-full flex items-center gap-0.5 glow-primary">
                    <Sparkles size={8} className="animate-pulse" /> Demo
                  </span>
                )}
              </div>
            ) : (
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-primary to-accent flex items-center justify-center text-primary-foreground font-black text-sm glow-primary">
                PA
              </div>
            )}
            
            {/* Collapse Toggle Button */}
            <button
              onClick={toggleSidebar}
              className={`p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-foreground/5 transition-colors cursor-pointer`}
              title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            >
              <Menu size={16} />
            </button>
          </div>
          {!isCollapsed && (
            <p className="text-xs text-muted-foreground px-6 -mt-3 font-semibold">Offline-First Student Portal</p>
          )}
        </div>
        
        <nav className="flex-1 px-4 space-y-2 mt-4">
          {navItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
            const Icon = item.icon;
            
            return (
              <Link
                key={item.name}
                href={item.href}
                className={`flex items-center rounded-xl transition-all duration-300 relative group overflow-hidden ${
                  isCollapsed ? "justify-center p-3" : "gap-3 px-4 py-3"
                } ${
                  isActive 
                    ? "bg-primary text-primary-foreground shadow-lg shadow-primary/20 glow-primary" 
                    : "text-foreground/80 hover:bg-foreground/5 hover:text-foreground"
                }`}
                title={isCollapsed ? item.name : undefined}
              >
                {isActive && (
                  <span className="absolute left-0 top-0 bottom-0 w-1 bg-accent rounded-r-full"></span>
                )}
                <Icon size={18} className={`transition-transform duration-300 group-hover:scale-110 shrink-0 ${
                  isActive ? "text-primary-foreground" : "text-primary/70"
                }`} />
                {!isCollapsed && (
                  <span className="font-semibold text-sm">{item.name}</span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User Quick Info Drawer */}
        {userState && (
          <div className={`mx-4 mb-4 rounded-2xl glass border border-border/30 flex items-center transition-all duration-300 ${
            isCollapsed ? "justify-center p-2" : "gap-3 p-4 hover:border-primary/20"
          }`}>
            <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold text-sm glow-primary shrink-0">
              {initials}
            </div>
            {!isCollapsed && (
              <div className="overflow-hidden flex-1">
                <h4 className="font-bold text-xs truncate leading-snug">{userState.name}</h4>
                <p className="text-[10px] text-muted-foreground truncate leading-normal">{userState.email}</p>
              </div>
            )}
          </div>
        )}

        <PWAInstallButton collapsed={isCollapsed} variant="sidebar" />

        {/* System Health Offline status */}
        <div className={`border-t border-border/30 transition-all duration-300 ${isCollapsed ? "p-4 flex justify-center" : "p-6"}`}>
          {isCollapsed ? (
            <div className="relative group cursor-pointer" title={isOnline ? "Online & Ready" : "Offline Mode"}>
              <div className={`w-3.5 h-3.5 rounded-full ${isOnline ? "bg-green-500 animate-pulse" : "bg-amber-400"}`} style={{ boxShadow: isOnline ? '0 0 10px rgba(34, 197, 94, 0.6)' : 'none' }}></div>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Connection</span>
              <div className="flex items-center gap-1.5">
                <span className={`text-[10px] font-bold ${isOnline ? "text-green-500" : "text-amber-400"}`}>
                  {isOnline ? "Online" : "Offline"}
                </span>
                <div className={`w-2.5 h-2.5 rounded-full ${isOnline ? "bg-green-500 animate-pulse" : "bg-amber-400"}`} style={{ boxShadow: isOnline ? '0 0 10px rgba(34, 197, 94, 0.4)' : 'none' }}></div>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Keep frequent destinations on the bottom bar and move the full list into the drawer. */}
      <nav aria-label="Quick navigation" className="mobile-bottom-nav md:hidden fixed bottom-0 left-0 z-30 w-full border-t border-border/60 bg-background/95 backdrop-blur-xl">
        <div className="flex h-[4.25rem] items-stretch justify-around px-2">
          {mobilePrimaryItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
            const Icon = item.icon;
            
            return (
              <Link
                key={item.name}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                aria-label={item.name}
                className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <Icon size={21} aria-hidden="true" />
                <span className="text-[10px] font-semibold leading-tight">
                  {item.name === "Study Hub" ? "Study" : item.name === "Assessments" ? "Practice" : item.name}
                </span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open all navigation"
            aria-expanded={mobileDrawerOpen}
            aria-controls="mobile-navigation-drawer"
            className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <MoreHorizontal size={22} aria-hidden="true" />
            <span className="text-xs font-semibold leading-tight">More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
