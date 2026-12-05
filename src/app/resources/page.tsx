"use client";

import { useState } from "react";
import { Library, Search, ExternalLink, Download, FileText, Video, Loader2, Check, AlertCircle, BookmarkCheck, Trash2 } from "lucide-react";
import {
  readSavedResources,
  saveOfflineResource,
  removeOfflineResource,
  type SavedResource,
} from "@/utils/demo-storage";

type SearchResult = {
  id: string;
  url: string;
  title: string;
  text: string;
  author?: string;
};

function safeGetDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "web-resource";
  }
}

export default function Resources() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [savedResources, setSavedResources] = useState<SavedResource[]>([]);
  const [viewMode, setViewMode] = useState<"search" | "saved">("search");
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const handleSearch = async (e?: React.FormEvent, categoryOverride?: string) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;

    const activeCategory = categoryOverride ?? category;
    setViewMode("search");
    setIsSearching(true);
    setHasSearched(true);
    setSearchError(null);

    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, category: activeCategory }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to perform search");
      }
      setResults(Array.isArray(data.results) ? data.results : []);
    } catch (error) {
      console.error("Search failed:", error);
      setSearchError(error instanceof Error ? error.message : "Failed to fetch resources.");
      setResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleToggleOfflineSave = (result: SearchResult) => {
    const alreadySaved = savedResources.some((item) => item.url === result.url);
    if (alreadySaved) {
      setSavedResources(removeOfflineResource(result.url));
    } else {
      setSavedResources(
        saveOfflineResource({
          id: result.id || result.url,
          url: result.url,
          title: result.title || "Untitled Document",
          text: result.text || "",
          author: result.author,
        })
      );
    }
  };

  const categories = ["All", "Past Questions", "Textbooks", "Video Tutorials", "Articles"];
  const displayedList = viewMode === "saved" ? savedResources : results;

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6 md:space-y-8 animate-in fade-in duration-500 min-h-[calc(100vh-4rem)] flex flex-col">
      
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold">Resource Library</h1>
          <p className="text-muted-foreground">Curated academic papers, textbook citations, and video links.</p>
        </div>

        <div className="flex bg-foreground/5 p-1 rounded-xl border border-border/40">
          <button
            type="button"
            onClick={() => setViewMode("search")}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              viewMode === "search"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Search size={13} /> Web Search
          </button>
          <button
            type="button"
            onClick={() => {
              setSavedResources(readSavedResources());
              setViewMode("saved");
            }}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              viewMode === "saved"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BookmarkCheck size={13} /> Saved Offline ({savedResources.length})
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <form onSubmit={(e) => handleSearch(e)} className="relative">
        <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
          <Search size={20} className="text-muted-foreground" />
        </div>
        <input 
          type="text" 
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for past questions, textbooks, or topics..." 
          className="w-full pl-12 pr-24 py-4 glass rounded-2xl border border-border focus:outline-none focus:border-primary/50 transition-colors"
          disabled={isSearching}
        />
        <div className="absolute inset-y-0 right-2 flex items-center">
          {isSearching ? (
             <div className="px-3 py-1 bg-primary/10 rounded flex items-center gap-2 text-xs font-medium text-primary">
               <Loader2 size={14} className="animate-spin" /> Searching
             </div>
          ) : (
            <span className="text-[10px] font-medium text-muted-foreground bg-foreground/5 px-2 py-1 rounded border border-border">Exa AI</span>
          )}
        </div>
      </form>

      {/* Categories */}
      <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
        {categories.map((cat) => (
          <button 
            key={cat} 
            type="button"
            onClick={() => {
              setCategory(cat);
              if (query.trim()) handleSearch(undefined, cat);
            }}
            className={`whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-colors cursor-pointer ${
              category === cat
                ? "bg-primary text-primary-foreground" 
                : "glass border border-border hover:bg-foreground/5"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {searchError && viewMode === "search" && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-2xl text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={16} className="shrink-0" />
          <span>{searchError}</span>
        </div>
      )}

      {/* Results Area */}
      <div className="flex-1">
        {viewMode === "saved" && savedResources.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-muted-foreground opacity-60 text-center">
            <BookmarkCheck size={48} className="mb-4 text-foreground/20" />
            <p>No resources saved offline yet. Click &ldquo;Keep Offline&rdquo; on any search result.</p>
          </div>
        ) : viewMode === "search" && !hasSearched ? (
          <div className="h-64 flex flex-col items-center justify-center text-muted-foreground opacity-50 text-center">
            <Library size={48} className="mb-4 text-foreground/20" />
            <p>Enter a topic above to search the neural web.</p>
          </div>
        ) : viewMode === "search" && displayedList.length === 0 && !isSearching ? (
          <div className="h-64 flex flex-col items-center justify-center text-muted-foreground opacity-50 text-center">
            <Search size={48} className="mb-4 text-foreground/20" />
            <p>No highly relevant results found. Try another query.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayedList.map((result, idx) => {
              const url = result.url || "";
              const isVideo = url.includes("youtube.com") || url.includes("vimeo");
              const isPdf = url.endsWith(".pdf") || url.includes("pdf");
              const isSaved = savedResources.some((item) => item.url === url);

              return (
                <LibraryCard
                  key={result.id || url || idx}
                  result={result}
                  isVideo={isVideo}
                  isPdf={isPdf}
                  isSaved={isSaved}
                  onToggleSave={() => handleToggleOfflineSave(result)}
                />
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
}

// Stateful Sub-component for individual card actions and glowing styles
function LibraryCard({
  result,
  isVideo,
  isPdf,
  isSaved,
  onToggleSave,
}: {
  result: SearchResult;
  isVideo: boolean;
  isPdf: boolean;
  isSaved: boolean;
  onToggleSave: () => void;
}) {
  const domain = safeGetDomain(result.url);

  let typeStyle = "border-cyan-500/20 bg-cyan-500/5 group-hover:border-cyan-500/50 text-cyan-400";
  if (isVideo) {
    typeStyle = "border-rose-500/20 bg-rose-500/5 group-hover:border-rose-500/50 text-rose-400";
  } else if (isPdf) {
    typeStyle = "border-indigo-500/20 bg-indigo-500/5 group-hover:border-indigo-500/50 text-indigo-400";
  }

  return (
    <div className={`glass p-5 rounded-3xl border flex flex-col group transition-all duration-300 hover:scale-[1.02] hover:shadow-lg relative overflow-hidden ${typeStyle}`}>
      <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-30 pointer-events-none" />
      
      <div className="flex items-start justify-between mb-4 relative z-10">
        <div className={`p-2.5 rounded-xl ${isVideo ? "bg-rose-500/10" : isPdf ? "bg-indigo-500/10" : "bg-cyan-500/10"}`}>
          {isVideo ? <Video size={18} /> : isPdf ? <FileText size={18} /> : <Library size={18} />}
        </div>
        <span className="text-[9px] uppercase font-black tracking-widest bg-foreground/10 px-2 py-0.5 rounded-md border border-border/50 max-w-[120px] truncate">
          {domain}
        </span>
      </div>
      
      <h3 className="font-extrabold text-base mb-1.5 leading-snug line-clamp-2 group-hover:text-primary transition-colors relative z-10">{result.title || "Untitled Document"}</h3>
      <p className="text-xs text-muted-foreground mb-4 line-clamp-3 leading-relaxed relative z-10">
        {result.text}
      </p>
      
      <div className="mt-auto pt-4 border-t border-border/20 flex items-center justify-between relative z-10">
        <button 
          type="button"
          onClick={onToggleSave}
          className={`flex items-center gap-1 text-xs font-bold transition-all cursor-pointer ${
            isSaved ? "text-green-400 hover:text-rose-400" : "text-muted-foreground hover:text-foreground"
          }`}
          title={isSaved ? "Remove from offline saves" : "Save snippet & link offline"}
        >
          {isSaved ? (
            <><Check size={14} /> Saved Offline <Trash2 size={11} className="ml-0.5 opacity-60" /></>
          ) : (
            <><Download size={14} /> Keep Offline</>
          )}
        </button>
        <a 
          href={result.url} 
          target="_blank" 
          rel="noopener noreferrer"
          className={`flex items-center gap-1 text-xs font-bold transition-colors ${
            isVideo ? "text-rose-400 hover:text-rose-300" : "text-foreground hover:text-primary"
          }`}
        >
          {isVideo ? "Stream Lecture" : "View Paper"} <ExternalLink size={14} />
        </a>
      </div>
    </div>
  );
}
