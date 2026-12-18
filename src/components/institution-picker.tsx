"use client";

import { useEffect, useState } from "react";
import { Building2, Check, Loader2, Plus, Search } from "lucide-react";
import {
  EXTERNAL_CANDIDATE_STATUSES,
  NIGERIAN_STATES,
  STANDARD_SUBJECTS_BY_EXAM,
  STUDENT_CATEGORIES,
  getLevelsForCategory,
} from "@/utils/constants";
import { mapStudentCategoryToInstitutionCategory } from "@/lib/institutions/directory";
import { calculateRequiredFutureGpa } from "@/lib/goals/cgpa-calculator";
import type {
  AcademicProgrammeRecord,
  GradingProfileRecord,
  InstitutionRecord,
  StudentCategory,
} from "@/types/database";

export interface AcademicSetupValue {
  studentCategory: StudentCategory;
  institutionId: string | null;
  institutionName: string;
  programmeId: string | null;
  academicLevel: string;
  semester: string;
  targetExam: string;
  examDate: string;
  examSubjects: string[];
  gpaScale: string;
  currentGpa: string;
  targetGpa: string;
  completedCredits: number;
  remainingCredits: number;
}

interface InstitutionPickerProps {
  value: AcademicSetupValue;
  onChange: (next: AcademicSetupValue) => void;
  compact?: boolean;
  allowUnlistedSubmit?: boolean;
}

