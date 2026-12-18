"use client";

import { useState, useEffect } from "react";
import { User, Settings, Wifi, HardDrive, ChevronRight, CheckCircle2, RotateCw, Check } from "lucide-react";
import { ProfileEditor } from "./profile-editor";
import { createClient } from "@/utils/supabase/client";
import {
  getEffectiveLowDataMode,
  readDemoProfileStorage,
  mergeDemoProfileStorage,
  readNetworkPrefs,
  writeNetworkPrefs,
  getOfflineCacheStats,
  purgeOfflineCaches,
  parseOfflineChatSessions,
} from "@/utils/demo-storage";
import { getOfflineDb, getOfflineStorageSummary } from "@/lib/offline/db";
import { syncNow } from "@/lib/offline/sync-engine";
import type { StudentCategory, UserTrack } from "@/types/database";

const SECONDARY_FOCUS_OPTIONS = [
  { value: "Mathematics", label: "Mathematics" },
  { value: "English", label: "English Language" },
  { value: "Sciences", label: "Science subjects" },
  { value: "Humanities", label: "Humanities & social studies" },
  { value: "Exam technique", label: "Exam technique" },
];

interface ProfileViewProps {
  user: {
    name: string;
    email: string;
    track: UserTrack;
    studentCategory?: StudentCategory;
    institutionId?: string | null;
    programmeId?: string | null;
    university: string;
    classLevel: string;
    academicLevel?: string;
    semester?: string;
    targetExam: string;
    examDate?: string;
    examSubjects?: string[];
    targetGpa: string;
    currentGpa: string;
    gpaScale: string;
    completedCredits?: number;
    remainingCredits?: number;
    timezone?: string;
    lowDataMode?: boolean;
    academicGoals?: {
      courseLoad: number;
      studyHours: number;
      focusArea: string;
    } | null;
    isDemo: boolean;
  };
  signOutAction: () => Promise<void>;
}

