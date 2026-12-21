import type { LearningPace, StudentCategory } from "@/types/database";
import type { SurveyProfile } from "@/utils/demo-storage";

export interface SurveyTurn {
  role: "user" | "assistant";
  content: string;
}

export interface SurveyStepMeta {
  reply: string;
  quickReplies: string[];
  progressPct: number;
  isComplete: boolean;
  blueprint?: SurveyProfile;
}

export function isSecondaryOrExam(category?: StudentCategory | string): boolean {
  return category === "secondary" || category === "external_exam";
}

export function buildOpeningMessage(category?: StudentCategory | string, name?: string): SurveyStepMeta {
  const firstName = name?.split(" ")[0] || "there";
  const isSchool = isSecondaryOrExam(category);

  return {
    reply: isSchool
      ? `Hey ${firstName}! Welcome to PassAm. Before I unlock your study space, let's have a quick chat so I can design lessons, analogies, and exam drills that actually fit you.\n\nIn your own words, what exam or school subjects are you preparing for right now, and what outcome are you aiming for?`
      : `Hey ${firstName}! Welcome to PassAm. Before I unlock your study space, let's have a quick chat so I can shape your curricula, notes, and study plans around how you actually learn.\n\nIn your own words, what courses or academic goal matters most to you this semester?`,
    quickReplies: isSchool
      ? [
          "WAEC & JAMB — I want to smash Maths, Physics & English",
          "SS2/SS3 school exams and building strong fundamentals",
          "NECO / GCE external candidate studying on my own",
        ]
      : [
          "Keeping my courses clear early so exams don't overwhelm me",
          "Raising my grades in tough calculation courses",
          "Balancing lectures, assignments, and focused revision",
        ],
    progressPct: 14,
    isComplete: false,
  };
}

/**
 * Deterministic learner blueprint extraction from a conversational survey transcript.
 * Used directly when offline/without AI keys and as a guardrail fallback.
 */