export function InstitutionPicker({
  value,
  onChange,
  compact = false,
  allowUnlistedSubmit = true,
}: InstitutionPickerProps) {
  const [searchQuery, setSearchQuery] = useState(value.institutionName || "");
  const [stateFilter, setStateFilter] = useState("all");
  const [institutions, setInstitutions] = useState<InstitutionRecord[]>([]);
  const [searching, setSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);

  const [programmes, setProgrammes] = useState<AcademicProgrammeRecord[]>([]);
  const [gradingProfile, setGradingProfile] =
    useState<GradingProfileRecord | null>(null);

  // Unlisted institution inline form
  const [showUnlistedForm, setShowUnlistedForm] = useState(false);
  const [unlistedName, setUnlistedName] = useState("");
  const [unlistedShort, setUnlistedShort] = useState("");
  const [unlistedState, setUnlistedState] = useState("Lagos");
  const [submittingUnlisted, setSubmittingUnlisted] = useState(false);

  const isTertiary =
    value.studentCategory === "university" ||
    value.studentCategory === "polytechnic" ||
    value.studentCategory === "college_of_education";

  useEffect(() => {
    if (value.studentCategory === "external_exam") return;
    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const instCat = mapStudentCategoryToInstitutionCategory(value.studentCategory);
        const params = new URLSearchParams({
          q: searchQuery,
          category: instCat,
          state: stateFilter,
        });
        const res = await fetch(`/api/v1/institutions?${params.toString()}`, {
          cache: "no-store",
        });
        if (res.ok && active) {
          const data = await res.json();
          setInstitutions(Array.isArray(data.institutions) ? data.institutions : []);
        }
      } catch {
        // Offline / fallback handled silently
      } finally {
        if (active) setSearching(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, stateFilter, value.studentCategory]);

  useEffect(() => {
    if (!value.institutionId || !isTertiary) {
      return;
    }
    let active = true;
    (async () => {
      try {
        const instCat = mapStudentCategoryToInstitutionCategory(value.studentCategory);
        const [progRes, gradeRes] = await Promise.all([
          fetch(
            `/api/v1/institutions/${value.institutionId}/programmes?category=${instCat}`
          ),
          fetch(
            `/api/v1/institutions/${value.institutionId}/grading-profile?category=${value.studentCategory}`
          ),
        ]);
        if (active && progRes.ok) {
          const pData = await progRes.json();
          setProgrammes(Array.isArray(pData.programmes) ? pData.programmes : []);
        }
        if (active && gradeRes.ok) {
          const gData = await gradeRes.json();
          if (gData.gradingProfile) {
            setGradingProfile(gData.gradingProfile);
          }
        }
      } catch {
        // Keep current defaults
      }
    })();
    return () => {
      active = false;
    };
  }, [value.institutionId, value.studentCategory, isTertiary]);

  const selectedProgramme = programmes.find((p) => p.id === value.programmeId);
  const levelOptions = getLevelsForCategory(
    value.studentCategory,
    selectedProgramme?.duration_years ?? 4
  );

  const maxScale = gradingProfile?.max_scale ?? (value.gpaScale === "4.0" ? 4.0 : 5.0);
  const trajectory =
    isTertiary && value.remainingCredits > 0
      ? calculateRequiredFutureGpa({
          currentCgpa: Number(value.currentGpa) || 0,
          targetCgpa: Number(value.targetGpa) || 0,
          completedCredits: value.completedCredits,
          remainingCredits: value.remainingCredits,
          maxScale,
        })
      : null;

  const handleSelectInstitution = (inst: InstitutionRecord) => {
    setSearchQuery(inst.name);
    setShowResults(false);
    const defaultScale =
      inst.id === "10000000-0000-4000-8000-000000000015" ||
      inst.category === "polytechnic"
        ? "4.0"
        : "5.0";
    onChange({
      ...value,
      institutionId: inst.id,
      institutionName: inst.name,
      programmeId: null,
      gpaScale: defaultScale,
    });
  };

  const handleSubmitUnlisted = async () => {
    if (!unlistedName.trim()) return;
    setSubmittingUnlisted(true);
    const instCat = mapStudentCategoryToInstitutionCategory(value.studentCategory);
    try {
      const res = await fetch("/api/v1/institutions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: unlistedName.trim(),
          short_name: unlistedShort.trim(),
          category: instCat === "all" ? "university" : instCat,
          ownership: "unknown",
          state: unlistedState,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.institution) {
          handleSelectInstitution(data.institution as InstitutionRecord);
          setShowUnlistedForm(false);
          setUnlistedName("");
          setUnlistedShort("");
          return;
        }
      }
    } catch {
      // Fallback to manual entry string if unauthenticated during registration
    } finally {
      setSubmittingUnlisted(false);
    }

    setSearchQuery(unlistedName.trim());
    onChange({
      ...value,
      institutionId: null,
      institutionName: unlistedName.trim(),
    });
    setShowUnlistedForm(false);
  };

  const toggleExamSubject = (subject: string) => {
    const exists = value.examSubjects.includes(subject);
    const next = exists
      ? value.examSubjects.filter((s) => s !== subject)
      : [...value.examSubjects, subject].slice(0, 10);
    onChange({ ...value, examSubjects: next });
  };

  return (
    <div className="space-y-4">
      {/* 5-Category Selector */}
      <div className="space-y-1.5">
        <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
          Student Category
        </label>
        <div
          className={`grid gap-2 ${
            compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          }`}
        >
          {STUDENT_CATEGORIES.map((cat) => {
            const active = value.studentCategory === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                onClick={() => {
                  const defaultScale = cat.value === "polytechnic" ? "4.0" : "5.0";
                  const nextLevels = getLevelsForCategory(cat.value);
                  onChange({
                    ...value,
                    studentCategory: cat.value,
                    institutionId: null,
                    programmeId: null,
                    academicLevel: nextLevels[0] ?? "",
                    gpaScale: defaultScale,
                  });
                }}
                className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  active
                    ? "border-primary bg-primary/10"
                    : "border-border/60 bg-foreground/[0.03] hover:border-border"
                }`}
              >
                <p className="text-xs font-bold text-foreground">{cat.label}</p>
                {!compact && (
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    {cat.description}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Institution Directory Search (University, Polytechnic, COE, Secondary) */}
      {value.studentCategory !== "external_exam" && (
        <div className="space-y-2 relative">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              {value.studentCategory === "secondary"
                ? "Secondary School"
                : "Institution (NUC / NBTE / NCCE Directory)"}
            </label>
            {allowUnlistedSubmit && (
              <button
                type="button"
                onClick={() => setShowUnlistedForm((s) => !s)}
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus size={12} /> Not listed? Add manually
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="sm:col-span-2 relative">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setShowResults(true)}
                onChange={(e) => {
                  const text = e.target.value;
                  setSearchQuery(text);
                  setShowResults(true);
                  onChange({
                    ...value,
                    institutionId: null,
                    institutionName: text,
                  });
                }}
                placeholder="Search e.g. UNILAG, YABATECH, FCE Zaria, or type school name..."
                className="w-full pl-9 pr-3 py-2.5 bg-foreground/5 border border-border rounded-xl text-sm font-medium focus:outline-none focus:border-primary"
                required
              />
              {searching && (
                <Loader2
                  size={14}
                  className="animate-spin absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
              )}
            </div>

            <select
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setShowResults(true);
              }}
              aria-label="Filter institution by state"
              className="px-3 py-2.5 bg-foreground/5 border border-border rounded-xl text-xs font-semibold text-foreground dark:bg-zinc-900"
            >
              <option value="all">All Nigerian States</option>
              {NIGERIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {showResults && institutions.length > 0 && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-border bg-card shadow-lg divide-y divide-border/40 z-30">
              {institutions.slice(0, 12).map((inst) => (
                <button
                  key={inst.id}
                  type="button"
                  onClick={() => handleSelectInstitution(inst)}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-primary/10 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">
                      {inst.name}{" "}
                      {inst.short_name ? `(${inst.short_name})` : ""}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {inst.regulator} · {inst.ownership} · {inst.state || "Nigeria"}
                    </p>
                  </div>
                  {value.institutionId === inst.id && (
                    <Check size={14} className="text-primary shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}

          {showUnlistedForm && (
            <div className="rounded-xl border border-border/60 bg-background/60 p-3.5 space-y-2.5">
              <p className="text-xs font-bold flex items-center gap-1.5">
                <Building2 size={14} className="text-primary" /> Submit unlisted school or
                institution
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={unlistedName}
                  onChange={(e) => setUnlistedName(e.target.value)}
                  placeholder="Full institution name"
                  className="sm:col-span-2 px-3 py-2 rounded-lg border border-border bg-background text-xs"
                />
                <input
                  type="text"
                  value={unlistedShort}
                  onChange={(e) => setUnlistedShort(e.target.value)}
                  placeholder="Abbreviation (optional)"
                  className="px-3 py-2 rounded-lg border border-border bg-background text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <select
                  value={unlistedState}
                  onChange={(e) => setUnlistedState(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-border bg-background text-xs"
                >
                  {NIGERIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={submittingUnlisted}
                  onClick={handleSubmitUnlisted}
                  className="rounded-lg bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground cursor-pointer"
                >
                  {submittingUnlisted ? "Saving..." : "Use Institution"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Programme & Level Selection */}
      {isTertiary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {programmes.length > 0 && (
            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                Programme / Department
              </label>
              <select
                value={value.programmeId ?? ""}
                onChange={(e) =>
                  onChange({
                    ...value,
                    programmeId: e.target.value || null,
                  })
                }
                className="w-full px-3 py-2.5 bg-foreground/5 border border-border rounded-xl text-xs font-semibold text-foreground dark:bg-zinc-900"
              >
                <option value="">Select or customize later</option>
                {programmes.map((prog) => (
                  <option key={prog.id} value={prog.id}>
                    {prog.name} ({prog.degree_type} · {prog.duration_years} yrs)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
              Academic Level
            </label>
            <select
              value={value.academicLevel}
              onChange={(e) =>
                onChange({ ...value, academicLevel: e.target.value })
              }
              className="w-full px-3 py-2.5 bg-foreground/5 border border-border rounded-xl text-xs font-semibold text-foreground dark:bg-zinc-900"
            >
              <option value="">Choose level</option>
              {levelOptions.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Verified Grading Profile + CGPA Trajectory Inputs */}
      {isTertiary && !compact && (
        <div className="rounded-xl border border-border/50 bg-background/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-foreground">
              {gradingProfile?.name ||
                (value.studentCategory === "polytechnic"
                  ? "NBTE 4.00 Polytechnic Scale"
                  : "NUC Standard 5.00 University Scale")}
            </span>
            <span className="text-muted-foreground tabular-nums">
              Scale {maxScale.toFixed(2)} · No cross-scale auto-conversion
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                Current CGPA
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max={maxScale}
                value={value.currentGpa}
                onChange={(e) => onChange({ ...value, currentGpa: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                Target CGPA
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max={maxScale}
                value={value.targetGpa}
                onChange={(e) => onChange({ ...value, targetGpa: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                Completed Units
              </label>
              <input
                type="number"
                min={0}
                max={400}
                value={value.completedCredits}
                onChange={(e) =>
                  onChange({
                    ...value,
                    completedCredits: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                Remaining Units
              </label>
              <input
                type="number"
                min={0}
                max={400}
                value={value.remainingCredits}
                onChange={(e) =>
                  onChange({
                    ...value,
                    remainingCredits: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs font-bold tabular-nums"
              />
            </div>
          </div>

          {trajectory && Number(value.targetGpa) > 0 && (
            <p className="text-xs text-muted-foreground leading-relaxed border-t border-border/40 pt-2">
              {trajectory.summary}
            </p>
          )}
        </div>
      )}

      {/* Secondary & External Exam Profiling */}
      {(value.studentCategory === "secondary" ||
        value.studentCategory === "external_exam") && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                {value.studentCategory === "external_exam"
                  ? "Candidate Status"
                  : "Class / Year"}
              </label>
              <select
                value={value.academicLevel}
                onChange={(e) =>
                  onChange({ ...value, academicLevel: e.target.value })
                }
                className="w-full px-3 py-2.5 bg-foreground/5 border border-border rounded-xl text-xs font-semibold text-foreground dark:bg-zinc-900"
              >
                <option value="">Choose...</option>
                {(value.studentCategory === "external_exam"
                  ? EXTERNAL_CANDIDATE_STATUSES
                  : getLevelsForCategory("secondary")
                ).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                Target Exam
              </label>
              <select
                value={value.targetExam}
                onChange={(e) =>
                  onChange({ ...value, targetExam: e.target.value })
                }
                className="w-full px-3 py-2.5 bg-foreground/5 border border-border rounded-xl text-xs font-semibold text-foreground dark:bg-zinc-900"
              >
                <option value="">Choose exam goal</option>
                <option value="WAEC">WAEC (WASSCE)</option>
                <option value="NECO">NECO (SSCE)</option>
                <option value="JAMB">JAMB UTME</option>
                <option value="Post-UTME">Post-UTME</option>
              </select>
            </div>
          </div>

          {!compact && (
            <>
              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                  Exam Date (optional)
                </label>
                <input
                  type="date"
                  value={value.examDate}
                  onChange={(e) =>
                    onChange({ ...value, examDate: e.target.value })
                  }
                  className="w-full sm:w-64 px-3 py-2 bg-foreground/5 border border-border rounded-xl text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">
                  Registered Subjects ({value.examSubjects.length} selected)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {STANDARD_SUBJECTS_BY_EXAM.map((subj) => {
                    const selected = value.examSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => toggleExamSubject(subj)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? "border-primary bg-primary/15 text-primary"
                            : "border-border/50 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
