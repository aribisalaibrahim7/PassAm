"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import { createClient } from "@/utils/supabase/client";
import {
  getEffectiveLowDataMode,
  isSurveyProfile,
  mergeDemoProfileStorage,
  parseOfflineChatSessions,
  readDemoProfileStorage,
  readDemoSurveyStorage,
  readLocalSyllabi,
  readLocalTopicMastery,
  readOfflineChatSessions,
  type OfflineChatMessage,
  type OfflineChatSession,
  type SurveyProfile,
} from "@/utils/demo-storage";
import type { SyllabusDocumentRecord, TopicMasteryRecord } from "@/types/database";
import {
  Mic, Send, Paperclip, Loader2, Square, FileText, Image as ImageIcon, X, Check,
  BrainCircuit, StopCircle, Trash2, Plus, Menu,
  Pencil, Wifi, Copy, Download, Share2, Printer,
  MessageSquare,
} from "lucide-react";
import { AIResponseContent } from "@/components/ai-response-content";
import { useNotifications } from "@/components/notification-provider";
import {
  copyTextToClipboard,
  formatSessionAsMarkdown,
  shareSessionNotes,
  triggerMarkdownDownload,
  triggerPrintableNotesExport,
} from "@/lib/study/export-notes";

// ─── Types ───────────────────────────────────────────────────────────────────
type ChatMessage = OfflineChatMessage;
type ChatSession = OfflineChatSession;

const MAX_SESSIONS = 20;
const MAX_MSGS = 60;
const STORAGE_KEY = "passam_chat_sessions";

const makeWelcome = (): ChatMessage => ({
  id: "welcome-1",
  role: "assistant",
  content: "Hello! I'm your PassAm AI study tutor. Ask me anything, upload syllabus docs, or request simple analogies! 🎓",
  timestamp: Date.now(),
});

const newSession = (): ChatSession => ({
  id: `session-${Date.now()}`,
  title: "New Chat",
  messages: [makeWelcome()],
  createdAt: Date.now(),
  updatedAt: Date.now(),
});