export function deriveBlueprintFromTranscript(
  turns: SurveyTurn[],
  category?: StudentCategory | string
): SurveyProfile {
  const userText = turns
    .filter((t) => t.role === "user")
    .map((t) => t.content.trim())
    .join(" \n ");
  const lower = userText.toLowerCase();

  // Learning pace
  let learningPace: LearningPace = "steady";
  if (/(slow|gentle|step by step|step-by-step|take my time|easy|calm|bite|small chunk|beginner|easily overwhelmed)/.test(lower)) {
    learningPace = "gentle";
  } else if (/(fast|intensive|quick|rush|accelerated|cram|deep dive|challenge|marathon)/.test(lower)) {
    learningPace = "intensive";
  }

  // Primary explanation style
  let explanationStyle = "Relatable real-life analogies with short practice checks";
  let archetype = "Analogy-First Learner";
  if (/(visual|diagram|picture|map|chart|sketch|draw)/.test(lower)) {
    explanationStyle = "Visual breakdowns, mental maps, and structured comparisons";
    archetype = "Visual Architect";
  } else if (/(example|worked|solve|past question|practice|drill|quiz|test me)/.test(lower)) {
    explanationStyle = "Worked step-by-step examples followed immediately by active recall drills";
    archetype = "Active Recall Builder";
  } else if (/(story|analog|real life|simple|plain|everyday|nigeria)/.test(lower)) {
    explanationStyle = "Simple everyday Nigerian analogies before introducing formal definitions";
    archetype = "Analogy-First Learner";
  } else if (/(theory|deep|why|derivation|understand completely|first principles)/.test(lower)) {
    explanationStyle = "First-principles reasoning paired with concise summaries";
    archetype = "Deep Concept Explorer";
  }

  // Session length
  let sessionMinutes = learningPace === "gentle" ? 25 : learningPace === "intensive" ? 60 : 40;
  const minMatch = lower.match(/(\d{2,3})\s*(?:min|mins|minute)/);
  if (minMatch) {
    const parsed = Number(minMatch[1]);
    if (parsed >= 15 && parsed <= 120) sessionMinutes = parsed;
  } else if (/2\s*hour|two\s*hour/.test(lower)) {
    sessionMinutes = 90;
  } else if (/1\s*hour|one\s*hour/.test(lower)) {
    sessionMinutes = 60;
  }

  // Optimal window & default alarm time
  let optimalWindow = "Evening (6:00 PM – 9:00 PM)";
  let defaultAlarmTime = "19:00";
  if (/(early morning|5\s*am|dawn|before school)/.test(lower)) {
    optimalWindow = "Early Morning (5:00 AM – 7:00 AM)";
    defaultAlarmTime = "05:30";
  } else if (/(morning|8\s*am|9\s*am|10\s*am)/.test(lower)) {
    optimalWindow = "Morning (8:00 AM – 11:00 AM)";
    defaultAlarmTime = "08:30";
  } else if (/(afternoon|1\s*pm|2\s*pm|3\s*pm|4\s*pm)/.test(lower)) {
    optimalWindow = "Afternoon (2:00 PM – 5:00 PM)";
    defaultAlarmTime = "14:30";
  } else if (/(night|midnight|late|10\s*pm|11\s*pm|tdb)/.test(lower)) {
    optimalWindow = "Late Night (9:00 PM – 11:30 PM)";
    defaultAlarmTime = "21:00";
  }

  const timeExplicit = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (timeExplicit) {
    let hr = Number(timeExplicit[1]);
    const mn = Number(timeExplicit[2] ?? "0");
    const mer = timeExplicit[3];
    if (mer === "pm" && hr < 12) hr += 12;
    if (mer === "am" && hr === 12) hr = 0;
    if (hr >= 0 && hr <= 23 && mn >= 0 && mn <= 59) {
      defaultAlarmTime = `${String(hr).padStart(2, "0")}:${String(mn).padStart(2, "0")}`;
    }
  }

  // Note format preference
  let noteFormat = "Bullet summaries + analogies + key formulas";
  if (/(flashcard|card|qa|q&a)/.test(lower)) {
    noteFormat = "Short Q&A active recall flashcards";
  } else if (/(detailed|full note|textbook|comprehensive)/.test(lower)) {
    noteFormat = "Detailed structured lesson notes with worked examples";
  } else if (/(bullet|short|concise|summary|quick)/.test(lower)) {
    noteFormat = "Concise bullet-point notes with exam triggers";
  }

  // Extract strengths / struggles gently
  const struggleAreas: string[] = [];
  for (const subject of [
    "mathematics",
    "maths",
    "physics",
    "chemistry",
    "biology",
    "english",
    "economics",
    "accounting",
    "calculus",
    "statistics",
    "programming",
    "data structures",
    "organic chemistry",
    "electromagnetism",
    "government",
    "literature",
  ]) {
    if (lower.includes(subject)) struggleAreas.push(subject);
  }

  const isSchool = isSecondaryOrExam(category);
  const weakness = /(distract|phone|procrastinat)/.test(lower)
    ? "Staying consistent and avoiding phone distractions during study blocks"
    : /(forget|memoriz|retain)/.test(lower)
      ? "Long-term retention between reading and exam day"
      : /(formula|calculat|math|deriv)/.test(lower)
        ? "Applying formulas accurately under timed exam pressure"
        : "Turning passive reading into verified exam readiness";

  const strength = /(visual|diagram)/.test(lower)
    ? "Connecting ideas visually and spotting patterns quickly"
    : /(practice|quiz|past question)/.test(lower)
      ? "Learning rapidly through hands-on practice and feedback"
      : "Self-awareness and willingness to explain how you learn best";

  const paceDesc =
    learningPace === "gentle"
      ? "bite-sized, low-pressure lessons"
      : learningPace === "intensive"
        ? "focused, fast-paced mastery blocks"
        : "steady, balanced lessons";

  const goalsSnippet = turns.find((t) => t.role === "user")?.content.slice(0, 140) ||
    (isSchool ? "Strong exam readiness across core subjects" : "Clear mastery across semester courses");

  return {
    archetype,
    strength,
    weakness,
    strategy: `Use ${paceDesc} of ${sessionMinutes} minutes during ${optimalWindow}. Start every topic with ${explanationStyle.toLowerCase()}, then verify understanding with a 5-question check before moving on.`,
    learningPace,
    explanationStyle,
    sessionMinutes,
    optimalWindow,
    defaultAlarmTime,
    struggleAreas: struggleAreas.slice(0, 5),
    strengths: [strength],
    noteFormat,
    goalsSummary: goalsSnippet,
    conversationSummary: userText.slice(0, 500),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Provides the next guided conversational survey prompt when AI is unavailable or offline.
 */
export function buildFallbackSurveyStep(
  turns: SurveyTurn[],
  category?: StudentCategory | string
): SurveyStepMeta {
  const userTurns = turns.filter((t) => t.role === "user").length;
  const isSchool = isSecondaryOrExam(category);

  switch (userTurns) {
    case 1:
      return {
        reply:
          "Got it—that gives me a clear target to work toward! When a brand-new topic feels tough or confusing, what kind of explanation helps it finally click for you?",
        quickReplies: [
          "Simple everyday Nigerian analogies first",
          "Step-by-step worked examples and practice drills",
          "Visual diagrams, comparisons, and summaries",
        ],
        progressPct: 30,
        isComplete: false,
      };
    case 2:
      return {
        reply:
          "Love that. How do you prefer to pace your learning? Some students like short, gentle bite-sized lessons while others enjoy deep, fast-moving blocks.",
        quickReplies: [
          "Gentle & bite-sized (20–30 min sessions)",
          "Steady & balanced (40–45 min sessions)",
          "Intensive & fast-paced (60–90 min blocks)",
        ],
        progressPct: 48,
        isComplete: false,
      };
    case 3:
      return {
        reply:
          "What usually trips you up the most when studying—forgetting things after reading, getting distracted, rushing calculations, or struggling with specific topics? Tell me freely!",
        quickReplies: isSchool
          ? [
              "I forget formulas and points a few days later",
              "Calculations in Maths/Physics slow me down",
              "Phone distractions and inconsistent study habits",
            ]
          : [
              "Staying consistent across multiple heavy courses",
              "Understanding derivations and applying them in tests",
              "I read a lot but freeze on exam-style questions",
            ],
        progressPct: 68,
        isComplete: false,
      };
    case 4:
      return {
        reply:
          "Almost done! What time of day does your brain feel sharpest—and what daily study alarm time should I set so PassAm keeps you on track?",
        quickReplies: [
          "Early morning around 5:30 AM",
          "Afternoon around 3:00 PM",
          "Evening around 7:00 PM",
          "Late night around 9:30 PM",
        ],
        progressPct: 86,
        isComplete: false,
      };
    default: {
      const blueprint = deriveBlueprintFromTranscript(turns, category);
      return {
        reply:
          "Thank you for sharing so openly! I've built your personal Learner Blueprint—this will shape your generated curricula, subtopic analogies, topic checks, study planner, and daily alarm.",
        quickReplies: [],
        progressPct: 100,
        isComplete: true,
        blueprint,
      };
    }
  }
}
