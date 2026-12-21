"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  GraduationCap,
  Loader2,
  MessageSquare,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  Upload,
  Wand2,
} from "lucide-react";
import { CurriculumLearningModal } from "@/components/curriculum-learning-modal";
import { useNotifications } from "@/components/notification-provider";
import { paceDisplayLabel } from "@/lib/curriculum/generators";
import { resolveOfflineUser } from "@/lib/offline/auth-cache";
import {
  deleteLocalSyllabus,
  readDemoProfileStorage,
  readDemoSurveyStorage,
  readLocalSyllabi,
  saveLocalSyllabus,
  type SurveyProfile,
} from "@/utils/demo-storage";
import type { SyllabusDocumentRecord, SyllabusTopicRecord } from "@/types/database";

const SAMPLE_OUTLINE = `CSC 201: Data Structures and Algorithms
Module 1: Asymptotic Complexity and Recursion
- Big-O, Omega, and Theta notation
- Recurrence relations and Master Theorem
Module 2: Linear Data Structures
- Arrays, Singly and Doubly Linked Lists
- Stacks, Queues, and Circular Buffers
Module 3: Trees and Binary Search Trees
- Tree traversals (Preorder, Inorder, Postorder)
- AVL balancing and Heap priority queues
Module 4: Sorting and Searching Algorithms
- Merge Sort, Quick Sort, Binary Search
- Hash tables and collision resolution`;

