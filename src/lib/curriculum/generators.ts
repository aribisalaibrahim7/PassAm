import type {
  LearningPace,
  SyllabusDocumentRecord,
  TopicLessonPayload,
  TopicVerificationQuestion,
} from "@/types/database";

export function paceToMinutes(pace?: LearningPace): number {
  if (pace === "gentle") return 25;
  if (pace === "intensive") return 55;
  return 40;
}

export function paceDisplayLabel(pace?: LearningPace): string {
  if (pace === "gentle") return "Gentle bite-sized pace";
  if (pace === "intensive") return "Intensive mastery pace";
  return "Steady balanced pace";
}

export function buildFallbackCurriculum(params: {
  courseCode?: string;
  courseTitle: string;
  academicLevel?: string;
  learningPace?: LearningPace;
  explanationStyle?: string;
  goals?: string;
}): SyllabusDocumentRecord {
  const now = new Date().toISOString();
  const syllabusId = `syl-${crypto.randomUUID()}`;
  const title = params.courseTitle.trim();
  const count = params.learningPace === "gentle" ? 5 : params.learningPace === "intensive" ? 7 : 6;

  const blueprints = [
    {
      title: `Foundations & Core Principles of ${title}`,
      subtopics: [
        `Key definitions and terminology in ${title}`,
        `Core rules, assumptions, and why ${title} matters`,
        "Everyday real-world connections",
      ],
      objectives: [`Define core terms in ${title} accurately`, "Explain foundational principles with an analogy"],
    },
    {
      title: `Essential Models & Frameworks`,
      subtopics: [
        "Primary laws, formulas, or structures",
        "Step-by-step relationships between components",
        "Common beginner misconceptions",
      ],
      objectives: ["Apply foundational models to simple problems"],
    },
    {
      title: `Guided Problem-Solving & Applications`,
      subtopics: [
        "Worked textbook and exam-style examples",
        "Breaking down multi-step questions",
        "Checking units, logic, and edge cases",
      ],
      objectives: ["Solve structured questions independently"],
    },
    {
      title: `Intermediate Analysis & Connections`,
      subtopics: [
        "Linking earlier foundations to deeper scenarios",
        "Comparing similar methods and choosing the best one",
        "Spotting exam traps and distractors",
      ],
      objectives: ["Evaluate multi-part scenarios cleanly"],
    },
    {
      title: `Applied Case Studies & Past Questions`,
      subtopics: [
        "Standard examination question patterns",
        "Time-saving strategies and concise answers",
        "Reviewing weak subtopics systematically",
      ],
      objectives: ["Score consistently on past-question style prompts"],
    },
    {
      title: `Synthesis & Exam Mastery`,
      subtopics: [
        "High-yield summary sheet and memory hooks",
        "Cross-topic problem solving under pressure",
        "Final self-check readiness drill",
      ],
      objectives: ["Complete full timed mock questions confidently"],
    },
    {
      title: `Advanced Extensions & Edge Scenarios`,
      subtopics: [
        "Challenging multi-concept exam questions",
        "Alternative solution pathways",
        "Rapid error-checking routines",
      ],
      objectives: ["Handle top-band distinction questions"],
    },
  ];

  const topics = blueprints.slice(0, count).map((bp, idx) => ({
    id: crypto.randomUUID(),
    syllabus_id: syllabusId,
    parent_topic_id: null,
    title: bp.title,
    subtopics: bp.subtopics,
    learning_objectives: bp.objectives,
    prerequisite_topic_ids: [],
    position: idx,
    confidence: 0.9,
    needs_review: false,
    is_completed: false,
  }));

  return {
    id: syllabusId,
    institution_id: null,
    academic_level: params.academicLevel?.trim() || "",
    course_code: params.courseCode?.trim() || "",
    course_title: title,
    source_type: "generated",
    original_filename: "",
    raw_text: `${title}${params.goals ? `\nGoal: ${params.goals}` : ""}\nGenerated at ${paceDisplayLabel(params.learningPace)}`,
    extraction_confidence: 0.92,
    extraction_warnings: [
      "Generated with structured fallback outline. Add your AI API key in server settings for deeply subject-specific modules, or edit any topic title below.",
    ],
    approval_status: "approved",
    version: 1,
    created_at: now,
    updated_at: now,
    topics,
  };
}

