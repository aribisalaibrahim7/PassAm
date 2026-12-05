# PassAm — User Personas

---

## Persona 1: Amina Bello — The Data-Conscious Engineering Undergraduate

- **Age / Level**: 21 · 300-Level Computer Science (Ahmadu Bello University, Zaria)
- **PassAm Track**: `university` · GPA Scale `5.0` (Current: `4.42`, Target: `4.65`)
- **Connectivity Profile**: Android midrange phone on MTN prepaid bundle; strong Wi-Fi only in campus library/hostel late at night; spotty 3G in lecture halls.
- **Goals**:
  - Maintain First-Class honors across 6 heavy courses (`CSC 301`, `MTH 201`, etc.).
  - Quickly turn lecture notes (`.txt`/`.md`) into active-recall quizzes and flashcards without burning data on 45-minute YouTube videos.
- **Pain Points**:
  - Web apps lose her quiz answers when signal drops on the shuttle bus.
  - Generic AI chatbots give verbose walls of text with broken math formatting.
- **How PassAm Helps**:
  - Downloads practice packs in `/quizzes` while on campus Wi-Fi, revises offline in `/take`, receives clean KaTeX math tables in `/study`, and uses `/analytics` + `/study-plan` to prioritize weak topics like Graph Traversal before mid-semesters.

---

## Persona 2: Chinedu Okafor — The WAEC & JAMB Exam Candidate

- **Age / Level**: 17 · `SS3` Science Student (Enugu / Lagos)
- **PassAm Track**: `exam_prep` · Target Exams: `JAMB` & `WAEC`
- **Connectivity Profile**: Shares home Wi-Fi intermittently; strict weekly mobile airtime allowance; frequent evening power cuts.
- **Goals**:
  - Score `300+` in JAMB CBT and `A1`/`B2` across Physics, Chemistry, Mathematics, and English in WAEC.
  - Practice timed objective exams under real countdown pressure.
- **Pain Points**:
  - Paper past-question booklets lack detailed explanations for why an option is wrong.
  - Existing CBT apps freeze or require constant online verification mid-test.
- **How PassAm Helps**:
  - Registers under `exam_prep` (`SS3`, `JAMB`), takes timed server-scored CBT drills in `/take`, dictates tough Chemistry questions by voice (`Deepgram nova-2`) when tired of typing, and exports his study schedule as an `.ics` calendar (`Africa/Lagos`).

---

## Persona 3: Tunde Adeyemi — Tutorial Center Director & Content Curator

- **Age / Role**: 34 · Academic Lead at an Urban Exam-Prep & Remedial Center (Ibadan)
- **PassAm Track**: `admin` (`profiles.role = 'admin'`)
- **Goals**:
  - Standardize weekly mock CBT quizzes across 150+ WAEC/JAMB students.
  - Upload vetted past-question spreadsheets quickly without manual form entry one question at a time.
  - Ensure exam answer keys cannot be inspected in browser DevTools before submission.
- **Pain Points**:
  - Students sharing answer screenshots in WhatsApp groups before everyone finishes mocks.
  - Manually grading hundreds of objective scripts every Friday.
- **How PassAm Helps**:
  - Uses `/admin` to bulk-import questions via CSV (`src/lib/admin/csv.ts`), publishes quizzes in `mode = 'exam'` so `question_keys` stay hidden behind Supabase RLS until server grading via `submit_quiz_attempt`, and reviews usage/accuracy reports with full `audit_logs` traceability.
