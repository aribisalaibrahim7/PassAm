"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  HardDrive,
  Loader2,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import type { OfflineResourceItem } from "@/lib/offline/db";
import {
  deleteDownloadedResource,
  downloadResourceOffline,
  listDownloadedResources,
} from "@/lib/offline/packs";
import {
  getOnlineStatusServerSnapshot,
  getOnlineStatusSnapshot,
  subscribeToOnlineStatus,
} from "@/utils/browser-state";
import type { ResourceRow, SubjectRow } from "@/types/database";

export default function OfflineLibraryPage() {
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [remoteResources, setRemoteResources] = useState<ResourceRow[]>([]);
  const [savedNotes, setSavedNotes] = useState<OfflineResourceItem[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [readingNote, setReadingNote] = useState<OfflineResourceItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const isOnline = useSyncExternalStore(
    subscribeToOnlineStatus,
    getOnlineStatusSnapshot,
    getOnlineStatusServerSnapshot
  );

  const refreshSaved = useCallback(async () => {
    const items = await listDownloadedResources();
    setSavedNotes(items);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await refreshSaved();

        if (navigator.onLine) {
          const [subRes, resRes] = await Promise.all([
            fetch("/api/v1/subjects", { cache: "no-store" }),
            fetch("/api/v1/resources?limit=30", { cache: "no-store" }),
          ]);
          if (subRes.ok) {
            const subData = await subRes.json();
            if (active && Array.isArray(subData.subjects)) setSubjects(subData.subjects);
          }
          if (resRes.ok) {
            const resData = await resRes.json();
            if (active && Array.isArray(resData.items)) setRemoteResources(resData.items);
          }
        }
      } catch {
        // Offline mode: local saved notes remain available
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshSaved]);

  const handleDownload = async (id: string) => {
    setDownloadingId(id);
    setNotice(null);
    try {
      await downloadResourceOffline(id);
      await refreshSaved();
      setNotice("Study material downloaded to IndexedDB for offline reading.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to download study material.");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteDownloadedResource(id);
    await refreshSaved();
    if (readingNote?.id === id) setReadingNote(null);
  };

  const savedIds = new Set(savedNotes.map((n) => n.id));
  const filteredSaved = savedNotes.filter(
    (n) => selectedSubject === "all" || n.subjectId === selectedSubject
  );
  const filteredRemote = remoteResources.filter(
    (r) => selectedSubject === "all" || r.subject_id === selectedSubject
  );

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto space-y-6 md:space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Study Notes & Offline Packs</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Download syllabus notes once and read anytime—even with zero data connection.
          </p>
        </div>

        {!isOnline && (
          <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1.5">
            <WifiOff size={13} /> Offline Mode · Showing Device Downloads
          </span>
        )}
      </div>

      {notice && (
        <div className="p-4 rounded-2xl glass border border-primary/30 text-xs font-semibold flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {subjects.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
          <button
            type="button"
            onClick={() => setSelectedSubject("all")}
            className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer ${
              selectedSubject === "all"
                ? "bg-primary text-primary-foreground"
                : "glass border border-border text-muted-foreground"
            }`}
          >
            All Subjects
          </button>
          {subjects.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setSelectedSubject(sub.id)}
              className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer ${
                selectedSubject === sub.id
                  ? "bg-primary text-primary-foreground"
                  : "glass border border-border text-muted-foreground"
              }`}
            >
              {sub.title}
            </button>
          ))}
        </div>
      )}

      {/* Downloaded Offline Notes */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <HardDrive size={18} className="text-emerald-400" />
          <h2 className="text-lg font-extrabold">Downloaded on Device ({filteredSaved.length})</h2>
        </div>

        {loading ? (
          <div className="glass p-8 rounded-3xl text-center text-xs text-muted-foreground">
            <Loader2 size={16} className="inline animate-spin mr-2" /> Loading offline notes…
          </div>
        ) : filteredSaved.length === 0 ? (
          <div className="glass p-8 rounded-3xl border border-border/60 text-center space-y-2">
            <BookOpen size={32} className="mx-auto text-muted-foreground/40" />
            <p className="text-sm font-bold">No offline study notes downloaded yet</p>
            <p className="text-xs text-muted-foreground">
              Download notes below when online, or use Neural Web Search under Library &gt; Search.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredSaved.map((item) => (
              <div
                key={item.id}
                className="glass p-5 rounded-3xl border border-emerald-500/20 bg-emerald-500/5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-black uppercase text-emerald-400">
                    <span>{item.type}</span>
                    <span>{(item.sizeBytes / 1024).toFixed(1)} KB</span>
                  </div>
                  <h3 className="font-extrabold text-base">{item.title}</h3>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-border/20">
                  {item.contentMd ? (
                    <button
                      type="button"
                      onClick={() => setReadingNote(item)}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FileText size={13} /> Read Offline
                    </button>
                  ) : item.externalUrl ? (
                    <a
                      href={item.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      Open Link <ExternalLink size={13} />
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    className="p-2.5 rounded-xl bg-foreground/5 hover:bg-rose-500/15 text-muted-foreground hover:text-rose-400 border border-border cursor-pointer"
                    title="Delete offline copy"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Curriculum Resources (Online) */}
      {isOnline && (
        <section className="space-y-4">
          <h2 className="text-lg font-extrabold">Curriculum Library ({filteredRemote.length})</h2>
          {filteredRemote.length === 0 ? (
            <div className="glass p-6 rounded-3xl border border-border/50 text-xs text-muted-foreground">
              No curated curriculum notes published yet. Seeded subjects and notes arrive in Phase 4.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredRemote.map((r) => {
                const isSaved = savedIds.has(r.id);
                return (
                  <div
                    key={r.id}
                    className="glass p-5 rounded-3xl border border-border/60 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-black uppercase text-primary">
                        <span>{r.type}</span>
                        <span>{(r.size_bytes / 1024).toFixed(1)} KB</span>
                      </div>
                      <h3 className="font-extrabold text-base">{r.title}</h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDownload(r.id)}
                      disabled={downloadingId === r.id}
                      className="w-full py-2.5 px-4 rounded-xl bg-foreground/5 hover:bg-foreground/10 border border-border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {downloadingId === r.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Download size={13} />
                      )}
                      {isSaved ? "Refresh Offline Copy" : "Download Offline"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Markdown Note Reader Modal */}
      {readingNote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-md">
          <div className="w-full max-w-2xl max-h-[85vh] bg-card border border-border rounded-3xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-border/40 flex items-center justify-between">
              <h3 className="font-extrabold text-base truncate">{readingNote.title}</h3>
              <button
                type="button"
                onClick={() => setReadingNote(null)}
                className="p-1.5 rounded-lg hover:bg-foreground/5 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-6 overflow-y-auto text-sm leading-relaxed whitespace-pre-wrap text-foreground/90">
              {readingNote.contentMd}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