// ─── Component ───────────────────────────────────────────────────────────────
export default function StudyHub() {
  const { notify } = useNotifications();
  const [userProfile, setUserProfile] = useState<SurveyProfile | null>(null);
  const [isDemo, setIsDemo] = useState<boolean | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  // Sidebar
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // Chat
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [lowDataMode, setLowDataMode] = useState(false);
  const [syllabi, setSyllabi] = useState<SyllabusDocumentRecord[]>([]);
  const [activeSyllabusId, setActiveSyllabusId] = useState<string>("");
  const [weakTopics, setWeakTopics] = useState<string[]>([]);
  const [studentCategory, setStudentCategory] = useState<string>("university");
  const abortRef = useRef<AbortController | null>(null);

  // Handle sidebar responsive visibility on screen changes
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setSidebarOpen(true);
      } else {
        setSidebarOpen(false);
      }
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (!sidebarOpen || window.matchMedia("(min-width: 768px)").matches) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSidebarOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [sidebarOpen]);

  // File
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachedFile, setAttachedFile] = useState<{ name: string; type: string; size: string; content: string } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [chatNotice, setChatNotice] = useState<string | null>(null);

  // Voice
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);

  // ── Active session helper ─────────────────────────────────────────────────
  const activeSession = sessions.find(s => s.id === activeId) ?? null;

  // ── Persistence helpers ───────────────────────────────────────────────────
  const persist = useCallback(async (updated: ChatSession[]) => {
    if (isDemo === null) return;
    const trimmed = updated.slice(0, MAX_SESSIONS).map(s => ({
      ...s,
      messages: s.messages.slice(-MAX_MSGS),
    }));
    try {
      if (!isDemo) {
        const supabase = createClient();
        const { data: { user: authUser } } = await supabase.auth.getUser();
        if (authUser && trimmed.length > 0) {
          // Upsert current active chats
          const rowsToUpsert = trimmed.map(s => ({
            id: s.id,
            user_id: authUser.id,
            title: s.title,
            messages: s.messages,
          }));
          const { error: upsertErr } = await supabase
            .from("chat_sessions")
            .upsert(rowsToUpsert, { onConflict: "id" });
          if (upsertErr) throw upsertErr;
        }
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      }
    } catch (e) { console.error("Persist error:", e); }
  }, [isDemo]);

  // ── Load on mount ─────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const searchParams =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search)
            : null;
        const requestedSessionId = searchParams?.get("session") ?? null;
        const requestedSyllabusId = searchParams?.get("syllabusId") ?? "";
        const requestedTopic = searchParams?.get("topic") ?? "";

        const localSyllabi = readLocalSyllabi();
        if (localSyllabi.length > 0) {
          setSyllabi(localSyllabi);
          setActiveSyllabusId(requestedSyllabusId || localSyllabi[0]?.id || "");
        }
        const localWeak = readLocalTopicMastery()
          .filter((m: TopicMasteryRecord) => m.attempts_count > 0 && m.mastery_score < 70)
          .map((m) => m.topic_title);
        if (localWeak.length > 0) setWeakTopics(localWeak);
        if (requestedTopic) {
          setInput(`Teach me "${requestedTopic}" step by step with one clear Nigerian example.`);
        }

        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        let saved: ChatSession[] = [];
        if (user) {
          setIsDemo(false);
          if (typeof user.user_metadata?.student_category === "string") {
            setStudentCategory(user.user_metadata.student_category);
          }
          if (isSurveyProfile(user.user_metadata?.survey_profile)) {
            setUserProfile(user.user_metadata.survey_profile);
          }
          let resolvedLowData = getEffectiveLowDataMode();
          try {
            const [meRes, sylRes] = await Promise.all([
              fetch("/api/v1/me", { cache: "no-store" }),
              fetch("/api/v1/syllabi", { cache: "no-store" }),
            ]);
            if (meRes.ok) {
              const mePayload = (await meRes.json()) as {
                profile?: { low_data_mode?: boolean; student_category?: string };
              };
              if (typeof mePayload.profile?.low_data_mode === "boolean") {
                resolvedLowData = mePayload.profile.low_data_mode;
                mergeDemoProfileStorage({ lowDataMode: resolvedLowData });
              }
              if (mePayload.profile?.student_category) {
                setStudentCategory(mePayload.profile.student_category);
              }
            }
            if (sylRes.ok) {
              const sData = await sylRes.json();
              if (Array.isArray(sData.syllabi) && sData.syllabi.length > 0) {
                setSyllabi(sData.syllabi);
                setActiveSyllabusId((prev) => prev || requestedSyllabusId || sData.syllabi[0].id);
              }
            }
          } catch {
            // Keep cached/browser preferences if offline
          }
          setLowDataMode(resolvedLowData);

          const { data: dbChats, error: dbErr } = await supabase
            .from("chat_sessions")
            .select("*")
            .order("created_at", { ascending: false });
          if (dbChats && !dbErr) {
            saved = parseOfflineChatSessions(dbChats);
          }
        } else {
          setIsDemo(true);
          setLowDataMode(getEffectiveLowDataMode());
          const demoStored = readDemoProfileStorage();
          if (demoStored.studentCategory) setStudentCategory(demoStored.studentCategory);
          const demoSurvey = readDemoSurveyStorage();
          if (isSurveyProfile(demoSurvey.surveyProfile)) {
            setUserProfile(demoSurvey.surveyProfile);
          }
          saved = readOfflineChatSessions();
        }
        if (saved.length > 0) {
          setSessions(saved);
          const matched = requestedSessionId
            ? saved.find((s) => s.id === requestedSessionId)
            : null;
          setActiveId(matched ? matched.id : saved[0].id);
        } else {
          const first = newSession();
          setSessions([first]);
          setActiveId(first.id);
        }
      } catch (e) { console.error("Load error:", e); }
      finally { setHistoryLoaded(true); }
    })();
  }, []);

  // Keep the newest response in view without pulling readers away from older messages.
  useEffect(() => {
    shouldAutoScrollRef.current = true;
  }, [activeId]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container || !shouldAutoScrollRef.current) return;
    if (isStreaming) {
      container.scrollTop = container.scrollHeight;
    } else {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    }
  }, [activeSession?.messages, isStreaming]);

  // ── Session CRUD ──────────────────────────────────────────────────────────
  const createNewChat = () => {
    const s = newSession();
    const updated = [s, ...sessions];
    setSessions(updated);
    setActiveId(s.id);
    persist(updated);
  };

  const switchSession = (id: string) => {
    if (!isStreaming) {
      setActiveId(id);
      if (window.innerWidth < 768) setSidebarOpen(false);
    }
  };

  const deleteSession = async (id: string) => {
    if (!confirm("Delete this chat session?")) return;
    const updated = sessions.filter(s => s.id !== id);
    if (updated.length === 0) {
      const fresh = newSession();
      updated.push(fresh);
    }
    setSessions(updated);
    if (activeId === id) setActiveId(updated[0].id);

    if (isDemo === false) {
      try {
        const supabase = createClient();
        const { data: { user: authUser } } = await supabase.auth.getUser();
        if (authUser) {
          await supabase
            .from("chat_sessions")
            .delete()
            .eq("id", id)
            .eq("user_id", authUser.id);
        }
      } catch (err) {
        console.error("Failed to delete chat session:", err);
      }
    }
    persist(updated);
  };

  const startRename = (s: ChatSession) => {
    setRenamingId(s.id);
    setRenameValue(s.title);
  };

  const commitRename = () => {
    if (!renamingId) return;
    const title = renameValue.trim() || "Untitled";
    const updated = sessions.map(s => s.id === renamingId ? { ...s, title } : s);
    setSessions(updated);
    persist(updated);
    setRenamingId(null);
  };

  // ── Streaming chat ────────────────────────────────────────────────────────
  const sendChat = useCallback(async (userContent: string) => {
    if (!userContent.trim() || isStreaming || !activeId) return;
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", content: userContent, timestamp: Date.now() };
    const asstId = `a-${Date.now()}`;
    const asstMsg: ChatMessage = { id: asstId, role: "assistant", content: "", timestamp: Date.now() };

    // Auto-generate title from first user message
    setSessions(prev => {
      const updated = prev.map(s => {
        if (s.id !== activeId) return s;
        const realMsgs = s.messages.filter(m => m.id !== "welcome-1");
        const autoTitle = realMsgs.length === 0 ? userContent.slice(0, 50).trim() : s.title;
        return { ...s, title: autoTitle, messages: [...s.messages, userMsg, asstMsg], updatedAt: Date.now() };
      });
      return updated;
    });
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;
    let finalContent = "";

    try {
      const history = [...(activeSession?.messages ?? []), userMsg]
        .filter((m) => m.id !== "welcome-1" && m.content.trim().length > 0)
        .slice(-40)
        .map((m) => ({
          role: m.role,
          content: m.content.slice(0, 24_000),
        }));

      const activeSyl = syllabi.find((s) => s.id === activeSyllabusId) ?? null;
      const res = await fetch("/api/v1/ai/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: activeId,
          messages: history,
          surveyProfile: userProfile,
          low_data_mode: lowDataMode,
          syllabus_context: activeSyl
            ? {
                course_title: activeSyl.course_code
                  ? `${activeSyl.course_code} ${activeSyl.course_title}`
                  : activeSyl.course_title,
                topics: (activeSyl.topics ?? []).map((t) => t.title),
                weak_topics: weakTopics,
                student_category: studentCategory,
              }
            : null,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        let serverMessage = `Server ${res.status}`;
        try {
          const errPayload = (await res.json()) as { error?: { message?: unknown } };
          if (typeof errPayload.error?.message === "string") {
            serverMessage = errPayload.error.message;
          }
        } catch {
          // Ignore non-JSON error bodies
        }
        throw new Error(serverMessage);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        finalContent += decoder.decode(value, { stream: true });
        setSessions(prev => prev.map(s =>
          s.id === activeId
            ? { ...s, messages: s.messages.map(m => m.id === asstId ? { ...m, content: finalContent } : m) }
            : s
        ));
      }

      // Persist after complete
      setSessions(prev => {
        const updated = prev.map(s =>
          s.id === activeId
            ? { ...s, messages: s.messages.map(m => m.id === asstId ? { ...m, content: finalContent } : m), updatedAt: Date.now() }
            : s
        );
        persist(updated);
        return updated;
      });

    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") {
        // Save user message and any partial response generated before stopping
        setSessions(prev => {
          const updated = prev.map(s =>
            s.id === activeId
              ? {
                  ...s,
                  messages: s.messages.map(m =>
                    m.id === asstId
                      ? { ...m, content: finalContent || "⏹️ Generation stopped." }
                      : m
                  ),
                  updatedAt: Date.now(),
                }
              : s
          );
          persist(updated);
          return updated;
        });
        return;
      }
      const errMessage =
        error instanceof Error && error.message
          ? `⚠️ ${error.message}`
          : "⚠️ Error. Please retry.";
      setSessions(prev => prev.map(s =>
        s.id === activeId
          ? { ...s, messages: s.messages.map(m => m.id === asstId ? { ...m, content: errMessage } : m) }
          : s
      ));
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }, [isStreaming, activeId, activeSession, userProfile, lowDataMode, persist, syllabi, activeSyllabusId, weakTopics, studentCategory]);

  const toggleLowDataMode = async () => {
    const next = !lowDataMode;
    setLowDataMode(next);
    mergeDemoProfileStorage({ lowDataMode: next });
    if (isDemo === false && typeof navigator !== "undefined" && navigator.onLine) {
      try {
        await fetch("/api/v1/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ low_data_mode: next }),
        });
      } catch {
        // Preserve local low-data preference if offline
      }
    }
  };

  const stopStreaming = () => { abortRef.current?.abort(); setIsStreaming(false); };

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text && !attachedFile) return;
    let content = text;
    if (attachedFile) {
      content = `[Attached File: ${attachedFile.name} (${attachedFile.size})]\n\n${attachedFile.content}\n\n${text || "Summarise and explain the key concepts in this note."}`;
    }
    setInput("");
    removeAttachment();
    sendChat(content);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!isStreaming) handleSubmit(); }
  };

  // ── File ──────────────────────────────────────────────────────────────────
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setChatNotice(null);

    const isTextReadable =
      file.type.startsWith("text/") ||
      /\.(txt|md|csv|json|log)$/i.test(file.name);

    if (!isTextReadable) {
      setChatNotice("Only plain-text notes (.txt, .md, .csv, .json) can be read directly in Study Hub. Copy and paste text from PDFs/DOCX for best results.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setIsUploading(true);
    try {
      const rawText = await file.text();
      if (!rawText.trim()) {
        setChatNotice("The selected file is empty.");
        return;
      }
      const trimmedText = rawText.slice(0, 16_000);
      setAttachedFile({
        name: file.name,
        type: file.type || "text/plain",
        size: `${(file.size / 1024).toFixed(1)} KB`,
        content: trimmedText,
      });
      setUploadSuccess(true);
      setTimeout(() => setUploadSuccess(false), 2000);
    } catch {
      setChatNotice("Could not read file contents.");
    } finally {
      setIsUploading(false);
    }
  };
  const removeAttachment = () => { setAttachedFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; };

  // ── Voice ─────────────────────────────────────────────────────────────────
  const startRecording = async () => {
    setChatNotice(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = ["audio/webm", "audio/mp4", "audio/ogg"].find((m) =>
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)
      );
      const rec = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = rec;
      chunksRef.current = [];
      rec.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = async () => {
        setIsTranscribing(true);
        const mimeType = rec.mimeType || preferredMime || "audio/webm";
        const ext = mimeType.includes("mp4") ? "mp4" : mimeType.includes("ogg") ? "ogg" : "webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const fd = new FormData();
        fd.append("file", blob, `recording.${ext}`);
        try {
          const res = await fetch("/api/transcribe", { method: "POST", body: fd });
          const d = await res.json();
          if (!res.ok) {
            throw new Error(d.error || "Transcription failed");
          }
          if (d.transcript) setInput(p => p ? `${p} ${d.transcript}` : d.transcript);
        } catch (err) {
          console.error("Transcription error:", err);
          setChatNotice("Could not transcribe voice note. Please try again or type your question.");
        } finally {
          setIsTranscribing(false);
          stream.getTracks().forEach(t => t.stop());
        }
      };
      rec.start();
      setIsRecording(true);
    } catch {
      setChatNotice("Microphone access denied or unavailable.");
    }
  };
  const stopRecording = () => { mediaRecorderRef.current?.stop(); setIsRecording(false); };

  const fmtTime = (ts: number) => new Date(ts).toLocaleDateString("en-NG", { month: "short", day: "numeric" });

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="flex h-[calc(100dvh-9rem)] overflow-hidden w-full md:h-[calc(100dvh-2rem)]">

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close chat history"
          onClick={() => setSidebarOpen(false)}
          className="md:hidden fixed inset-x-0 top-16 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-40 bg-background/70 backdrop-blur-sm"
        />
      )}

      {/* ── Sidebar ─────────────────────────────────────────────────────── */}
      <aside 
        id="chat-history-drawer"
        aria-label="Chat history"
        className={`
          ${sidebarOpen ? "w-72 border-r border-border/50" : "w-0 border-r-0"}
          fixed top-16 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:static md:inset-y-0 left-0 z-50 md:z-auto
          shrink-0 transition-all duration-300 overflow-hidden 
          flex flex-col bg-card/95 md:bg-card/50 backdrop-blur-md md:backdrop-blur-sm
          shadow-2xl md:shadow-none
        `}
      >
        {/* Sidebar header */}
        <div className="p-4 border-b border-border/40 flex items-center justify-between shrink-0">
          <span className="font-black text-base text-foreground flex items-center gap-2">
            <MessageSquare size={18} className="text-primary" /> Chats
          </span>
          <button
            onClick={createNewChat}
            aria-label="Start a new chat"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
            title="New Chat"
          >
            <Plus size={19} />
          </button>
        </div>

        {/* Session list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-hide">
          {!historyLoaded && (
            <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-1.5">
              <Loader2 size={12} className="animate-spin" /> Loading…
            </div>
          )}
          {sessions.map(s => (
            <div
              key={s.id}
              className="group relative w-full"
            >
              {renamingId === s.id ? (
                <input
                  autoFocus
                  value={renameValue}
                  onChange={e => setRenameValue(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={e => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") setRenamingId(null); }}
                  className="w-full bg-background border border-primary/40 rounded-xl px-3 py-3 text-base font-bold focus:outline-none text-foreground"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => switchSession(s.id)}
                  disabled={isStreaming}
                  aria-current={s.id === activeId ? "page" : undefined}
                  className={`w-full rounded-xl border px-3 py-3 pr-[4.5rem] text-left transition-colors disabled:cursor-not-allowed ${
                    s.id === activeId
                      ? "border-primary/30 bg-primary/15 text-foreground"
                      : "border-transparent text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                  }`}
                >
                  <span className="block truncate text-sm font-bold">{s.title}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{fmtTime(s.updatedAt)}</span>
                </button>
              )}
              {renamingId !== s.id && (
                <div className="absolute right-2 top-1/2 flex -translate-y-1/2 gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => startRename(s)}
                    aria-label={`Rename ${s.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground cursor-pointer"
                    title="Rename"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSession(s.id)}
                    aria-label={`Delete ${s.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Sidebar footer */}
        <div className="p-3 border-t border-border/40 shrink-0">
          <p className="text-[9px] text-muted-foreground text-center font-semibold uppercase tracking-wider">
            {isDemo === false ? "Synced to Supabase" : "Saved Locally"} · {sessions.length}/{MAX_SESSIONS} sessions
          </p>
        </div>
      </aside>

      {/* ── Main chat area ───────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 pt-4 pb-2 md:pb-6 px-4 md:px-6">

        {/* Top bar */}
        <div className="flex items-center justify-between pb-4 border-b border-border/50 shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(o => !o)}
              aria-expanded={sidebarOpen}
              aria-controls="chat-history-drawer"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
              title={sidebarOpen ? "Close chat history" : "Open chat history"}
              aria-label={sidebarOpen ? "Close chat history" : "Open chat history"}
            >
              <Menu size={21} />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base md:text-lg font-black truncate max-w-[120px] sm:max-w-[200px] md:max-w-none">
                  {activeSession?.title || "Study Hub"}
                </h1>
                {userProfile && (
                  <span className="text-[9px] uppercase font-black bg-accent/20 text-accent border border-accent/30 px-2 py-0.5 rounded-full shrink-0 hidden sm:inline-block">
                    {userProfile.archetype}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                {lowDataMode ? "Low-Data Concise Tutor · Active" : "High-Speed AI Tutor · Active"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-end">
            {syllabi.length > 0 && (
              <select
                value={activeSyllabusId}
                onChange={(e) => setActiveSyllabusId(e.target.value)}
                aria-label="Active syllabus context"
                className="hidden lg:block max-w-[160px] rounded-xl border border-border bg-background/70 px-2.5 py-1.5 text-xs font-semibold text-foreground"
              >
                <option value="">General Tutor</option>
                {syllabi.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.course_code || s.course_title}
                  </option>
                ))}
              </select>
            )}
            {activeSession && activeSession.messages.length > 0 && (
              <div className="flex items-center gap-1 rounded-xl border border-border/60 bg-background/60 p-0.5">
                <button
                  type="button"
                  onClick={async () => {
                    const syl = syllabi.find((s) => s.id === activeSyllabusId);
                    const md = formatSessionAsMarkdown(
                      activeSession,
                      syl ? `${syl.course_code ? `${syl.course_code} ` : ""}${syl.course_title}` : undefined
                    );
                    const ok = await copyTextToClipboard(md);
                    if (ok) {
                      setCopiedAll(true);
                      window.setTimeout(() => setCopiedAll(false), 1800);
                      notify({
                        title: "Chat copied as notes",
                        body: "Paste your formatted notes anywhere you study.",
                        category: "achievement",
                        persist: false,
                      });
                    } else {
                      notify({
                        title: "Could not copy",
                        body: "Try downloading the notes file instead.",
                        category: "warning",
                        persist: false,
                      });
                    }
                  }}
                  aria-label="Copy full chat as notes"
                  title="Copy full chat as notes"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-foreground/10 hover:text-foreground cursor-pointer"
                >
                  {copiedAll ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const syl = syllabi.find((s) => s.id === activeSyllabusId);
                    triggerMarkdownDownload(
                      activeSession,
                      syl ? `${syl.course_code ? `${syl.course_code} ` : ""}${syl.course_title}` : undefined
                    );
                    notify({
                      title: "Markdown notes downloaded",
                      body: `Saved "${activeSession.title || "PassAm Study Notes"}" (.md).`,
                      category: "achievement",
                      persist: false,
                    });
                  }}
                  aria-label="Download chat as Markdown notes"
                  title="Download notes (.md)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-foreground/10 hover:text-foreground cursor-pointer"
                >
                  <Download size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const syl = syllabi.find((s) => s.id === activeSyllabusId);
                    triggerPrintableNotesExport(
                      activeSession,
                      syl ? `${syl.course_code ? `${syl.course_code} ` : ""}${syl.course_title}` : undefined
                    );
                    notify({
                      title: "Opening printable PDF view",
                      body: "Choose Save as PDF in the print dialog.",
                      category: "info",
                      persist: false,
                    });
                  }}
                  aria-label="Print or save chat as PDF notes"
                  title="Print / Save as PDF"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-foreground/10 hover:text-foreground cursor-pointer"
                >
                  <Printer size={14} />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const syl = syllabi.find((s) => s.id === activeSyllabusId);
                    const result = await shareSessionNotes(
                      activeSession,
                      syl ? `${syl.course_code ? `${syl.course_code} ` : ""}${syl.course_title}` : undefined
                    );
                    if (result === "shared") {
                      notify({
                        title: "Notes shared",
                        body: "Your study chat was sent via the share menu.",
                        category: "achievement",
                        persist: false,
                      });
                    } else if (result === "copied") {
                      notify({
                        title: "Copied to share",
                        body: "Share sheet isn't available here—notes were copied to your clipboard.",
                        category: "info",
                        persist: false,
                      });
                    }
                  }}
                  aria-label="Share chat notes"
                  title="Share notes"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-foreground/10 hover:text-foreground cursor-pointer"
                >
                  <Share2 size={14} />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={toggleLowDataMode}
              aria-pressed={lowDataMode}
              title={lowDataMode ? "Disable Low-Data Mode" : "Enable Low-Data Mode for concise responses"}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                lowDataMode
                  ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                  : "glass border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              <Wifi size={12} />
              <span className="hidden xl:inline">{lowDataMode ? "Low-Data On" : "Low-Data"}</span>
            </button>
            <button
              onClick={createNewChat}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary text-primary-foreground rounded-xl text-xs font-bold hover:bg-primary/90 transition-all cursor-pointer shadow-sm shadow-primary/20 whitespace-nowrap shrink-0"
            >
              <Plus size={13} /> <span className="hidden sm:inline">New Chat</span>
            </button>
          </div>
        </div>

        {/* Messages */}
        <div
          ref={messagesContainerRef}
          onScroll={(event) => {
            const element = event.currentTarget;
            shouldAutoScrollRef.current =
              element.scrollHeight - element.scrollTop - element.clientHeight < 96;
          }}
          className="flex-1 overflow-y-auto py-4 md:py-5 space-y-4 md:space-y-5 scrollbar-hide pr-1"
          aria-label="Study chat messages"
        >
          {activeSession?.messages.map(msg => {
            const isLiveResponse =
              isStreaming &&
              msg.role === "assistant" &&
              msg.id === activeSession.messages[activeSession.messages.length - 1]?.id;

            return (
              <div key={msg.id} className={`flex w-full gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                {msg.role === "assistant" && (
                  <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/15 to-accent/10 text-primary shadow-sm">
                    <BrainCircuit size={16} />
                  </div>
                )}
                <div className={`min-w-0 ${
                  msg.role === "user"
                    ? "max-w-[90%] rounded-3xl rounded-br-md border border-primary/25 bg-primary px-4 py-3 text-primary-foreground shadow-lg shadow-primary/10 md:max-w-[76%] md:px-5 md:py-4"
                    : "w-full max-w-3xl rounded-3xl rounded-bl-md border border-border/70 bg-card/80 px-4 py-4 shadow-sm backdrop-blur-md md:px-6 md:py-5"
                }`}>
                  {msg.role === "assistant" && (
                    <div className="mb-3 flex items-center justify-between gap-3 border-b border-border/50 pb-2.5">
                      <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-primary">
                        PassAm Study Tutor
                      </span>
                      {isLiveResponse ? (
                        <span role="status" className="flex items-center gap-1.5 text-[10px] font-bold text-accent">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                          Writing response
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-muted-foreground">Study answer</span>
                      )}
                    </div>
                  )}
                  {msg.role === "assistant" && msg.content === "" ? (
                    <div role="status" className="study-chat-loader flex items-center gap-3 py-1 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1" aria-hidden="true">
                        {[0, 140, 280].map((delay) => (
                          <span
                            key={delay}
                            className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/70"
                            style={{ animationDelay: `${delay}ms` }}
                          />
                        ))}
                      </span>
                      <span>Thinking through your question…</span>
                    </div>
                  ) : msg.role === "assistant" ? (
                    <AIResponseContent content={msg.content} isStreaming={isLiveResponse} />
                  ) : (
                    <p className="whitespace-pre-wrap text-sm font-semibold leading-relaxed">{msg.content}</p>
                  )}
                  {msg.id !== "welcome-1" && (
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <p className={`text-[10px] font-medium tabular-nums ${msg.role === "user" ? "text-primary-foreground/65" : "text-muted-foreground/70"}`}>
                        {new Date(msg.timestamp).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" })}
                      </p>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await copyTextToClipboard(msg.content);
                          if (ok) {
                            setCopiedMsgId(msg.id);
                            window.setTimeout(() => setCopiedMsgId(null), 1600);
                            notify({
                              title: "Message copied",
                              body: "Copied to your clipboard.",
                              category: "achievement",
                              persist: false,
                              durationMs: 2200,
                            });
                          }
                        }}
                        aria-label="Copy message"
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                          msg.role === "user"
                            ? "text-primary-foreground/75 hover:text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {copiedMsgId === msg.id ? <Check size={12} /> : <Copy size={12} />}
                        <span>{copiedMsgId === msg.id ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Attachment preview */}
        {attachedFile && (
          <div className="mb-2 p-3 glass rounded-2xl border border-primary/30 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-primary/10 text-primary rounded-lg">
                {attachedFile.type.startsWith("image/") ? <ImageIcon size={15} aria-hidden="true" /> : <FileText size={15} />}
              </div>
              <div>
                <p className="text-xs font-black truncate max-w-[200px]">{attachedFile.name}</p>
                <p className="text-[10px] text-muted-foreground">{attachedFile.size}</p>
              </div>
            </div>
            <button onClick={removeAttachment} className="p-1 text-muted-foreground hover:text-rose-400 cursor-pointer"><X size={14} /></button>
          </div>
        )}

        {/* Notice banner */}
        {chatNotice && (
          <div className="mb-2 px-4 py-2.5 glass rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs font-semibold flex items-center justify-between gap-2 shrink-0">
            <span>{chatNotice}</span>
            <button type="button" onClick={() => setChatNotice(null)} className="p-0.5 hover:text-white cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Grounded Quick Tutor Actions + Input bar */}
        <div className="shrink-0 space-y-2">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
            {[
              {
                label: "Explain Simply",
                prompt: "Explain this concept simply using an everyday Nigerian analogy.",
              },
              {
                label: "Step-by-Step",
                prompt: "Teach me the next topic in my active syllabus step by step, one subtopic at a time.",
              },
              {
                label: "Ask Me Questions",
                prompt: "Quiz me interactively with 3 short questions on this topic, waiting for my answers one by one.",
              },
              {
                label: "Explain My Mistakes",
                prompt:
                  weakTopics.length > 0
                    ? `Help me fix common mistakes in my weak topics: ${weakTopics.slice(0, 3).join(", ")}.`
                    : "Show me the most common mistakes students make in this topic and how to avoid them.",
              },
              {
                label: "Teach Me Again",
                prompt: "Teach me that again from a fresh angle with a worked example.",
              },
              {
                label: "Summarise Topic",
                prompt: "Summarise the key definitions, formulas, and exam points in bullet points.",
              },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={isStreaming}
                onClick={() => void sendChat(chip.prompt)}
                className="shrink-0 rounded-lg border border-border/60 bg-background/60 px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors cursor-pointer disabled:opacity-50"
              >
                {chip.label}
              </button>
            ))}
          </div>
          <form onSubmit={handleSubmit} className="flex items-end gap-2 bg-card border border-border p-2 rounded-3xl shadow-sm focus-within:border-primary/50 transition-colors">
            <input type="file" ref={fileInputRef} onChange={handleFileChange}
              accept=".txt,.md,.csv,.json,.log,text/*" className="hidden" />
            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isUploading}
              aria-label="Attach a study note"
              className="flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground rounded-full hover:bg-foreground/5 cursor-pointer shrink-0 transition-colors disabled:opacity-50">
              {isUploading ? <Loader2 size={18} className="animate-spin text-primary" />
                : uploadSuccess ? <Check size={18} className="text-green-400" />
                : <Paperclip size={18} />}
            </button>

            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={isRecording ? "Listening…" : isTranscribing ? "Transcribing…" : "Ask your AI tutor…"}
              className={`flex-1 bg-transparent border-none focus:outline-none resize-none max-h-32 min-h-[40px] py-2.5 text-base md:text-sm scrollbar-hide ${isRecording ? "text-red-500 animate-pulse" : ""}`}
              rows={1}
              disabled={isStreaming || isRecording || isTranscribing}
            />

            {isStreaming ? (
              <button type="button" onClick={stopStreaming} className="p-2.5 bg-red-500/20 text-red-400 rounded-full hover:bg-red-500/30 cursor-pointer shrink-0 transition-all">
                <StopCircle size={17} />
              </button>
            ) : isRecording ? (
              <button type="button" onClick={stopRecording} className="p-2.5 bg-red-500 text-white rounded-full animate-pulse cursor-pointer shrink-0">
                <Square size={17} className="fill-current" />
              </button>
            ) : isTranscribing ? (
              <button type="button" disabled className="p-2.5 bg-accent/20 text-accent rounded-full shrink-0">
                <Loader2 size={17} className="animate-spin" />
              </button>
            ) : (input.trim() || attachedFile) ? (
              <button type="submit" className="p-2.5 bg-primary text-primary-foreground rounded-full hover:scale-105 active:scale-95 shadow-md shadow-primary/20 cursor-pointer shrink-0 transition-all">
                <Send size={17} />
              </button>
            ) : (
              <button type="button" onClick={startRecording} className="p-2.5 bg-accent/20 text-accent rounded-full hover:bg-accent/30 cursor-pointer shrink-0 transition-colors">
                <Mic size={17} />
              </button>
            )}
          </form>
          <p className="text-center mt-1.5 text-[10px] text-muted-foreground">
            TXT · MD · CSV · JSON · Voice · History auto-saved {isDemo === false ? "to account" : "locally"}
          </p>
        </div>
      </div>
    </div>
  );
}