export default function CurriculumPage() {
  const { notify } = useNotifications();
  const [syllabi, setSyllabi] = useState<SyllabusDocumentRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const [surveyProfile, setSurveyProfile] = useState<SurveyProfile | null>(null);

  // Builder / Editor state
  const [inputMode, setInputMode] = useState<"generate" | "upload" | "paste">("generate");
  const [courseCode, setCourseCode] = useState("");
  const [courseTitle, setCourseTitle] = useState("");
  const [academicLevel, setAcademicLevel] = useState("");
  const [courseGoals, setCourseGoals] = useState("");
  const [rawText, setRawText] = useState("");
  const [originalFilename, setOriginalFilename] = useState("");
  const [sourceType, setSourceType] = useState<"pdf" | "docx" | "txt" | "paste" | "generated">("generated");

  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const [newTopicTitle, setNewTopicTitle] = useState("");
  const [learningModal, setLearningModal] = useState<{
    topicId: string;
    initialMode: "lesson" | "quiz";
  } | null>(null);

  const activeSyllabus = syllabi.find((s) => s.id === selectedId) ?? null;
  const activeLearningTopic = learningModal
    ? activeSyllabus?.topics?.find((t) => t.id === learningModal.topicId) ?? null
    : null;

  useEffect(() => {
    let active = true;
    (async () => {
      const identity = await resolveOfflineUser();
      const demoMode = !identity || identity.isDemo;
      if (active) {
        setIsDemo(demoMode);
        setSurveyProfile(readDemoSurveyStorage().surveyProfile);
      }

      const cached = readLocalSyllabi();
      if (active && cached.length > 0) {
        setSyllabi(cached);
        setSelectedId((prev) => prev ?? cached[0]?.id ?? null);
      }

      if (!demoMode && typeof navigator !== "undefined" && navigator.onLine) {
        try {
          const res = await fetch("/api/v1/syllabi", { cache: "no-store" });
          if (res.ok) {
            const data = await res.json();
            const remote = Array.isArray(data.syllabi)
              ? (data.syllabi as SyllabusDocumentRecord[])
              : [];
            if (active && remote.length > 0) {
              setSyllabi(remote);
              setSelectedId((prev) => prev ?? remote[0]?.id ?? null);
              remote.forEach((item) => saveLocalSyllabus(item));
            }
          }
        } catch {
          // Keep offline cache if unreachable
        }
      }

      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const persistSyllabus = (doc: SyllabusDocumentRecord) => {
    const next = saveLocalSyllabus(doc);
    setSyllabi(next);
    setSelectedId(doc.id);
  };

  const handleFileUpload = async (file: File | null) => {
    if (!file) return;
    setFeedback(null);
    setParsing(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (courseTitle.trim()) formData.append("course_title", courseTitle.trim());
      if (courseCode.trim()) formData.append("course_code", courseCode.trim());

      const res = await fetch("/api/v1/syllabi/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error?.message || "Could not parse the uploaded document.",
        });
        return;
      }

      setOriginalFilename(data.originalFilename || file.name);
      setSourceType(data.sourceType || "pdf");
      setRawText(data.rawText || "");
      if (data.extracted?.course_code) setCourseCode(data.extracted.course_code);
      if (data.extracted?.course_title) setCourseTitle(data.extracted.course_title);

      // Immediately save structured draft via /parse so user can edit & approve
      await handleParseAndCreateDraft({
        rawTextOverride: data.rawText,
        courseCodeOverride: data.extracted?.course_code || courseCode,
        courseTitleOverride: data.extracted?.course_title || courseTitle || file.name,
        sourceTypeOverride: data.sourceType || "pdf",
        filenameOverride: data.originalFilename || file.name,
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Failed to upload syllabus. Check your connection or paste the outline text directly.",
      });
    } finally {
      setParsing(false);
    }
  };

  const handleParseAndCreateDraft = async (overrides?: {
    rawTextOverride?: string;
    courseCodeOverride?: string;
    courseTitleOverride?: string;
    sourceTypeOverride?: "pdf" | "docx" | "txt" | "paste";
    filenameOverride?: string;
  }) => {
    const text = (overrides?.rawTextOverride ?? rawText).trim();
    const title = (overrides?.courseTitleOverride ?? courseTitle).trim() || "Untitled Course";
    const code = (overrides?.courseCodeOverride ?? courseCode).trim();

    if (text.length < 10) {
      setFeedback({
        type: "error",
        text: "Please upload a file or paste at least a short course outline (10+ characters).",
      });
      return;
    }

    setFeedback(null);
    setParsing(true);
    try {
      const res = await fetch("/api/v1/syllabi/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course_code: code,
          course_title: title,
          academic_level: academicLevel.trim(),
          source_type: overrides?.sourceTypeOverride ?? sourceType,
          original_filename: overrides?.filenameOverride ?? originalFilename,
          raw_text: text,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.syllabus) {
        setFeedback({
          type: "error",
          text: data?.error?.message || "Could not structure topics from this outline.",
        });
        return;
      }

      persistSyllabus(data.syllabus as SyllabusDocumentRecord);
      setFeedback({
        type: "ok",
        text: "Topics extracted! Review and edit the topic tree below, then click Approve Curriculum.",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while parsing syllabus. Try again when connected.",
      });
    } finally {
      setParsing(false);
    }
  };

  const handleGenerateCurriculum = async () => {
    const title = courseTitle.trim();
    if (title.length < 2) {
      setFeedback({
        type: "error",
        text: "Type a course or subject name first (for example, SS3 Physics or CSC 201).",
      });
      return;
    }

    setFeedback(null);
    setParsing(true);
    try {
      const demoProf = readDemoProfileStorage();
      const res = await fetch("/api/v1/syllabi/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          course_code: courseCode.trim(),
          course_title: title,
          academic_level: academicLevel.trim(),
          goals: courseGoals.trim(),
          learning_pace: surveyProfile?.learningPace ?? "steady",
          explanation_style: surveyProfile?.explanationStyle ?? "",
          student_category: demoProf.studentCategory,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.syllabus) {
        setFeedback({
          type: "error",
          text: data?.error?.message || "Could not generate curriculum for this subject.",
        });
        return;
      }

      persistSyllabus(data.syllabus as SyllabusDocumentRecord);
      setFeedback({
        type: "ok",
        text: `Generated "${title}" tailored to your ${paceDisplayLabel(surveyProfile?.learningPace).toLowerCase()}. Open any topic to learn with analogies and verify understanding.`,
      });
      notify({
        title: "Course curriculum ready",
        body: `${(data.syllabus.topics ?? []).length} modules created for ${title}.`,
        category: "achievement",
      });
      setCourseGoals("");
    } catch {
      setFeedback({
        type: "error",
        text: "Could not reach the curriculum generator. Check your connection and try again.",
      });
    } finally {
      setParsing(false);
    }
  };

  const updateActiveTopics = (
    updater: (topics: SyllabusTopicRecord[]) => SyllabusTopicRecord[]
  ) => {
    if (!activeSyllabus) return;
    const nextTopics = updater(activeSyllabus.topics ?? []).map((t, idx) => ({
      ...t,
      position: idx,
    }));
    const updated: SyllabusDocumentRecord = {
      ...activeSyllabus,
      topics: nextTopics,
      updated_at: new Date().toISOString(),
    };
    persistSyllabus(updated);
  };

  const handlePatchTopic = (topicId: string, patch: Partial<SyllabusTopicRecord>) => {
    updateActiveTopics((list) =>
      list.map((t) => (t.id === topicId ? { ...t, ...patch } : t))
    );
  };

  const handleMoveTopic = (idx: number, delta: -1 | 1) => {
    updateActiveTopics((topics) => {
      const target = idx + delta;
      if (target < 0 || target >= topics.length) return topics;
      const copy = [...topics];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleAddTopic = () => {
    const title = newTopicTitle.trim();
    if (!title || !activeSyllabus) return;
    updateActiveTopics((topics) => [
      ...topics,
      {
        id: crypto.randomUUID(),
        syllabus_id: activeSyllabus.id,
        parent_topic_id: null,
        title,
        subtopics: [],
        learning_objectives: [],
        prerequisite_topic_ids: [],
        position: topics.length,
        confidence: 1,
        needs_review: false,
        is_completed: false,
      },
    ]);
    setNewTopicTitle("");
  };

  const handleSaveEdits = async () => {
    if (!activeSyllabus) return;
    const topics = activeSyllabus.topics ?? [];
    if (topics.length === 0) {
      setFeedback({ type: "error", text: "Keep at least one topic in your syllabus." });
      return;
    }
    setSaving(true);
    setFeedback(null);

    try {
      if (!isDemo && navigator.onLine) {
        const res = await fetch(`/api/v1/syllabi/${activeSyllabus.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            course_code: activeSyllabus.course_code,
            course_title: activeSyllabus.course_title,
            academic_level: activeSyllabus.academic_level,
            topics: topics.map((t, idx) => ({
              id: t.id,
              title: t.title,
              subtopics: t.subtopics,
              learning_objectives: t.learning_objectives,
              prerequisite_topic_ids: t.prerequisite_topic_ids,
              position: idx,
              is_completed: t.is_completed,
              needs_review: t.needs_review,
            })),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.syllabus) persistSyllabus(data.syllabus as SyllabusDocumentRecord);
        }
      } else {
        persistSyllabus(activeSyllabus);
      }
      setFeedback({ type: "ok", text: "Curriculum edits saved." });
    } catch {
      persistSyllabus(activeSyllabus);
      setFeedback({ type: "ok", text: "Saved offline in this browser." });
    } finally {
      setSaving(false);
    }
  };

  const handleApproveSyllabus = async () => {
    if (!activeSyllabus) return;
    setApproving(true);
    setFeedback(null);
    await handleSaveEdits();

    const approvedLocal: SyllabusDocumentRecord = {
      ...activeSyllabus,
      approval_status: "approved",
      topics: (activeSyllabus.topics ?? []).map((t) => ({ ...t, needs_review: false })),
      updated_at: new Date().toISOString(),
    };

    try {
      if (!isDemo && navigator.onLine) {
        const res = await fetch(`/api/v1/syllabi/${activeSyllabus.id}/approve`, {
          method: "POST",
        });
        if (res.ok) {
          const data = await res.json();
          if (data.syllabus) {
            persistSyllabus(data.syllabus as SyllabusDocumentRecord);
            setFeedback({
              type: "ok",
              text: "Curriculum approved! Diagnostic tests, targeted practice, and tutor grounding are ready.",
            });
            setApproving(false);
            return;
          }
        }
      }
      persistSyllabus(approvedLocal);
      setFeedback({
        type: "ok",
        text: "Curriculum approved! Launch a diagnostic test or practice session below.",
      });
    } catch {
      persistSyllabus(approvedLocal);
      setFeedback({
        type: "ok",
        text: "Curriculum approved locally and queued for sync.",
      });
    } finally {
      setApproving(false);
    }
  };

  const handleDeleteSyllabus = async (id: string) => {
    const next = deleteLocalSyllabus(id);
    setSyllabi(next);
    if (selectedId === id) {
      setSelectedId(next[0]?.id ?? null);
    }
    if (!isDemo && navigator.onLine) {
      try {
        await fetch(`/api/v1/syllabi/${id}`, { method: "DELETE" });
      } catch {
        // Ignore network deletion error if already removed locally
      }
    }
  };

  const startNewCourse = () => {
    setSelectedId(null);
    setCourseCode("");
    setCourseTitle("");
    setCourseGoals("");
    setRawText("");
    setOriginalFilename("");
    setInputMode("generate");
    setFeedback(null);
  };

  const activeTopics = activeSyllabus?.topics ?? [];
  const completedCount = activeTopics.filter((t) => t.is_completed).length;
  const coveragePct =
    activeTopics.length > 0 ? Math.round((completedCount / activeTopics.length) * 100) : 0;

  return (
    <div className="p-4 sm:p-6 md:p-10 space-y-8 animate-in fade-in duration-500 max-w-6xl mx-auto">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border/40 pb-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-bold uppercase tracking-wider">
            <BookOpen size={14} /> My Curriculum
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">
            Course Builder &amp; Topic Mastery
          </h1>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Type any course or subject to generate a syllabus tailored to your survey pace, or
            upload/paste an outline. Learn each lesson with everyday analogies, verify mastery with
            a 5-question quiz (70%+), and unlock full course exam prep.
          </p>
        </div>

        <button
          type="button"
          onClick={startNewCourse}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus size={16} /> New Course
        </button>
      </header>

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
          }`}
        >
          {feedback.type === "error" ? (
            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Syllabi List */}
        <aside className="lg:col-span-4 space-y-3">
          <div className="rounded-2xl border border-border/50 bg-card/80 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                Your Courses
              </h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                {syllabi.length} saved
              </span>
            </div>

            {loading ? (
              <div className="py-6 flex items-center justify-center text-muted-foreground text-sm gap-2">
                <Loader2 size={16} className="animate-spin" /> Loading courses...
              </div>
            ) : syllabi.length === 0 ? (
              <p className="text-xs text-muted-foreground py-3 leading-relaxed">
                No syllabus uploaded yet. Upload a PDF/DOCX outline or paste a course syllabus on
                the right to begin.
              </p>
            ) : (
              <div className="space-y-2">
                {syllabi.map((doc) => {
                  const total = doc.topics?.length ?? 0;
                  const done = doc.topics?.filter((t) => t.is_completed).length ?? 0;
                  const isSelected = doc.id === selectedId;
                  return (
                    <div
                      key={doc.id}
                      className={`rounded-xl border p-3 transition-colors ${
                        isSelected
                          ? "border-primary bg-primary/10"
                          : "border-border/40 bg-background/40 hover:border-border"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(doc.id);
                            setFeedback(null);
                          }}
                          className="text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <p className="text-sm font-bold truncate text-foreground">
                            {doc.course_code ? `${doc.course_code} · ` : ""}
                            {doc.course_title}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                            {total} topics · {done}/{total} done ·{" "}
                            <span
                              className={
                                doc.approval_status === "approved"
                                  ? "text-emerald-400 font-semibold"
                                  : "text-amber-400 font-semibold"
                              }
                            >
                              {doc.approval_status === "approved" ? "Approved" : "Draft"}
                            </span>
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${doc.course_title}`}
                          onClick={() => handleDeleteSyllabus(doc.id)}
                          className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Main Workspace: Either Upload/Paste Builder OR Topic Tree Verifier */}
        <section className="lg:col-span-8 space-y-6">
          {!activeSyllabus ? (
            <div className="rounded-2xl border border-border/50 bg-card/80 p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">Add a Course or Exam Syllabus</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Accepted formats: PDF (digital or scanned), Word (.docx), Text (.txt / .md), or
                    pasted text.
                  </p>
                </div>
                <div className="flex flex-wrap rounded-xl border border-border/60 bg-background/50 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setInputMode("generate");
                      setSourceType("generated");
                    }}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                      inputMode === "generate"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Wand2 size={13} /> Generate Course
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode("upload")}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                      inputMode === "upload"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Upload size={13} /> Upload File
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode("paste")}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                      inputMode === "paste"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <ClipboardPaste size={13} /> Paste Outline
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Course Code (optional)
                  </label>
                  <input
                    type="text"
                    value={courseCode}
                    onChange={(e) => setCourseCode(e.target.value)}
                    placeholder="e.g. CSC 201 / JAMB"
                    className="w-full rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Course or Subject Title
                  </label>
                  <input
                    type="text"
                    value={courseTitle}
                    onChange={(e) => setCourseTitle(e.target.value)}
                    placeholder="e.g. Data Structures & Algorithms, SS3 Physics"
                    className="w-full rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Level / Exam Target (optional)
                </label>
                <input
                  type="text"
                  value={academicLevel}
                  onChange={(e) => setAcademicLevel(e.target.value)}
                  placeholder="e.g. 200L, ND II, SS 3, JAMB UTME"
                  className="w-full rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                />
              </div>

              {inputMode === "generate" ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-bold text-foreground">
                        Tailored to your learning survey:{" "}
                        <span className="text-primary">
                          {paceDisplayLabel(surveyProfile?.learningPace)}
                        </span>
                      </p>
                      <p className="text-muted-foreground">
                        {surveyProfile?.explanationStyle
                          ? `Style: ${surveyProfile.explanationStyle}`
                          : "Lessons include relatable everyday analogies for every subtopic plus a 5-question verification quiz."}
                      </p>
                    </div>
                    <Link
                      href="/survey"
                      className="text-primary font-bold hover:underline whitespace-nowrap shrink-0"
                    >
                      Adjust Pace →
                    </Link>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1">
                      Specific goal or focus areas (optional)
                    </label>
                    <textarea
                      rows={3}
                      value={courseGoals}
                      onChange={(e) => setCourseGoals(e.target.value)}
                      placeholder="e.g. Focus heavily on organic chemistry reactions, WAEC past questions, and simple analogies."
                      className="w-full rounded-xl border border-border/60 bg-background/60 p-3 text-sm focus:border-primary focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={parsing}
                    onClick={() => void handleGenerateCurriculum()}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {parsing ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Wand2 size={16} />
                    )}
                    {parsing ? "Building Course Curriculum..." : "Generate Tailored Curriculum"}
                  </button>
                </div>
              ) : inputMode === "upload" ? (
                <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border/70 bg-background/40 px-6 py-10 text-center hover:border-primary/60 transition-colors cursor-pointer">
                  <FileText size={30} className="text-primary mb-2" />
                  <span className="text-sm font-bold text-foreground">
                    {parsing
                      ? "Extracting syllabus topics..."
                      : "Choose PDF, DOCX, TXT, or MD file"}
                  </span>
                  <span className="text-xs text-muted-foreground mt-1">
                    Up to 5 MB · Digital &amp; scanned outlines supported
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
                    className="sr-only"
                    disabled={parsing}
                    onChange={(e) => handleFileUpload(e.target.files?.[0] ?? null)}
                  />
                </label>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-muted-foreground">
                      Paste course outline, module list, or exam topics
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setCourseCode("CSC 201");
                        setCourseTitle("Data Structures and Algorithms");
                        setAcademicLevel("200L");
                        setRawText(SAMPLE_OUTLINE);
                        setSourceType("paste");
                      }}
                      className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                    >
                      Insert sample outline
                    </button>
                  </div>
                  <textarea
                    rows={9}
                    value={rawText}
                    onChange={(e) => {
                      setRawText(e.target.value);
                      setSourceType("paste");
                    }}
                    placeholder="Week 1: Sets and Logic&#10;Week 2: Functions and Graphs&#10;..."
                    className="w-full rounded-xl border border-border/60 bg-background/60 p-3 text-sm font-mono focus:border-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={parsing}
                    onClick={() => handleParseAndCreateDraft()}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 cursor-pointer"
                  >
                    {parsing ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Sparkles size={16} />
                    )}
                    Extract &amp; Preview Topics
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Active Syllabus Header & Actions */}
              <div className="rounded-2xl border border-border/50 bg-card/80 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground uppercase">
                        {activeSyllabus.source_type}
                      </span>
                      <span>·</span>
                      <span className="tabular-nums">
                        Extraction confidence {Math.round(activeSyllabus.extraction_confidence * 100)}%
                      </span>
                      <span>·</span>
                      <span
                        className={`font-bold ${
                          activeSyllabus.approval_status === "approved"
                            ? "text-emerald-400"
                            : "text-amber-400"
                        }`}
                      >
                        {activeSyllabus.approval_status === "approved"
                          ? "Approved Curriculum"
                          : "Draft (Review Required)"}
                      </span>
                    </div>
                    <h2 className="text-xl font-extrabold">
                      {activeSyllabus.course_code ? `${activeSyllabus.course_code} — ` : ""}
                      {activeSyllabus.course_title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveEdits}
                      className="rounded-xl border border-border/60 px-3.5 py-2 text-xs font-bold hover:bg-foreground/5 cursor-pointer"
                    >
                      {saving ? "Saving..." : "Save Edits"}
                    </button>
                    <button
                      type="button"
                      disabled={approving}
                      onClick={handleApproveSyllabus}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                    >
                      {approving ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={14} />
                      )}
                      {activeSyllabus.approval_status === "approved"
                        ? "Update & Keep Approved"
                        : "Approve Curriculum"}
                    </button>
                  </div>
                </div>

                {/* Coverage bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Syllabus coverage</span>
                    <span className="tabular-nums font-bold text-foreground">
                      {completedCount}/{activeTopics.length} topics ({coveragePct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-border/40 overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{ width: `${coveragePct}%` }}
                    />
                  </div>
                </div>

                {activeSyllabus.extraction_warnings &&
                  activeSyllabus.extraction_warnings.length > 0 && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
                      {activeSyllabus.extraction_warnings.map((w, idx) => (
                        <p key={idx} className="flex items-start gap-2">
                          <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-400" />
                          <span>{w}</span>
                        </p>
                      ))}
                    </div>
                  )}

                {/* Launch actions grounded in this syllabus */}
                <div className="flex flex-wrap gap-2 pt-2 border-t border-border/40">
                  <Link
                    href={`/assessments?mode=diagnostic&syllabusId=${activeSyllabus.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border/50 px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    <Target size={14} className="text-primary" /> Start Diagnostic Test
                  </Link>
                  <Link
                    href={`/assessments?mode=practice&syllabusId=${activeSyllabus.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border/50 px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    <GraduationCap size={14} className="text-primary" /> Practice Topics
                  </Link>
                  <Link
                    href={`/assessments?mode=exam&syllabusId=${activeSyllabus.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border/50 px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileText size={14} className="text-primary" /> Timed Exam Simulation
                  </Link>
                  <Link
                    href={`/study?syllabusId=${activeSyllabus.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border/50 px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    <MessageSquare size={14} className="text-primary" /> Study with AI Tutor
                  </Link>
                </div>
              </div>

              {/* Full Course Exam Preparation Studio (unlocked at 100% verified topics) */}
              {activeTopics.length > 0 && completedCount === activeTopics.length && (
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                        <Trophy size={14} /> Full Course Exam Prep Unlocked
                      </p>
                      <h3 className="text-lg font-extrabold text-foreground">
                        All {activeTopics.length} topics verified in {activeSyllabus.course_title}
                      </h3>
                      <p className="text-xs text-muted-foreground max-w-2xl">
                        You passed the topic check for every module in this curriculum. Consolidate
                        mastery with a full timed mock exam, spaced revision deck, or AI tutor exam
                        drill.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <Link
                      href={`/assessments?mode=exam&syllabusId=${activeSyllabus.id}`}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white whitespace-nowrap shrink-0"
                    >
                      <FileText size={14} /> Full Timed Mock Exam
                    </Link>
                    <Link
                      href="/revision"
                      className="inline-flex items-center gap-2 rounded-xl border border-border/60 bg-background/80 hover:bg-background px-4 py-2.5 text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      <RotateCcw size={14} className="text-primary" /> Review Spaced Queue
                    </Link>
                    <Link
                      href={`/study?syllabusId=${activeSyllabus.id}`}
                      className="inline-flex items-center gap-2 rounded-xl border border-border/60 bg-background/80 hover:bg-background px-4 py-2.5 text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      <MessageSquare size={14} className="text-primary" /> AI Exam Revision Drill
                    </Link>
                  </div>
                </div>
              )}

              {/* Editable Topic Tree */}
              <div className="rounded-2xl border border-border/50 bg-card/80 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                    Extracted Topic Tree
                  </h3>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {activeTopics.length} modules
                  </span>
                </div>

                <div className="space-y-3">
                  {activeTopics.map((topic, idx) => (
                    <div
                      key={topic.id}
                      className="rounded-xl border border-border/50 bg-background/50 p-4 space-y-2.5"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={topic.is_completed}
                          aria-label={
                            topic.is_completed
                              ? `Unmark ${topic.title}`
                              : `Verify ${topic.title} with quiz to complete`
                          }
                          onChange={() => {
                            if (topic.is_completed) {
                              updateActiveTopics((list) =>
                                list.map((t) =>
                                  t.id === topic.id ? { ...t, is_completed: false } : t
                                )
                              );
                            } else {
                              notify({
                                title: "Verify understanding first",
                                body: `Pass the 5-question quiz (70%+) to mark "${topic.title}" complete.`,
                                category: "direction",
                                persist: false,
                              });
                              setLearningModal({ topicId: topic.id, initialMode: "quiz" });
                            }
                          }}
                          className="h-4 w-4 accent-primary cursor-pointer"
                        />
                        <span className="text-xs font-bold text-muted-foreground tabular-nums w-6">
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          value={topic.title}
                          onChange={(e) =>
                            updateActiveTopics((list) =>
                              list.map((t) =>
                                t.id === topic.id
                                  ? { ...t, title: e.target.value, needs_review: false }
                                  : t
                              )
                            )
                          }
                          className="flex-1 rounded-lg border border-border/40 bg-transparent px-2.5 py-1.5 text-sm font-semibold focus:border-primary focus:outline-none"
                        />
                        {topic.needs_review && (
                          <span className="text-[11px] font-semibold text-amber-400">
                            Check title
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleMoveTopic(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Move topic up"
                          className="p-1.5 text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveTopic(idx, 1)}
                          disabled={idx === activeTopics.length - 1}
                          aria-label="Move topic down"
                          className="p-1.5 text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveTopics((list) =>
                              list.filter((t) => t.id !== topic.id)
                            )
                          }
                          aria-label="Remove topic"
                          className="p-1.5 text-muted-foreground hover:text-destructive cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      <div className="pl-8 space-y-2.5">
                        <div>
                          <label className="block text-[11px] text-muted-foreground mb-1">
                            Subtopics (comma-separated)
                          </label>
                          <input
                            type="text"
                            value={topic.subtopics.join(", ")}
                            onChange={(e) => {
                              const subs = e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean);
                              updateActiveTopics((list) =>
                                list.map((t) =>
                                  t.id === topic.id ? { ...t, subtopics: subs } : t
                                )
                              );
                            }}
                            placeholder="Add subtopics separated by commas..."
                            className="w-full rounded-lg border border-border/30 bg-background/40 px-2.5 py-1.5 text-xs text-muted-foreground focus:text-foreground focus:border-primary focus:outline-none"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {topic.verification?.passed ? (
                              <span className="font-semibold text-emerald-400">
                                Verified {topic.verification.bestPercentage}%
                              </span>
                            ) : topic.verification ? (
                              <span className="font-semibold text-amber-400">
                                Best {topic.verification.bestPercentage}% · Retry quiz (70%+)
                              </span>
                            ) : (
                              <span>Not verified · Pass 5-Q quiz to complete</span>
                            )}
                          </span>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setLearningModal({ topicId: topic.id, initialMode: "lesson" })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <BookOpen size={13} /> Study Lesson &amp; Analogies
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setLearningModal({ topicId: topic.id, initialMode: "quiz" })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 hover:bg-foreground/5 px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Target size={13} /> {topic.verification?.passed ? "Retake Check" : "Verify Quiz"}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add new topic */}
                <div className="flex items-center gap-2 pt-2 border-t border-border/40">
                  <input
                    type="text"
                    value={newTopicTitle}
                    onChange={(e) => setNewTopicTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddTopic();
                      }
                    }}
                    placeholder="Add missing syllabus topic..."
                    className="flex-1 rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddTopic}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border/60 px-4 py-2 text-xs font-bold hover:bg-foreground/5 cursor-pointer"
                  >
                    <Plus size={14} /> Add Topic
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {activeSyllabus && activeLearningTopic && learningModal && (
        <CurriculumLearningModal
          syllabus={activeSyllabus}
          topic={activeLearningTopic}
          initialMode={learningModal.initialMode}
          onClose={() => setLearningModal(null)}
          onUpdateTopic={handlePatchTopic}
        />
      )}
    </div>
  );
}
