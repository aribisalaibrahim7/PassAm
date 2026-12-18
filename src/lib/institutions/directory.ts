import type {
  AcademicProgrammeRecord,
  GradingProfileRecord,
  InstitutionCategory,
  InstitutionOwnership,
  InstitutionRecord,
  InstitutionRegulator,
  StudentCategory,
} from "@/types/database";

export const GRADING_PROFILES: Record<string, GradingProfileRecord> = {
  uni_5_0_standard: {
    id: "00000000-0000-4000-8000-000000000101",
    institution_id: null,
    programme_id: null,
    name: "NUC Standard 5.00 University Scale",
    max_scale: 5.0,
    grade_bands: [
      { grade: "A", minScore: 70, maxScore: 100, points: 5.0 },
      { grade: "B", minScore: 60, maxScore: 69, points: 4.0 },
      { grade: "C", minScore: 50, maxScore: 59, points: 3.0 },
      { grade: "D", minScore: 45, maxScore: 49, points: 2.0 },
      { grade: "E", minScore: 40, maxScore: 44, points: 1.0 },
      { grade: "F", minScore: 0, maxScore: 39, points: 0.0 },
    ],
    classifications: [
      { label: "First Class Honours", minGpa: 4.5 },
      { label: "Second Class Honours (Upper Division)", minGpa: 3.5 },
      { label: "Second Class Honours (Lower Division)", minGpa: 2.4 },
      { label: "Third Class Honours", minGpa: 1.5 },
      { label: "Pass", minGpa: 1.0 },
    ],
    effective_session: "2025/2026",
    is_verified: true,
  },
  uni_4_0_aun: {
    id: "00000000-0000-4000-8000-000000000102",
    institution_id: "10000000-0000-4000-8000-000000000015",
    programme_id: null,
    name: "American University of Nigeria 4.00 Scale",
    max_scale: 4.0,
    grade_bands: [
      { grade: "A", minScore: 90, maxScore: 100, points: 4.0 },
      { grade: "A-", minScore: 85, maxScore: 89, points: 3.7 },
      { grade: "B+", minScore: 80, maxScore: 84, points: 3.3 },
      { grade: "B", minScore: 75, maxScore: 79, points: 3.0 },
      { grade: "C", minScore: 65, maxScore: 74, points: 2.0 },
      { grade: "D", minScore: 60, maxScore: 64, points: 1.0 },
      { grade: "F", minScore: 0, maxScore: 59, points: 0.0 },
    ],
    classifications: [
      { label: "Summa Cum Laude", minGpa: 3.8 },
      { label: "Magna Cum Laude", minGpa: 3.5 },
      { label: "Cum Laude", minGpa: 3.2 },
      { label: "Good Standing", minGpa: 2.0 },
    ],
    effective_session: "2025/2026",
    is_verified: true,
  },
  poly_4_0_nbte: {
    id: "00000000-0000-4000-8000-000000000103",
    institution_id: null,
    programme_id: null,
    name: "NBTE 4.00 Polytechnic Scale",
    max_scale: 4.0,
    grade_bands: [
      { grade: "A", minScore: 75, maxScore: 100, points: 4.0 },
      { grade: "AB", minScore: 70, maxScore: 74, points: 3.5 },
      { grade: "B", minScore: 65, maxScore: 69, points: 3.25 },
      { grade: "BC", minScore: 60, maxScore: 64, points: 3.0 },
      { grade: "C", minScore: 55, maxScore: 59, points: 2.75 },
      { grade: "CD", minScore: 50, maxScore: 54, points: 2.5 },
      { grade: "D", minScore: 45, maxScore: 49, points: 2.25 },
      { grade: "E", minScore: 40, maxScore: 44, points: 2.0 },
      { grade: "F", minScore: 0, maxScore: 39, points: 0.0 },
    ],
    classifications: [
      { label: "Distinction", minGpa: 3.5 },
      { label: "Upper Credit", minGpa: 3.0 },
      { label: "Lower Credit", minGpa: 2.5 },
      { label: "Pass", minGpa: 2.0 },
    ],
    effective_session: "2025/2026",
    is_verified: true,
  },
  coe_5_0_ncce: {
    id: "00000000-0000-4000-8000-000000000104",
    institution_id: null,
    programme_id: null,
    name: "NCCE 5.00 NCE Scale",
    max_scale: 5.0,
    grade_bands: [
      { grade: "A", minScore: 70, maxScore: 100, points: 5.0 },
      { grade: "B", minScore: 60, maxScore: 69, points: 4.0 },
      { grade: "C", minScore: 50, maxScore: 59, points: 3.0 },
      { grade: "D", minScore: 45, maxScore: 49, points: 2.0 },
      { grade: "E", minScore: 40, maxScore: 44, points: 1.0 },
      { grade: "F", minScore: 0, maxScore: 39, points: 0.0 },
    ],
    classifications: [
      { label: "Distinction", minGpa: 4.5 },
      { label: "Credit", minGpa: 3.5 },
      { label: "Merit", minGpa: 2.4 },
      { label: "Pass", minGpa: 1.5 },
      { label: "Low Pass", minGpa: 1.0 },
    ],
    effective_session: "2025/2026",
    is_verified: true,
  },
};

