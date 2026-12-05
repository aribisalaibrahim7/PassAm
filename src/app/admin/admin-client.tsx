"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Plus,
  Search,
  Shield,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import type {
  AuditLogRow,
  ProfileRow,
  QuizRow,
  ResourceRow,
  SubjectRow,
  TopicRow,
} from "@/types/database";

type AdminTab = "overview" | "users" | "curriculum" | "quizzes" | "audit";

interface HardestQuestion {
  question_id: string;
  prompt: string;
  total: number;
  correct: number;
  accuracy_pct: number;
}

const SAMPLE_CSV = `prompt,option_a,option_b,option_c,option_d,correct_option,difficulty,explanation
"What is the SI unit of electrical resistance?","Volt","Ampere","Ohm","Watt",C,easy,"Resistance is measured in Ohms (Ω)."
"Which scheduling algorithm uses a fixed time quantum?","FCFS","Round Robin","SJF","LIFO",B,medium,"Round Robin assigns a fixed time quantum to each process."`;

export function AdminClient({
  adminName,
  adminEmail,
}: {
  adminName: string;
  adminEmail: string;
}) {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // Overview
  const [overview, setOverview] = useState({
    totalUsers: 0,
    totalAttempts: 0,
    publishedQuizzes: 0,
    aiRequestsToday: 0,
  });
  const [hardestQuestions, setHardestQuestions] = useState<HardestQuestion[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  // Users
  const [users, setUsers] = useState<ProfileRow[]>([]);
  const [userSearch, setUserSearch] = useState("");

  // Curriculum & Resources
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [topics, setTopics] = useState<TopicRow[]>([]);
  const [resources, setResources] = useState<ResourceRow[]>([]);

  const [newSubSlug, setNewSubSlug] = useState("");
  const [newSubTitle, setNewSubTitle] = useState("");
  const [newSubTrack, setNewSubTrack] = useState<"university" | "exam_prep" | "both">("both");

  const [newTopicSubId, setNewTopicSubId] = useState("");
  const [newTopicSlug, setNewTopicSlug] = useState("");
  const [newTopicTitle, setNewTopicTitle] = useState("");

  const [newResTitle, setNewResTitle] = useState("");
  const [newResSubId, setNewResSubId] = useState("");
  const [newResMd, setNewResMd] = useState("");

  // Quizzes & CSV Import
  const [quizzes, setQuizzes] = useState<QuizRow[]>([]);
  const [csvTitle, setCsvTitle] = useState("");
  const [csvSubId, setCsvSubId] = useState("");
  const [csvMode, setCsvMode] = useState<"practice" | "exam">("practice");
  const [csvPublishNow, setCsvPublishNow] = useState(true);
  const [csvText, setCsvText] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);

  const loadAllAdminData = useCallback(async (searchTerm = "") => {
    try {
      const [repRes, usrRes, subRes, resRes, qzRes] = await Promise.all([
        fetch("/api/v1/admin/reports/overview", { cache: "no-store" }),
        fetch(`/api/v1/admin/users?q=${encodeURIComponent(searchTerm)}`, { cache: "no-store" }),
        fetch("/api/v1/admin/subjects", { cache: "no-store" }),
        fetch("/api/v1/admin/resources", { cache: "no-store" }),
        fetch("/api/v1/admin/quizzes", { cache: "no-store" }),
      ]);

      if (repRes.ok) {
        const d = await repRes.json();
        if (d.overview) setOverview(d.overview);
        setHardestQuestions(Array.isArray(d.hardestQuestions) ? d.hardestQuestions : []);
        setAuditLogs(Array.isArray(d.auditLogs) ? d.auditLogs : []);
      }
      if (usrRes.ok) {
        const d = await usrRes.json();
        setUsers(Array.isArray(d.users) ? d.users : []);
      }
      if (subRes.ok) {
        const d = await subRes.json();
        const subs = Array.isArray(d.subjects) ? d.subjects : [];
        setSubjects(subs);
        setTopics(Array.isArray(d.topics) ? d.topics : []);
        if (subs.length > 0) {
          setNewTopicSubId((prev) => prev || subs[0].id);
          setNewResSubId((prev) => prev || subs[0].id);
          setCsvSubId((prev) => prev || subs[0].id);
        }
      }
      if (resRes.ok) {
        const d = await resRes.json();
        setResources(Array.isArray(d.resources) ? d.resources : []);
      }
      if (qzRes.ok) {
        const d = await qzRes.json();
        setQuizzes(Array.isArray(d.quizzes) ? d.quizzes : []);
      }
    } catch (err) {
      console.error("Admin load error:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [repRes, usrRes, subRes, resRes, qzRes] = await Promise.all([
          fetch("/api/v1/admin/reports/overview", { cache: "no-store" }),
          fetch("/api/v1/admin/users?q=", { cache: "no-store" }),
          fetch("/api/v1/admin/subjects", { cache: "no-store" }),
          fetch("/api/v1/admin/resources", { cache: "no-store" }),
          fetch("/api/v1/admin/quizzes", { cache: "no-store" }),
        ]);
        if (!active) return;
        if (repRes.ok) {
          const d = await repRes.json();
          if (d.overview) setOverview(d.overview);
          setHardestQuestions(Array.isArray(d.hardestQuestions) ? d.hardestQuestions : []);
          setAuditLogs(Array.isArray(d.auditLogs) ? d.auditLogs : []);
        }
        if (usrRes.ok) {
          const d = await usrRes.json();
          setUsers(Array.isArray(d.users) ? d.users : []);
        }
        if (subRes.ok) {
          const d = await subRes.json();
          const subs = Array.isArray(d.subjects) ? d.subjects : [];
          setSubjects(subs);
          setTopics(Array.isArray(d.topics) ? d.topics : []);
          if (subs.length > 0) {
            setNewTopicSubId((prev) => prev || subs[0].id);
            setNewResSubId((prev) => prev || subs[0].id);
            setCsvSubId((prev) => prev || subs[0].id);
          }
        }
        if (resRes.ok) {
          const d = await resRes.json();
          setResources(Array.isArray(d.resources) ? d.resources : []);
        }
        if (qzRes.ok) {
          const d = await qzRes.json();
          setQuizzes(Array.isArray(d.quizzes) ? d.quizzes : []);
        }
      } catch (err) {
        console.error("Admin load error:", err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleUserSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/v1/admin/users?q=${encodeURIComponent(userSearch)}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const d = await res.json();
      setUsers(Array.isArray(d.users) ? d.users : []);
    }
  };

  const handleUpdateUser = async (
    id: string,
    patch: { role?: "student" | "admin"; is_active?: boolean }
  ) => {
    setNotice(null);
    const res = await fetch(`/api/v1/admin/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const d = await res.json();
    if (!res.ok) {
      setNotice(d?.error?.message || "Failed to update user.");
      return;
    }
    setNotice("User account updated.");
    await loadAllAdminData(userSearch);
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/admin/subjects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "subject",
        slug: newSubSlug.trim().toLowerCase(),
        title: newSubTitle.trim(),
        track: newSubTrack,
        is_published: true,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setNotice(d?.error?.message || "Failed to create subject.");
      return;
    }
    setNewSubSlug("");
    setNewSubTitle("");
    setNotice("Subject created.");
    await loadAllAdminData(userSearch);
  };

  const handleCreateTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopicSubId) return;
    const res = await fetch("/api/v1/admin/subjects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "topic",
        subject_id: newTopicSubId,
        slug: newTopicSlug.trim().toLowerCase(),
        title: newTopicTitle.trim(),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setNotice(d?.error?.message || "Failed to create topic.");
      return;
    }
    setNewTopicSlug("");
    setNewTopicTitle("");
    setNotice("Topic created.");
    await loadAllAdminData(userSearch);
  };

  const handleDeleteTaxonomy = async (kind: "subject" | "topic", id: string) => {
    if (!confirm(`Delete this ${kind}?`)) return;
    const res = await fetch(
      `/api/v1/admin/subjects?kind=${kind}&id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setNotice(`${kind} deleted.`);
      await loadAllAdminData(userSearch);
    }
  };

  const handleCreateResource = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/admin/resources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject_id: newResSubId || null,
        title: newResTitle.trim(),
        type: "note",
        content_md: newResMd,
        is_published: true,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setNotice(d?.error?.message || "Failed to create resource.");
      return;
    }
    setNewResTitle("");
    setNewResMd("");
    setNotice("Markdown study note published.");
    await loadAllAdminData(userSearch);
  };

  const handleDeleteResource = async (id: string) => {
    if (!confirm("Delete this study resource?")) return;
    const res = await fetch(`/api/v1/admin/resources?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNotice("Resource deleted.");
      await loadAllAdminData(userSearch);
    }
  };

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportingCsv(true);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/admin/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: csvTitle.trim(),
          subject_id: csvSubId || null,
          mode: csvMode,
          publish_immediately: csvPublishNow,
          csv_text: csvText,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        throw new Error(d?.error?.message || "CSV import failed.");
      }
      setCsvTitle("");
      setCsvText("");
      setNotice(`Imported ${d.importedCount} question(s) into "${d.quiz.title}".`);
      await loadAllAdminData(userSearch);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "CSV import failed.");
    } finally {
      setImportingCsv(false);
    }
  };

  const handleQuizStatus = async (
    quizId: string,
    status: "published" | "archived" | "draft",
    createNewVersion = false
  ) => {
    setNotice(null);
    const res = await fetch(`/api/v1/quizzes/${encodeURIComponent(quizId)}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, create_new_version: createNewVersion }),
    });
    const d = await res.json();
    if (!res.ok) {
      setNotice(d?.error?.message || "Failed to update quiz.");
      return;
    }
    setNotice(
      createNewVersion
        ? `Created version v${d.quiz.version} of "${d.quiz.title}".`
        : `Quiz updated to ${status}.`
    );
    await loadAllAdminData(userSearch);
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto space-y-6 md:space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-primary/15 text-primary border border-primary/25">
            <Shield size={24} />
          </div>
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight">Admin Content Studio</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Signed in as {adminName} ({adminEmail})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 bg-foreground/5 p-1 rounded-2xl border border-border/50">
          {(
            [
              { id: "overview", label: "Overview", icon: Activity },
              { id: "users", label: "Users", icon: Users },
              { id: "curriculum", label: "Curriculum & Notes", icon: BookOpen },
              { id: "quizzes", label: "Quizzes & CSV", icon: FileSpreadsheet },
              { id: "audit", label: "Audit Logs", icon: Layers },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                  tab === item.id
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon size={13} /> {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="p-4 rounded-2xl glass border border-primary/30 text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 size={14} className="text-emerald-400" /> {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="glass p-12 rounded-3xl text-center text-xs text-muted-foreground">
          <Loader2 size={18} className="inline animate-spin mr-2" /> Loading admin workspace…
        </div>
      ) : (
        <>
          {/* Tab 1: Overview & Reports */}
          {tab === "overview" && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="glass p-5 rounded-3xl border border-border/60">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">Registered Users</p>
                  <p className="text-3xl font-black mt-1">{overview.totalUsers}</p>
                </div>
                <div className="glass p-5 rounded-3xl border border-border/60">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">Quiz Attempts</p>
                  <p className="text-3xl font-black mt-1">{overview.totalAttempts}</p>
                </div>
                <div className="glass p-5 rounded-3xl border border-border/60">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">Published Quizzes</p>
                  <p className="text-3xl font-black mt-1">{overview.publishedQuizzes}</p>
                </div>
                <div className="glass p-5 rounded-3xl border border-border/60">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">AI Requests Today</p>
                  <p className="text-3xl font-black mt-1">{overview.aiRequestsToday}</p>
                </div>
              </div>

              <div className="glass p-6 rounded-3xl border border-border/60 space-y-4">
                <h2 className="text-lg font-extrabold">Hardest Questions (Lowest Accuracy)</h2>
                {hardestQuestions.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No question-level attempt answers logged yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {hardestQuestions.map((hq) => (
                      <div
                        key={hq.question_id}
                        className="p-3.5 rounded-2xl bg-foreground/5 border border-border/40 flex items-center justify-between gap-4 text-xs"
                      >
                        <p className="font-semibold line-clamp-2">{hq.prompt}</p>
                        <span className="font-black text-rose-400 shrink-0">
                          {hq.accuracy_pct}% ({hq.correct}/{hq.total})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 2: Users */}
          {tab === "users" && (
            <div className="space-y-4">
              <form onSubmit={handleUserSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search students by name or email..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-background border border-border text-xs font-semibold"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold cursor-pointer"
                >
                  Search
                </button>
              </form>

              <div className="space-y-2.5">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="glass p-4 rounded-2xl border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-sm">{u.full_name}</p>
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-primary/15 text-primary">
                          {u.role}
                        </span>
                        {u.is_active === false && (
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-rose-500/15 text-rose-400">
                            Deactivated
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">{u.email}</p>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateUser(u.id, {
                            role: u.role === "admin" ? "student" : "admin",
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-foreground/5 border border-border text-xs font-bold hover:bg-foreground/10 cursor-pointer"
                      >
                        Make {u.role === "admin" ? "Student" : "Admin"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateUser(u.id, {
                            is_active: u.is_active === false,
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-foreground/5 border border-border text-xs font-bold hover:bg-rose-500/10 cursor-pointer"
                      >
                        {u.is_active === false ? "Activate" : "Deactivate"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tab 3: Curriculum & Notes */}
          {tab === "curriculum" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <form
                  onSubmit={handleCreateSubject}
                  className="glass p-5 rounded-3xl border border-border/60 space-y-3"
                >
                  <h3 className="font-extrabold text-sm flex items-center gap-1.5">
                    <Plus size={14} className="text-primary" /> New Subject
                  </h3>
                  <input
                    type="text"
                    value={newSubSlug}
                    onChange={(e) => setNewSubSlug(e.target.value)}
                    placeholder="Slug (e.g. csc-302-algorithms)"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold"
                    required
                  />
                  <input
                    type="text"
                    value={newSubTitle}
                    onChange={(e) => setNewSubTitle(e.target.value)}
                    placeholder="Title (e.g. CSC 302: Algorithms)"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold"
                    required
                  />
                  <select
                    value={newSubTrack}
                    onChange={(e) =>
                      setNewSubTrack(e.target.value as "university" | "exam_prep" | "both")
                    }
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold dark:bg-zinc-900"
                  >
                    <option value="university">University</option>
                    <option value="exam_prep">WAEC / NECO / JAMB</option>
                    <option value="both">Both</option>
                  </select>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold cursor-pointer"
                  >
                    Create Subject
                  </button>
                </form>

                <form
                  onSubmit={handleCreateTopic}
                  className="glass p-5 rounded-3xl border border-border/60 space-y-3"
                >
                  <h3 className="font-extrabold text-sm flex items-center gap-1.5">
                    <Plus size={14} className="text-accent" /> New Topic
                  </h3>
                  <select
                    value={newTopicSubId}
                    onChange={(e) => setNewTopicSubId(e.target.value)}
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold dark:bg-zinc-900"
                    required
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newTopicSlug}
                    onChange={(e) => setNewTopicSlug(e.target.value)}
                    placeholder="Topic slug (e.g. dynamic-programming)"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold"
                    required
                  />
                  <input
                    type="text"
                    value={newTopicTitle}
                    onChange={(e) => setNewTopicTitle(e.target.value)}
                    placeholder="Topic title (e.g. Dynamic Programming)"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold"
                    required
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-accent text-accent-foreground text-xs font-bold cursor-pointer"
                  >
                    Add Topic
                  </button>
                </form>
              </div>

              <div className="glass p-5 rounded-3xl border border-border/60 space-y-3">
                <h3 className="font-extrabold text-sm">Subjects & Topics ({subjects.length})</h3>
                {subjects.map((s) => {
                  const subTopics = topics.filter((t) => t.subject_id === s.id);
                  return (
                    <div
                      key={s.id}
                      className="p-4 rounded-2xl bg-foreground/5 border border-border/40 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-sm">{s.title}</span>
                          <span className="ml-2 text-[10px] uppercase font-bold text-muted-foreground">
                            ({s.track})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteTaxonomy("subject", s.id)}
                          className="p-1.5 rounded-lg hover:bg-rose-500/15 text-muted-foreground hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {subTopics.map((t) => (
                          <span
                            key={t.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-border text-[11px]"
                          >
                            {t.title}
                            <button
                              type="button"
                              onClick={() => void handleDeleteTaxonomy("topic", t.id)}
                              className="text-muted-foreground hover:text-rose-400 cursor-pointer"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Markdown Study Note Publisher */}
              <form
                onSubmit={handleCreateResource}
                className="glass p-5 rounded-3xl border border-border/60 space-y-3"
              >
                <h3 className="font-extrabold text-sm flex items-center gap-1.5">
                  <FileText size={14} className="text-emerald-400" /> Publish Offline Markdown Study Note
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={newResTitle}
                    onChange={(e) => setNewResTitle(e.target.value)}
                    placeholder="Note title"
                    className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold"
                    required
                  />
                  <select
                    value={newResSubId}
                    onChange={(e) => setNewResSubId(e.target.value)}
                    className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold dark:bg-zinc-900"
                  >
                    <option value="">General</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  value={newResMd}
                  onChange={(e) => setNewResMd(e.target.value)}
                  placeholder="# Heading&#10;Write concise Markdown study notes..."
                  className="w-full h-32 bg-background border border-border rounded-xl p-3 text-xs font-mono"
                  required
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  Publish Study Note
                </button>

                {resources.length > 0 && (
                  <div className="pt-4 border-t border-border/30 space-y-2">
                    {resources.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-foreground/5"
                      >
                        <span className="font-semibold">{r.title}</span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteResource(r.id)}
                          className="text-muted-foreground hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </form>
            </div>
          )}

          {/* Tab 4: Quizzes, AI Draft Review & CSV Import */}
          {tab === "quizzes" && (
            <div className="space-y-6">
              <form
                onSubmit={handleCsvImport}
                className="glass p-6 rounded-3xl border border-primary/20 bg-primary/5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="font-extrabold text-sm flex items-center gap-1.5 text-primary">
                    <Upload size={15} /> CSV Question Bank Import
                  </h3>
                  <button
                    type="button"
                    onClick={() => setCsvText(SAMPLE_CSV)}
                    className="text-xs font-bold text-primary underline cursor-pointer self-start"
                  >
                    Load Sample CSV
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={csvTitle}
                    onChange={(e) => setCsvTitle(e.target.value)}
                    placeholder="Quiz title"
                    className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold"
                    required
                  />
                  <select
                    value={csvSubId}
                    onChange={(e) => setCsvSubId(e.target.value)}
                    className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold dark:bg-zinc-900"
                  >
                    <option value="">No subject</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <select
                    value={csvMode}
                    onChange={(e) => setCsvMode(e.target.value as "practice" | "exam")}
                    className="bg-background border border-border rounded-xl px-3 py-2 text-xs font-semibold dark:bg-zinc-900"
                  >
                    <option value="practice">Practice Mode</option>
                    <option value="exam">Exam Mode</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <label className="text-xs font-semibold flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={csvPublishNow}
                      onChange={(e) => setCsvPublishNow(e.target.checked)}
                    />
                    Publish immediately
                  </label>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => void handleCsvFileUpload(e)}
                    className="text-xs"
                  />
                </div>

                <textarea
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder="prompt,option_a,option_b,option_c,option_d,correct_option,difficulty,explanation"
                  className="w-full h-36 bg-background border border-border rounded-xl p-3 text-xs font-mono"
                  required
                />

                <button
                  type="submit"
                  disabled={importingCsv}
                  className="px-6 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {importingCsv ? "Importing…" : "Import CSV Questions"}
                </button>
              </form>

              <div className="space-y-3">
                <h3 className="font-extrabold text-base">All Quizzes & AI Drafts ({quizzes.length})</h3>
                {quizzes.map((q) => (
                  <div
                    key={q.id}
                    className="glass p-4 rounded-2xl border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm">{q.title}</span>
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-foreground/10">
                          {q.status}
                        </span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-primary/15 text-primary">
                          {q.mode} · {q.source} · v{q.version}
                        </span>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      {q.status !== "published" && (
                        <button
                          type="button"
                          onClick={() => void handleQuizStatus(q.id, "published")}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Publish
                        </button>
                      )}
                      {q.status === "published" && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleQuizStatus(q.id, "published", true)}
                            className="px-3 py-1.5 rounded-xl bg-primary/15 text-primary text-xs font-bold cursor-pointer"
                          >
                            New Version
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleQuizStatus(q.id, "archived")}
                            className="px-3 py-1.5 rounded-xl bg-foreground/5 border border-border text-xs font-bold cursor-pointer"
                          >
                            Archive
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tab 5: Audit Logs */}
          {tab === "audit" && (
            <div className="glass p-6 rounded-3xl border border-border/60 space-y-3">
              <h2 className="text-lg font-extrabold">Admin Audit Trail</h2>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-muted-foreground">No admin actions recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-foreground/5 border border-border/40 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-black text-primary mr-2">{log.action}</span>
                        <span className="text-muted-foreground">
                          {log.entity} {log.entity_id ? `(${log.entity_id})` : ""}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        {new Date(log.created_at).toLocaleString("en-NG")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