export function ProfileView({ user, signOutAction }: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<"account" | "goals" | "network" | "database">("account");

  // Goals State (persisted to Supabase user_metadata or demo localStorage)
  const [courseLoad, setCourseLoad] = useState(user.academicGoals?.courseLoad ?? 6);
  const [studyHours, setStudyHours] = useState(user.academicGoals?.studyHours ?? 4);
  const [focusArea, setFocusArea] = useState(user.academicGoals?.focusArea ?? "Engineering");
  const [savingGoals, setSavingGoals] = useState(false);
  const [goalsSavedMsg, setGoalsSavedMsg] = useState<string | null>(null);

  // Network Optimization State
  const [lowDataMode, setLowDataMode] = useState(Boolean(user.lowDataMode));
  const [aggressiveTextCaching, setAggressiveTextCaching] = useState(true);
  const [audioCompression, setAudioCompression] = useState(true);
  const [isTestingSpeed, setIsTestingSpeed] = useState(false);
  const [speedResult, setSpeedResult] = useState<string | null>(null);

  // Offline Cache & Sync State
  const [cacheStats, setCacheStats] = useState({ chatCount: 0, resourceCount: 0, totalBytes: 0 });
  const [idbStats, setIdbStats] = useState({
    packsCount: 0,
    resourcesCount: 0,
    attemptsCount: 0,
    pendingOutboxCount: 0,
    usageBytes: 0,
    persisted: false,
  });
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncDone, setSyncDone] = useState(false);
  const [purgeNotice, setPurgeNotice] = useState<string | null>(null);

  const refreshCacheStats = () => {
    setCacheStats(getOfflineCacheStats());
    void getOfflineStorageSummary().then((summary) => setIdbStats(summary));
  };

  useEffect(() => {
    if (user.isDemo) {
      const stored = readDemoProfileStorage();
      if (stored.academicGoals) {
        // Restore persisted settings after hydration to avoid server/client markup differences.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setCourseLoad(stored.academicGoals.courseLoad);
        setStudyHours(stored.academicGoals.studyHours);
        setFocusArea(stored.academicGoals.focusArea);
      }
    }
    if (user.isDemo) {
      setLowDataMode(getEffectiveLowDataMode());
    } else if (!user.lowDataMode) {
      const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      if (conn?.saveData) {
        setLowDataMode(true);
      }
    }
    const prefs = readNetworkPrefs();
    setAggressiveTextCaching(prefs.aggressiveTextCaching);
    setAudioCompression(prefs.audioCompression);
    refreshCacheStats();
  }, [user.isDemo, user.lowDataMode]);

  const handleToggleLowDataMode = async (enabled: boolean) => {
    setLowDataMode(enabled);
    mergeDemoProfileStorage({ lowDataMode: enabled });
    if (!user.isDemo && navigator.onLine) {
      try {
        await fetch("/api/v1/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ low_data_mode: enabled }),
        });
      } catch {
        // Offline or unreachable — local setting preserved
      }
    }
  };

  const handleSaveGoals = async () => {
    setSavingGoals(true);
    setGoalsSavedMsg(null);
    const academicGoals = { courseLoad, studyHours, focusArea };
    try {
      if (user.isDemo) {
        mergeDemoProfileStorage({ academicGoals });
      } else {
        const supabase = createClient();
        const { error } = await supabase.auth.updateUser({
          data: { academic_goals: academicGoals },
        });
        if (error) throw error;
      }
      setGoalsSavedMsg("Academic goals saved!");
      setTimeout(() => setGoalsSavedMsg(null), 3000);
    } catch (err) {
      console.error("Failed to save academic goals:", err);
      setGoalsSavedMsg("Failed to save academic goals.");
    } finally {
      setSavingGoals(false);
    }
  };

  const handleToggleNetworkPref = (key: "aggressiveTextCaching" | "audioCompression", value: boolean) => {
    const next = {
      aggressiveTextCaching: key === "aggressiveTextCaching" ? value : aggressiveTextCaching,
      audioCompression: key === "audioCompression" ? value : audioCompression,
    };
    setAggressiveTextCaching(next.aggressiveTextCaching);
    setAudioCompression(next.audioCompression);
    writeNetworkPrefs(next);
  };

  const runSpeedTest = async () => {
    setIsTestingSpeed(true);
    setSpeedResult(null);
    try {
      const start = performance.now();
      const res = await fetch("/api/health", { cache: "no-store" });
      const elapsed = Math.round(performance.now() - start);
      if (!res.ok) throw new Error("Health endpoint failed");
      const quality =
        elapsed < 150
          ? "Excellent latency — ready for instant streaming"
          : elapsed < 450
            ? "Moderate 3G/4G latency — text caching recommended"
            : "High latency — offline cache mode recommended";
      setSpeedResult(`${elapsed}ms round-trip (${quality})`);
    } catch {
      setSpeedResult("Offline or unreachable — using local browser cache.");
    } finally {
      setIsTestingSpeed(false);
    }
  };

  const syncDatabase = async () => {
    setIsSyncing(true);
    setSyncDone(false);
    try {
      await syncNow(true);
      if (!user.isDemo) {
        const supabase = createClient();
        const { data: chats } = await supabase
          .from("chat_sessions")
          .select("id, title, messages, created_at")
          .order("created_at", { ascending: false })
          .limit(20);
        if (Array.isArray(chats)) {
          const normalized = parseOfflineChatSessions(chats);
          localStorage.setItem("passam_chat_sessions", JSON.stringify(normalized));
        }
      }
      refreshCacheStats();
      setSyncDone(true);
      setTimeout(() => setSyncDone(false), 3000);
    } catch (err) {
      console.error("Failed to sync database cache:", err);
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePurgeCache = async () => {
    const warning =
      idbStats.pendingOutboxCount > 0
        ? `You have ${idbStats.pendingOutboxCount} unsynced quiz attempt(s) waiting to upload! Clearing offline storage will only purge packs and local caches, keeping your unsynced outbox intact. Continue?`
        : "Clear locally cached chats, offline quiz packs, and saved resources?";
    if (!confirm(warning)) return;

    purgeOfflineCaches();
    try {
      const db = getOfflineDb();
      await Promise.all([db.packs.clear(), db.resources.clear()]);
    } catch {
      // Ignore if IndexedDB unavailable
    }
    refreshCacheStats();
    setPurgeNotice("Local offline caches cleared.");
    setTimeout(() => setPurgeNotice(null), 3000);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
      
      {/* Sidebar Navigation */}
      <div className="space-y-3">
        <button 
          onClick={() => setActiveTab("account")}
          className={`w-full flex items-center justify-between p-4 rounded-2xl font-semibold text-sm transition-all cursor-pointer ${
            activeTab === "account" 
              ? "bg-primary text-primary-foreground shadow-md shadow-primary/10" 
              : "glass text-muted-foreground hover:text-foreground hover:bg-foreground/5"
          }`}
        >
          <div className="flex items-center gap-3">
            <User size={18} />
            <span>Student Account</span>
          </div>
          <ChevronRight size={16} className={activeTab === "account" ? "text-primary-foreground" : "text-muted-foreground/30"} />
        </button>
        
        <button 
          onClick={() => setActiveTab("goals")}
          className={`w-full flex items-center justify-between p-4 rounded-2xl font-semibold text-sm transition-all cursor-pointer ${
            activeTab === "goals" 
              ? "bg-accent text-accent-foreground shadow-md shadow-accent/10" 
              : "glass text-muted-foreground hover:text-foreground hover:bg-foreground/5"
          }`}
        >
          <div className="flex items-center gap-3">
            <Settings size={18} />
            <span>Academic Goals</span>
          </div>
          <ChevronRight size={16} className={activeTab === "goals" ? "text-accent-foreground" : "text-muted-foreground/30"} />
        </button>
        
        <button 
          onClick={() => setActiveTab("network")}
          className={`w-full flex items-center justify-between p-4 rounded-2xl font-semibold text-sm transition-all cursor-pointer ${
            activeTab === "network" 
              ? "bg-emerald-600 text-white shadow-md shadow-emerald-500/10" 
              : "glass text-muted-foreground hover:text-foreground hover:bg-foreground/5"
          }`}
        >
          <div className="flex items-center gap-3">
            <Wifi size={18} />
            <span>Network Optimization</span>
          </div>
          <ChevronRight size={16} className={activeTab === "network" ? "text-white" : "text-muted-foreground/30"} />
        </button>
        
        <button 
          onClick={() => setActiveTab("database")}
          className={`w-full flex items-center justify-between p-4 rounded-2xl font-semibold text-sm transition-all cursor-pointer ${
            activeTab === "database" 
              ? "bg-orange-500 text-white shadow-md shadow-orange-500/10" 
              : "glass text-muted-foreground hover:text-foreground hover:bg-foreground/5"
          }`}
        >
          <div className="flex items-center gap-3">
            <HardDrive size={18} />
            <span>Offline Database</span>
          </div>
          <ChevronRight size={16} className={activeTab === "database" ? "text-white" : "text-muted-foreground/30"} />
        </button>
      </div>

      {/* Main Content Area */}
      <div className="md:col-span-2 space-y-6">
        
        {/* Tab 1: Account Settings */}
        {activeTab === "account" && (
          <div className="space-y-6 animate-in fade-in duration-300">
            <ProfileEditor
              initialName={user.name}
              initialEmail={user.email}
              initialTrack={user.track}
              initialStudentCategory={user.studentCategory}
              initialInstitutionId={user.institutionId}
              initialProgrammeId={user.programmeId}
              initialUniversity={user.university}
              initialClassLevel={user.classLevel}
              initialAcademicLevel={user.academicLevel}
              initialSemester={user.semester}
              initialTargetExam={user.targetExam}
              initialExamDate={user.examDate}
              initialExamSubjects={user.examSubjects}
              initialTargetGpa={user.targetGpa}
              initialCurrentGpa={user.currentGpa}
              initialGpaScale={user.gpaScale}
              initialCompletedCredits={user.completedCredits}
              initialRemainingCredits={user.remainingCredits}
              initialTimezone={user.timezone || "Africa/Lagos"}
              initialLowDataMode={Boolean(user.lowDataMode)}
              isDemo={user.isDemo}
            />

            {/* Simple logout trigger */}
            <form
              action={signOutAction}
              onSubmit={() => {
                if (user.isDemo && typeof window !== "undefined") {
                  try {
                    localStorage.removeItem("passam_demo_profile");
                    localStorage.removeItem("passam_demo_survey");
                    localStorage.removeItem("passam_demo_arrays");
                  } catch {
                    /* ignore */
                  }
                }
              }}
            >
              <button 
                type="submit"
                className="w-full py-4 text-rose-400 hover:text-rose-300 font-bold text-sm flex items-center justify-center gap-2 hover:bg-rose-500/10 rounded-2xl border border-rose-500/10 hover:border-rose-500/20 transition-all cursor-pointer shadow-sm active:scale-95"
              >
                Log Out Student Portal
              </button>
            </form>
          </div>
        )}

        {/* Tab 2: Academic Goals */}
        {activeTab === "goals" && (
          <div className="glass p-6 rounded-3xl border border-accent/25 space-y-6 animate-in slide-in-from-right-4 duration-300">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-accent/10 text-accent rounded-xl glow-accent">
                <Settings size={20} />
              </div>
              <div>
                <h3 className="font-bold text-sm text-accent">Academic Goals Tracker</h3>
                <p className="text-xs text-muted-foreground leading-normal mt-0.5">Customize your exam study settings and target milestones.</p>
              </div>
            </div>

            <div className="space-y-6 pt-4 border-t border-border/20">
              {/* Course Load Input */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  {user.track === "university" ? "Semester Course Load" : "Subjects to focus on"}
                </label>
                <div className="flex items-center gap-3">
                  <input 
                    type="range" 
                    min={3} 
                    max={10} 
                    value={courseLoad}
                    onChange={(e) => setCourseLoad(Number(e.target.value))}
                    className="flex-1 accent-accent"
                  />
                  <span className="font-extrabold text-sm text-accent w-20 text-right">
                    {courseLoad} {user.track === "university" ? "Courses" : "Subjects"}
                  </span>
                </div>
              </div>

              {/* Study Hours Input */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Daily Study Hours Target</label>
                <div className="flex items-center gap-3">
                  <input 
                    type="range" 
                    min={1} 
                    max={12} 
                    value={studyHours}
                    onChange={(e) => setStudyHours(Number(e.target.value))}
                    className="flex-1 accent-accent"
                  />
                  <span className="font-extrabold text-sm text-accent w-16 text-right">{studyHours} Hours</span>
                </div>
              </div>

              {/* Study Area Dropdown */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Primary Subject Focus</label>
                <select 
                  value={focusArea}
                  onChange={(e) => setFocusArea(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-accent"
                >
                  {user.track === "exam_prep" ? (
                    <>
                      {!SECONDARY_FOCUS_OPTIONS.some((option) => option.value === focusArea) && (
                        <option value={focusArea}>{focusArea}</option>
                      )}
                      {SECONDARY_FOCUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </>
                  ) : (
                    <>
                      <option value="Engineering">Engineering Sciences</option>
                      <option value="ComputerScience">Computer Science & IT</option>
                      <option value="LifeSciences">Biological & Health Sciences</option>
                      <option value="PhysicalSciences">Physical Sciences & Math</option>
                      <option value="SocialSciences">Management & Social Sciences</option>
                    </>
                  )}
                </select>
              </div>

              {user.track === "university" ? (
                <div className="p-4 bg-accent/5 rounded-2xl border border-accent/20">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-bold text-muted-foreground">Target Semester GPA</span>
                  <span className="text-sm font-black text-accent">{user.targetGpa || "4.50"} / {user.gpaScale === "4.0" ? "4.00" : "5.00"}</span>
                </div>
                <div className="w-full bg-foreground/10 h-3 rounded-full overflow-hidden">
                  <div 
                    className="bg-accent h-full transition-all duration-500 glow-accent" 
                    style={{ width: `${Math.min((Number(user.targetGpa || "4.50") / Number(user.gpaScale || "5.0")) * 100, 100)}%` }}
                  />
                </div>
                </div>
              ) : (
                <div className="p-4 bg-accent/5 rounded-2xl border border-accent/20">
                  <p className="text-xs font-bold text-muted-foreground">Main exam goal</p>
                  <p className="mt-1 text-lg font-black text-accent">
                    {user.targetExam || "Choose an exam goal in your profile"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {user.classLevel ? `Class / year: ${user.classLevel}` : "Set your class or year in your profile."}
                  </p>
                </div>
              )}

              {goalsSavedMsg && (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold rounded-xl flex items-center gap-2">
                  <Check size={14} /> {goalsSavedMsg}
                </div>
              )}

              <button
                type="button"
                onClick={handleSaveGoals}
                disabled={savingGoals}
                className="w-full bg-accent text-accent-foreground font-bold text-xs uppercase tracking-wider py-3.5 rounded-2xl hover:opacity-95 transition-all cursor-pointer disabled:opacity-50"
              >
                {savingGoals ? "Saving Goals..." : "Save Academic Goals"}
              </button>
            </div>
          </div>
        )}

        {/* Tab 3: Network Optimization */}
        {activeTab === "network" && (
          <div className="glass p-6 rounded-3xl border border-emerald-500/25 space-y-6 animate-in slide-in-from-right-4 duration-300">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/10 text-emerald-400 rounded-xl">
                <Wifi size={20} />
              </div>
              <div>
                <h3 className="font-bold text-sm text-emerald-400">Smart Data & Network Saver</h3>
                <p className="text-xs text-muted-foreground leading-normal mt-0.5">Adapt visual rendering and query payloads for unstable 3G networks.</p>
              </div>
            </div>

            <div className="space-y-5 pt-4 border-t border-border/20">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold text-sm">Low-Data Mode</p>
                  <p className="text-xs text-muted-foreground leading-normal mt-0.5">Keep AI tutor answers ultra-concise and avoid prefetching</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={lowDataMode}
                    onChange={(e) => void handleToggleLowDataMode(e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-foreground/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold text-sm">Aggressive Text Caching</p>
                  <p className="text-xs text-muted-foreground leading-normal mt-0.5">Pre-load responses as plain text for instant speeds</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={aggressiveTextCaching}
                    onChange={(e) => handleToggleNetworkPref("aggressiveTextCaching", e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-foreground/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>
              
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold text-sm">Audio compression mode</p>
                  <p className="text-xs text-muted-foreground leading-normal mt-0.5">Prefer compact audio formats before uploading</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={audioCompression}
                    onChange={(e) => handleToggleNetworkPref("audioCompression", e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-foreground/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              {/* Speed Test Widget */}
              <div className="p-5 bg-emerald-500/5 rounded-2xl border border-emerald-500/20 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-xs uppercase tracking-wider text-emerald-400">Network Speed Diagnostic</h4>
                    <p className="text-xs text-muted-foreground mt-0.5">Measure real round-trip latency to PassAm API</p>
                  </div>
                  <button 
                    onClick={runSpeedTest}
                    disabled={isTestingSpeed}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-4 py-2 rounded-lg font-bold transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    {isTestingSpeed ? (
                      <><RotateCw size={12} className="animate-spin" /> Testing...</>
                    ) : (
                      "Test Latency"
                    )}
                  </button>
                </div>
                {speedResult && (
                  <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 animate-in fade-in duration-300">
                    <CheckCircle2 size={14} /> {speedResult}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Offline Database */}
        {activeTab === "database" && (
          <div className="glass p-6 rounded-3xl border border-orange-500/25 space-y-6 animate-in slide-in-from-right-4 duration-300">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-orange-500/10 text-orange-400 rounded-xl">
                <HardDrive size={20} />
              </div>
              <div>
                <h3 className="font-bold text-sm text-orange-400">Offline Database Sync</h3>
                <p className="text-xs text-muted-foreground leading-normal mt-0.5">Track your cached chat history and saved offline resources.</p>
              </div>
            </div>

            <div className="space-y-6 pt-4 border-t border-border/20">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div className="p-4 bg-orange-500/5 rounded-2xl border border-orange-500/10">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Offline Quiz Packs</span>
                  <p className="text-2xl font-black text-orange-400 mt-1">{idbStats.packsCount}</p>
                </div>
                <div className="p-4 bg-orange-500/5 rounded-2xl border border-orange-500/10">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Queued Attempts</span>
                  <p className="text-2xl font-black text-orange-400 mt-1">{idbStats.pendingOutboxCount}</p>
                </div>
                <div className="p-4 bg-orange-500/5 rounded-2xl border border-orange-500/10">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Saved Notes</span>
                  <p className="text-2xl font-black text-orange-400 mt-1">{idbStats.resourcesCount + cacheStats.resourceCount}</p>
                </div>
                <div className="p-4 bg-orange-500/5 rounded-2xl border border-orange-500/10">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">AI Chats Cached</span>
                  <p className="text-2xl font-black text-orange-400 mt-1">{cacheStats.chatCount}</p>
                </div>
                <div className="p-4 bg-orange-500/5 rounded-2xl border border-orange-500/10">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Storage Used</span>
                  <p className="text-2xl font-black text-orange-400 mt-1">
                    {((idbStats.usageBytes + cacheStats.totalBytes) / 1024).toFixed(1)} KB
                  </p>
                </div>
                <div className="p-4 bg-orange-500/5 rounded-2xl border border-orange-500/10">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Persistence</span>
                  <p className="text-sm font-black text-orange-400 mt-2">
                    {idbStats.persisted ? "Protected" : "Standard"}
                  </p>
                </div>
              </div>

              {/* Sync Actions */}
              <div className="space-y-3">
                <button 
                  onClick={syncDatabase}
                  disabled={isSyncing}
                  className="w-full bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm py-3.5 rounded-2xl flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isSyncing ? (
                    <><RotateCw size={16} className="animate-spin" /> Syncing Offline Cache...</>
                  ) : (
                    "Refresh & Sync Cache"
                  )}
                </button>

                <button 
                  onClick={handlePurgeCache}
                  className="w-full bg-foreground/5 hover:bg-rose-500/10 text-muted-foreground hover:text-rose-400 font-semibold text-xs py-3 rounded-2xl border border-border/50 hover:border-rose-500/20 transition-all cursor-pointer"
                >
                  Purge Local Offline Cache
                </button>
              </div>

              {syncDone && (
                <div className="p-3 bg-green-500/10 border border-green-500/20 rounded-xl flex items-center gap-2 text-xs font-semibold text-green-400 animate-in fade-in duration-300">
                  <CheckCircle2 size={14} /> Offline cache refreshed and verified.
                </div>
              )}

              {purgeNotice && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center gap-2 text-xs font-semibold text-amber-400 animate-in fade-in duration-300">
                  <CheckCircle2 size={14} /> {purgeNotice}
                </div>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