export const BUILTIN_INSTITUTIONS: InstitutionRecord[] = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    name: "University of Lagos",
    short_name: "UNILAG",
    aliases: ["Unilag", "Akoka"],
    category: "university",
    ownership: "federal",
    state: "Lagos",
    regulator: "NUC",
    website: "https://unilag.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    name: "University of Ibadan",
    short_name: "UI",
    aliases: ["UI", "U.I."],
    category: "university",
    ownership: "federal",
    state: "Oyo",
    regulator: "NUC",
    website: "https://ui.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    name: "Obafemi Awolowo University",
    short_name: "OAU",
    aliases: ["Great Ife", "OAU Ife"],
    category: "university",
    ownership: "federal",
    state: "Osun",
    regulator: "NUC",
    website: "https://oauife.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000004",
    name: "University of Nigeria, Nsukka",
    short_name: "UNN",
    aliases: ["Nsukka", "Lion"],
    category: "university",
    ownership: "federal",
    state: "Enugu",
    regulator: "NUC",
    website: "https://unn.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000005",
    name: "Ahmadu Bello University, Zaria",
    short_name: "ABU",
    aliases: ["ABU Zaria"],
    category: "university",
    ownership: "federal",
    state: "Kaduna",
    regulator: "NUC",
    website: "https://abu.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000006",
    name: "University of Benin",
    short_name: "UNIBEN",
    aliases: ["Uniben"],
    category: "university",
    ownership: "federal",
    state: "Edo",
    regulator: "NUC",
    website: "https://uniben.edu",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000007",
    name: "Federal University of Technology, Akure",
    short_name: "FUTA",
    aliases: ["FUTA"],
    category: "university",
    ownership: "federal",
    state: "Ondo",
    regulator: "NUC",
    website: "https://futa.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000008",
    name: "Federal University of Technology, Owerri",
    short_name: "FUTO",
    aliases: ["FUTO"],
    category: "university",
    ownership: "federal",
    state: "Imo",
    regulator: "NUC",
    website: "https://futo.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000009",
    name: "University of Port Harcourt",
    short_name: "UNIPORT",
    aliases: ["Uniport"],
    category: "university",
    ownership: "federal",
    state: "Rivers",
    regulator: "NUC",
    website: "https://uniport.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000010",
    name: "University of Ilorin",
    short_name: "UNILORIN",
    aliases: ["Unilorin", "Better by Far"],
    category: "university",
    ownership: "federal",
    state: "Kwara",
    regulator: "NUC",
    website: "https://unilorin.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000011",
    name: "Bayero University, Kano",
    short_name: "BUK",
    aliases: ["BUK Kano"],
    category: "university",
    ownership: "federal",
    state: "Kano",
    regulator: "NUC",
    website: "https://buk.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000012",
    name: "Lagos State University",
    short_name: "LASU",
    aliases: ["LASU Ojo"],
    category: "university",
    ownership: "state",
    state: "Lagos",
    regulator: "NUC",
    website: "https://lasu.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000013",
    name: "Rivers State University",
    short_name: "RSU",
    aliases: ["UST", "RSUST"],
    category: "university",
    ownership: "state",
    state: "Rivers",
    regulator: "NUC",
    website: "https://rsu.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000014",
    name: "Covenant University",
    short_name: "CU",
    aliases: ["Covenant Ota"],
    category: "university",
    ownership: "private",
    state: "Ogun",
    regulator: "NUC",
    website: "https://covenantuniversity.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000015",
    name: "American University of Nigeria",
    short_name: "AUN",
    aliases: ["AUN Yola"],
    category: "university",
    ownership: "private",
    state: "Adamawa",
    regulator: "NUC",
    website: "https://aun.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000016",
    name: "Pan-Atlantic University",
    short_name: "PAU",
    aliases: ["PAU Lagos", "LBS"],
    category: "university",
    ownership: "private",
    state: "Lagos",
    regulator: "NUC",
    website: "https://pau.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000017",
    name: "Babcock University",
    short_name: "BABCOCK",
    aliases: ["Ilishan-Remo"],
    category: "university",
    ownership: "private",
    state: "Ogun",
    regulator: "NUC",
    website: "https://babcock.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000018",
    name: "Yaba College of Technology",
    short_name: "YABATECH",
    aliases: ["Yabatech", "Yaba Tech"],
    category: "polytechnic",
    ownership: "federal",
    state: "Lagos",
    regulator: "NBTE",
    website: "https://yabatech.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000019",
    name: "Federal Polytechnic, Ilaro",
    short_name: "FPI",
    aliases: ["Ilaro Poly"],
    category: "polytechnic",
    ownership: "federal",
    state: "Ogun",
    regulator: "NBTE",
    website: "https://federalpolyilaro.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000020",
    name: "Auchi Polytechnic",
    short_name: "AUCHIPOLY",
    aliases: ["Auchi Poly"],
    category: "polytechnic",
    ownership: "federal",
    state: "Edo",
    regulator: "NBTE",
    website: "https://auchipoly.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000021",
    name: "Kaduna Polytechnic",
    short_name: "KADPOLY",
    aliases: ["Kadpoly"],
    category: "polytechnic",
    ownership: "federal",
    state: "Kaduna",
    regulator: "NBTE",
    website: "https://kadunapolytechnic.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000022",
    name: "The Polytechnic, Ibadan",
    short_name: "POLYIBADAN",
    aliases: ["Poly Ibadan"],
    category: "polytechnic",
    ownership: "state",
    state: "Oyo",
    regulator: "NBTE",
    website: "https://polyibadan.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000023",
    name: "Federal College of Education (Technical), Akoka",
    short_name: "FCET Akoka",
    aliases: ["FCE Akoka"],
    category: "college_of_education",
    ownership: "federal",
    state: "Lagos",
    regulator: "NCCE",
    website: "https://fcetakoka.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000024",
    name: "Federal College of Education, Zaria",
    short_name: "FCE Zaria",
    aliases: ["FCE Zaria"],
    category: "college_of_education",
    ownership: "federal",
    state: "Kaduna",
    regulator: "NCCE",
    website: "https://fcezaria.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000025",
    name: "Alvan Ikoku Federal College of Education",
    short_name: "ALVAN",
    aliases: ["Alvan Owerri"],
    category: "college_of_education",
    ownership: "federal",
    state: "Imo",
    regulator: "NCCE",
    website: "https://alvanikoku.edu.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000026",
    name: "King's College, Lagos",
    short_name: "KC Lagos",
    aliases: ["Kings College"],
    category: "secondary",
    ownership: "federal",
    state: "Lagos",
    regulator: "SUBEB",
    website: "",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000027",
    name: "Queen's College, Lagos",
    short_name: "QC Lagos",
    aliases: ["Queens College"],
    category: "secondary",
    ownership: "federal",
    state: "Lagos",
    regulator: "SUBEB",
    website: "",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000028",
    name: "Joint Admissions and Matriculation Board",
    short_name: "JAMB",
    aliases: ["UTME", "IBASS"],
    category: "exam_board",
    ownership: "federal",
    state: "FCT Abuja",
    regulator: "EXAM_BOARD",
    website: "https://www.jamb.gov.ng",
    is_verified: true,
  },
  {
    id: "10000000-0000-4000-8000-000000000029",
    name: "West African Examinations Council",
    short_name: "WAEC",
    aliases: ["WASSCE"],
    category: "exam_board",
    ownership: "public",
    state: "Lagos",
    regulator: "EXAM_BOARD",
    website: "https://www.waecnigeria.org",
    is_verified: true,
  },
];