export function buildFallbackTopicLesson(params: {
  courseTitle: string;
  topicTitle: string;
  subtopics: string[];
  learningPace?: LearningPace;
}): TopicLessonPayload {
  const subs =
    params.subtopics.length > 0
      ? params.subtopics
      : [`Core idea of ${params.topicTitle}`, `Applying ${params.topicTitle} in exams`];
  const mins = paceToMinutes(params.learningPace);

  return {
    summary: `A ${paceDisplayLabel(params.learningPace).toLowerCase()} lesson covering ${params.topicTitle} inside ${params.courseTitle}, breaking each subtopic into plain language and an everyday analogy.`,
    paceLabel: paceDisplayLabel(params.learningPace),
    estimatedMinutes: mins,
    coreExplanation: `${params.topicTitle} is best understood by separating what the concept means (definition), why it works (mechanism), and how examiners test it (application). Move through each subtopic below, picture the analogy first, then test yourself with the 5-question verification check.`,
    subtopicAnalogies: subs.map((sub) => ({
      subtopic: sub,
      explanation: `${sub} explains one essential building block of ${params.topicTitle}. Focus on what changes, what stays constant, and which clues in a question point to this subtopic.`,
      analogy: `Think of ${sub} like organizing a busy Nigerian market stall or danfo bus route: every item or passenger follows a predictable rule so things move quickly without confusion. Once you see the rule in daily life, the textbook term becomes easy to recall.`,
      keyTakeaway: `State the rule for "${sub}" in one short sentence before attempting practice questions.`,
    })),
    workedExample: {
      prompt: `How would you approach an exam question on ${params.topicTitle}?`,
      steps: [
        "Read the question carefully and underline the specific subtopic keyword.",
        "Recall the matching analogy or core rule before writing formulas or prose.",
        "Apply the rule step by step, checking logic and units at every line.",
      ],
      solution: `Verify that your final answer directly answers what the prompt asked and double-check common edge cases.`,
    },
    keyTakeaways: [
      `Connect ${params.topicTitle} to real-life analogies before memorizing formal wording.`,
      "Break multi-part problems into subtopic steps to avoid careless errors.",
      "Confirm understanding with the topic verification quiz (pass mark: 70%).",
    ],
    generatedAt: new Date().toISOString(),
  };
}

export function buildFallbackVerificationQuiz(params: {
  topicTitle: string;
  subtopics: string[];
}): TopicVerificationQuestion[] {
  const subs =
    params.subtopics.length > 0
      ? params.subtopics
      : [`Core Principles`, `Key Rules`, `Application`, `Common Traps`, `Exam Review`];

  const items: TopicVerificationQuestion[] = [];
  for (let i = 0; i < 5; i += 1) {
    const sub = subs[i % subs.length];
    items.push({
      id: `vq-${i + 1}`,
      subtopic: sub,
      prompt:
        i === 0
          ? `What is the best first step when learning "${sub}" inside ${params.topicTitle}?`
          : i === 1
            ? `Which study habit best confirms that you truly understand "${sub}"?`
            : i === 2
              ? `When answering an exam question involving "${sub}", what should you verify first?`
              : i === 3
                ? `How do everyday analogies help you master "${sub}" in ${params.topicTitle}?`
                : `After completing ${params.topicTitle}, what keeps "${sub}" fresh before final exams?`,
      options:
        i === 0
          ? [
              "Connect the idea to a simple rule or analogy before memorizing terms",
              "Skip the definition and guess past-question letters randomly",
              "Highlight every sentence without testing yourself",
              "Wait until the night before the exam to read it once",
            ]
          : i === 1
            ? [
                "Explaining it simply in your own words and passing a recall quiz",
                "Re-reading the same paragraph silently five times",
                "Copying the textbook word-for-word without checking meaning",
                "Avoiding questions that look unfamiliar",
              ]
            : i === 2
              ? [
                  "Identify which rule/subtopic applies and check units or conditions",
                  "Write down every formula you know regardless of the prompt",
                  "Pick the longest option without reading the question",
                  "Ignore the constraints stated in the question",
                ]
              : i === 3
                ? [
                    "They link abstract rules to familiar patterns you already remember",
                    "They replace the need to ever read the topic again",
                    "They hide the real meaning behind harder vocabulary",
                    "They guarantee full marks without practicing examples",
                  ]
                : [
                    "Reviewing it with spaced repetition and targeted mini-quizzes",
                    "Never revisiting the topic once you read it once",
                    "Cramming all topics together without breaks",
                    "Relying only on passive listening without recall checks",
                  ],
      correctIndex: 0,
      explanation: `Active recall, connecting "${sub}" to clear analogies, checking exam conditions, and spaced review build durable mastery of ${params.topicTitle}.`,
    });
  }
  return items;
}
