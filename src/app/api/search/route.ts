import Exa from "exa-js";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/utils/api-auth";

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if (!auth.authorized && auth.response) return auth.response;

  try {
    const { query, category } = await req.json();

    if (!query || typeof query !== "string" || !query.trim()) {
      return NextResponse.json({ error: "Query is required" }, { status: 400 });
    }

    const cleanQuery = query.trim().slice(0, 200);

    // Determine the base search string based on category
    let searchQuery = cleanQuery;
    let categoryFilters = {};

    switch (category) {
      case "Past Questions":
        searchQuery = `${cleanQuery} past questions exam practice`;
        break;
      case "Textbooks":
        searchQuery = `${cleanQuery} textbook pdf download`;
        break;
      case "Video Tutorials":
        searchQuery = `${cleanQuery} tutorial explanation`;
        categoryFilters = { includeDomains: ["youtube.com", "coursera.org", "khanacademy.org"] };
        break;
      case "Articles":
      default:
        categoryFilters = { excludeDomains: ["youtube.com", "tiktok.com", "instagram.com", "facebook.com"] };
        break;
    }

    // Perform neural search using Exa
    const exaKey = process.env.EXA_API_KEY;
    if (!exaKey) {
      return NextResponse.json({ error: "EXA_API_KEY environment variable is not defined" }, { status: 503 });
    }

    const exa = new Exa(exaKey);
    const response = await exa.searchAndContents(searchQuery, {
      type: "neural",
      useAutoprompt: true,
      numResults: 6,
      text: { maxCharacters: 300 }, // We only need a short snippet for the description
      ...categoryFilters
    });

    return NextResponse.json({ results: response.results });
  } catch (error) {
    console.error("Exa Search Error:", error);
    return NextResponse.json({ error: "Failed to perform search" }, { status: 500 });
  }
}