const DEFAULT_PROGRAMMES: Array<{
  name: string;
  faculty: string;
  department: string;
  degree_type: string;
  duration_years: number;
  level_prefix: string;
  categories: InstitutionCategory[];
}> = [
  {
    name: "Computer Science",
    faculty: "Science / Computing",
    department: "Computer Science",
    degree_type: "B.Sc.",
    duration_years: 4,
    level_prefix: "L",
    categories: ["university"],
  },
  {
    name: "Electrical & Electronics Engineering",
    faculty: "Engineering",
    department: "Electrical Engineering",
    degree_type: "B.Eng.",
    duration_years: 5,
    level_prefix: "L",
    categories: ["university"],
  },
  {
    name: "Medicine & Surgery (MBBS)",
    faculty: "Clinical Sciences",
    department: "Medicine",
    degree_type: "MBBS",
    duration_years: 6,
    level_prefix: "L",
    categories: ["university"],
  },
  {
    name: "Accounting / Finance",
    faculty: "Management Sciences",
    department: "Accounting",
    degree_type: "B.Sc.",
    duration_years: 4,
    level_prefix: "L",
    categories: ["university"],
  },
  {
    name: "Law (LL.B.)",
    faculty: "Law",
    department: "Law",
    degree_type: "LL.B.",
    duration_years: 5,
    level_prefix: "L",
    categories: ["university"],
  },
  {
    name: "Computer Science (ND / HND)",
    faculty: "Technology",
    department: "Computer Science",
    degree_type: "ND/HND",
    duration_years: 2,
    level_prefix: "ND",
    categories: ["polytechnic"],
  },
  {
    name: "Civil Engineering Technology (ND / HND)",
    faculty: "Engineering",
    department: "Civil Engineering",
    degree_type: "ND/HND",
    duration_years: 2,
    level_prefix: "ND",
    categories: ["polytechnic"],
  },
  {
    name: "Mathematics & Computer Education (NCE)",
    faculty: "Sciences",
    department: "Science Education",
    degree_type: "NCE",
    duration_years: 3,
    level_prefix: "NCE",
    categories: ["college_of_education"],
  },
];

