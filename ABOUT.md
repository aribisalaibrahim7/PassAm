# About PassAm

**PassAm** is an offline-first, low-bandwidth optimized, agentic AI study platform designed specifically for Nigerian university students. The application combines advanced AI reasoning, automated syllabus scheduling, and data-efficient caching to help students study effectively and achieve top-tier GPAs.

---

## Core Capabilities

### 1. Agentic AI Tutor
An interactive, conversational study companion powered by Llama 3.3 (via Groq) and the Vercel AI SDK. Rather than just responding with text, the tutor is **agentic**—it utilizes a ReAct loop to call tools dynamically:
*   **Academic Web Search**: Calls Exa AI programmatically to fetch lecture notes, past questions, and textbook citations when the user asks for references.
*   **Database Scheduler**: Autonomously inserts reading sessions, timed tests, and exam reminders into the student's study calendar.
*   **Progress Retrieval**: Scans historical quiz attempts and consistency streaks to provide personalized study tips.

### 2. Assessment & Recall Builder
A customized test and flashcard engine powered by Gemini 2.5 Flash:
*   **Immersive Flashcards**: Active recall decks featuring interactive, conflict-free 3D card-flipping animations.
*   **Graded Exams**: Mixed-format papers containing 60% multiple-choice (objective) and 40% written theory questions.
*   **Self-Grading Theory**: Allows students to type out brief short-answers, check them against AI model answers, and adjust self-grading marks.
*   **Countdown Testing**: Implements strict timed sessions (e.g., 2 minutes per question) that automatically submit the test when the timer expires.

### 3. Study & Exam Scheduler
A planning center for keeping consistency high:
*   **Google Calendar Sync**: Generates one-click Quick-Add URLs to push sessions to Google Calendar.
*   **Offline .ics Downloads**: Compiles native `.ics` calendar files that can be installed on Android or iOS devices offline.
*   **Dynamic Consistency Graphs**: Displays a live, weekly study consistency chart calculated directly from actual study history.

### 4. Learning Archetype Diagnostics
An interactive 5-step diagnostic survey that analyzes a student's study pace, capabilities, and exam targets:
*   Categorizes students into custom archetypes (e.g., *Practical Engineering Mind*, *Strategic System Reader*, *Auditory Content Analyst*).
*   Generates a custom, tailored AI study plan mapping out strengths, weaknesses, and direct strategies.

---

## Technical Architecture

*   **Framework**: Next.js 16 (App Router)
*   **Database & Auth**: Supabase (PostgreSQL with RLS policy security)
*   **Language Models**: Llama 3.3 (Groq) & Gemini 2.5 Flash (Google)
*   **Search Engine**: Exa AI (Neural search api)
*   **Orchestration**: Vercel AI SDK (Unified tool-calling and stream interface)
*   **Data & Cookie Budget**: Keeps cookies under 2KB. Employs raw middleware set-cookie purges for >10KB headers to prevent Vercel 431/494 errors.
