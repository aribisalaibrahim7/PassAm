import { describe, expect, it } from "vitest";
import {
  BUILTIN_INSTITUTIONS,
  getGradingProfileForInstitution,
  getProgrammesForInstitution,
  searchInstitutions,
} from "@/lib/institutions/directory";
import { categoryToTrack, getLevelsForCategory } from "@/utils/constants";

describe("Nigerian institution directory, grading rules & 5-category levels", () => {
  it("finds universities, polytechnics, and colleges of education by name, short name, or state", () => {
    const unilag = searchInstitutions(BUILTIN_INSTITUTIONS, { q: "UNILAG" });
    expect(unilag.some((i) => i.short_name === "UNILAG")).toBe(true);

    const yabatech = searchInstitutions(BUILTIN_INSTITUTIONS, {
      q: "YABATECH",
      category: "polytechnic",
    });
    expect(yabatech).toHaveLength(1);
    expect(yabatech[0].regulator).toBe("NBTE");

    const fce = searchInstitutions(BUILTIN_INSTITUTIONS, {
      category: "college_of_education",
      q: "Zaria",
    });
    expect(fce.length).toBeGreaterThan(0);
    expect(fce[0].regulator).toBe("NCCE");
  });

  it("preserves institution-native grading scales without cross-scale conversion", () => {
    const aun = getGradingProfileForInstitution(
      "10000000-0000-4000-8000-000000000015",
      "university"
    );
    expect(aun.max_scale).toBe(4.0);

    const poly = getGradingProfileForInstitution(null, "polytechnic");
    expect(poly.max_scale).toBe(4.0);
    expect(poly.classifications[0].label).toBe("Distinction");

    const uni = getGradingProfileForInstitution(
      "10000000-0000-4000-8000-000000000001",
      "university"
    );
    expect(uni.max_scale).toBe(5.0);
  });

  it("generates category-specific programmes and academic levels across all 5 categories", () => {
    expect(getLevelsForCategory("university", 5)).toContain("500L");
    expect(getLevelsForCategory("polytechnic")).toEqual(["ND I", "ND II", "HND I", "HND II"]);
    expect(getLevelsForCategory("college_of_education")).toContain("NCE I");
    expect(getLevelsForCategory("secondary")).toEqual([
      "JSS 1",
      "JSS 2",
      "JSS 3",
      "SS 1",
      "SS 2",
      "SS 3",
    ]);
    expect(getLevelsForCategory("external_exam")).toContain("Private candidate");

    expect(categoryToTrack("polytechnic")).toBe("university");
    expect(categoryToTrack("external_exam")).toBe("exam_prep");

    const polyProgs = getProgrammesForInstitution("inst-poly", "polytechnic");
    expect(polyProgs.length).toBeGreaterThan(0);
    expect(polyProgs.every((p) => p.degree_type === "ND/HND" && p.level_prefix === "ND")).toBe(true);
  });
});