// Allowlisted Nigerian official education registers (never user-supplied URLs)
const REGISTER_SOURCES: Array<{
  url: string;
  category: InstitutionCategory;
  ownership: InstitutionOwnership;
  regulator: InstitutionRegulator;
}> = [
  {
    url: "https://www.nuc.edu.ng/nigerian-univerisities/federal-univeristies/",
    category: "university",
    ownership: "federal",
    regulator: "NUC",
  },
  {
    url: "https://www.nuc.edu.ng/nigerian-univerisities/state-univerisities/",
    category: "university",
    ownership: "state",
    regulator: "NUC",
  },
  {
    url: "https://www.nuc.edu.ng/nigerian-univerisities/private-univeristies/",
    category: "university",
    ownership: "private",
    regulator: "NUC",
  },
  {
    url: "https://www.digitalnbte.nbte.gov.ng/register",
    category: "polytechnic",
    ownership: "public",
    regulator: "NBTE",
  },
  {
    url: "https://www.ncce.gov.ng/AccreditedColleges/Index",
    category: "college_of_education",
    ownership: "public",
    regulator: "NCCE",
  },
];

let liveCache: {
  fetchedAt: number;
  items: InstitutionRecord[];
  sourcesSynced: string[];
} | null = null;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function stableSlugId(prefix: string, name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  const hex = hash.toString(16).padStart(12, "0");
  return `${prefix}-0000-4000-8000-${hex}`;
}

function extractInstitutionNamesFromHtml(html: string): string[] {
  const names: string[] = [];
  const rowPattern = /<td[^>]*>\s*([^<]{6,140})\s*<\/td>/gi;
  let match: RegExpExecArray | null;
  while ((match = rowPattern.exec(html)) !== null) {
    const clean = match[1].replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
    if (
      clean.length >= 6 &&
      clean.length <= 130 &&
      /(university|polytechnic|college|monotechnic|institute|nursing|technology)/i.test(clean) &&
      !/^https?:\/\//i.test(clean)
    ) {
      names.push(clean);
    }
  }
  return Array.from(new Set(names)).slice(0, 180);
}

