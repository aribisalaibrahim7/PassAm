# PassAm — Product Vision

## Vision Statement

**Make structured, AI-assisted exam preparation and academic support accessible to every Nigerian student — regardless of mobile data cost or network reliability.**

PassAm (*"Pass Am"* in Nigerian Pidgin: *"Pass that exam"*) exists to close the gap between urban, always-connected study tools and the everyday realities of Nigerian secondary-school and university learners.

---

## The Reality We Build For

1. **Data Scarcity & High Bandwidth Cost**: A large share of students study on prepaid mobile bundles where video-heavy platforms drain airtime rapidly.
2. **Intermittent 3G/4G & Power Outages**: Study sessions frequently happen offline — on campus buses, during NEPA/grid outages, or in low-signal hostels.
3. **Fragmented Academic Content**: Past questions, lecture handouts, and syllabi are scattered across WhatsApp forwards, PDFs, and inconsistent websites.
4. **High-Stakes Examinations with Limited Mentorship**: National exams (**WAEC, NECO, JAMB**) and dense **university credit-unit courses** (`CSC 301`, `MTH 201`, etc.) leave little room for trial-and-error without personalized feedback.

---

## Strategic Product Principles

| Principle | What It Means in PassAm |
|---|---|
| **Offline-First Academic Support, Not Just Another Chatbot** | AI generates and explains content while connected, but core revision — quizzes, Markdown notes, attempt history, and timers — runs natively from IndexedDB offline and syncs idempotently on reconnect. |
| **Low-Data by Default** | Text-first Markdown + KaTeX rendering, compressed Deepgram speech capture, batched attempt syncs, and persistent **Low-Data Mode** honoring `Save-Data` hints. |
| **Server-Authoritative Fairness** | Practice packs include local explanations for instant study, while timed exam mode withholds answer keys server-side (`question_keys`) and scores atomically in PostgreSQL (`submit_quiz_attempt`). |
| **Deterministic Scheduling, Humanized Coaching** | Study blocks are calculated deterministically from exam dates, weekly hours, and `topic_performance` mastery gaps; AI supports concept explanation without inventing schedule math. |
| **Dual-Track Nigerian Relevance** | First-class support for both **University** (`4.0` / `5.0` CGPA scales, course codes) and **Secondary / Exam Prep** (`SS1`–`SS3`, `WAEC`, `NECO`, `JAMB`) profiles, localized to `Africa/Lagos` (`WAT`). |

---

## North Star Outcomes

- **Reliable Revision Anywhere**: Zero lost answers during offline quizzes across page reloads or browser restarts.
- **Measurable Mastery Growth**: Every completed quiz feeds topic-level accuracy and turns weak syllabus areas directly into scheduled study blocks.
- **Sustainable Economics**: Multi-provider AI routing (Groq low-latency primary + Gemini structured JSON/fallback) paired with per-user daily quotas (`ai_usage`) keeps free and freemium tiers viable at scale.