export async function getNigerianInstitutionDirectory(options?: {
  forceRefresh?: boolean;
}): Promise<{
  institutions: InstitutionRecord[];
  liveSourcesSynced: string[];
  syncedAt: string;
}> {
  const now = Date.now();
  if (!options?.forceRefresh && liveCache && now - liveCache.fetchedAt < CACHE_TTL_MS) {
    return {
      institutions: liveCache.items,
      liveSourcesSynced: liveCache.sourcesSynced,
      syncedAt: new Date(liveCache.fetchedAt).toISOString(),
    };
  }

  const merged = new Map<string, InstitutionRecord>();
  for (const inst of BUILTIN_INSTITUTIONS) {
    merged.set(inst.name.toLowerCase(), inst);
  }

  const sourcesSynced: string[] = [];
  await Promise.all(
    REGISTER_SOURCES.map(async (source) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const res = await fetch(source.url, {
          signal: controller.signal,
          headers: { "User-Agent": "PassAm-DirectorySync/1.0" },
        });
        clearTimeout(timer);
        if (!res.ok) return;
        const html = await res.text();
        const parsedNames = extractInstitutionNamesFromHtml(html);
        if (parsedNames.length > 0) {
          sourcesSynced.push(source.regulator);
          for (const rawName of parsedNames) {
            const key = rawName.toLowerCase();
            if (!merged.has(key)) {
              merged.set(key, {
                id: stableSlugId("20000000", rawName),
                name: rawName,
                short_name: rawName
                  .split(/\s+/)
                  .filter((w) => w.length > 2 && !/^(of|and|the|for)$/i.test(w))
                  .map((w) => w[0]?.toUpperCase() ?? "")
                  .join("")
                  .slice(0, 8),
                aliases: [],
                category: source.category,
                ownership: source.ownership,
                state: "",
                regulator: source.regulator,
                website: "",
                is_verified: true,
                source_url: source.url,
                last_synced_at: new Date().toISOString(),
              });
            }
          }
        }
      } catch {
        // Resilient fallback: external portal unavailable or timed out
      }
    })
  );

  const items = Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));
  liveCache = {
    fetchedAt: now,
    items,
    sourcesSynced: Array.from(new Set(sourcesSynced)),
  };

  return {
    institutions: items,
    liveSourcesSynced: liveCache.sourcesSynced,
    syncedAt: new Date(now).toISOString(),
  };
}

export function searchInstitutions(
  institutions: InstitutionRecord[],
  filters: {
    q?: string;
    category?: string;
    ownership?: string;
    state?: string;
  }
): InstitutionRecord[] {
  const query = (filters.q ?? "").trim().toLowerCase();
  return institutions.filter((inst) => {
    if (filters.category && filters.category !== "all" && inst.category !== filters.category) {
      return false;
    }
    if (filters.ownership && filters.ownership !== "all" && inst.ownership !== filters.ownership) {
      return false;
    }
    if (
      filters.state &&
      filters.state !== "all" &&
      inst.state.toLowerCase() !== filters.state.toLowerCase()
    ) {
      return false;
    }
    if (!query) return true;
    return (
      inst.name.toLowerCase().includes(query) ||
      inst.short_name.toLowerCase().includes(query) ||
      inst.aliases.some((alias) => alias.toLowerCase().includes(query))
    );
  });
}

export function mapStudentCategoryToInstitutionCategory(
  category: StudentCategory
): InstitutionCategory | "all" {
  switch (category) {
    case "university":
      return "university";
    case "polytechnic":
      return "polytechnic";
    case "college_of_education":
      return "college_of_education";
    case "secondary":
      return "secondary";
    case "external_exam":
      return "exam_board";
  }
}

export function getGradingProfileForInstitution(
  institutionId: string | null | undefined,
  category?: StudentCategory
): GradingProfileRecord {
  if (institutionId === "10000000-0000-4000-8000-000000000015") {
    return GRADING_PROFILES.uni_4_0_aun;
  }
  const inst = BUILTIN_INSTITUTIONS.find((item) => item.id === institutionId);
  if (inst?.category === "polytechnic" || category === "polytechnic") {
    return { ...GRADING_PROFILES.poly_4_0_nbte, institution_id: institutionId ?? null };
  }
  if (inst?.category === "college_of_education" || category === "college_of_education") {
    return { ...GRADING_PROFILES.coe_5_0_ncce, institution_id: institutionId ?? null };
  }
  return { ...GRADING_PROFILES.uni_5_0_standard, institution_id: institutionId ?? null };
}

export function getProgrammesForInstitution(
  institutionId: string,
  institutionCategory: InstitutionCategory
): AcademicProgrammeRecord[] {
  return DEFAULT_PROGRAMMES.filter((p) => p.categories.includes(institutionCategory)).map(
    (p, idx) => ({
      id: stableSlugId("30000000", `${institutionId}-${p.name}-${idx}`),
      institution_id: institutionId,
      name: p.name,
      faculty: p.faculty,
      department: p.department,
      degree_type: p.degree_type,
      duration_years: p.duration_years,
      level_prefix: p.level_prefix,
      is_verified: true,
    })
  );
}
