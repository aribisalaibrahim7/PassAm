# PassAm — Terms of Service

*Effective Date: December 5, 2026*

By accessing or using **PassAm**, you agree to these Terms of Service.

---

## 1. Purpose of the Platform

PassAm is an offline-first educational study companion built for secondary-school exam preparation (**WAEC, NECO, JAMB**) and university coursework. PassAm is a **learning support tool** and is not affiliated with WAEC, NECO, JAMB, or any university examination body unless explicitly stated under an institutional agreement.

---

## 2. Accounts, Demo Mode & Security

- You are responsible for keeping your login credentials secure and providing accurate academic track information (`university` or `exam_prep`).
- **Demo Mode (`passam_demo_session`)** provides an isolated sandbox stored locally in your browser for evaluation and testing; data saved in Demo Mode may be cleared when browser storage is reset.
- Administrators (`role = 'admin'`) must only publish verified, copyright-compliant curriculum content and respect student privacy. Administrative mutations are logged in `audit_logs`.

---

## 3. Acceptable Use & Assessment Integrity

You agree **not** to:
- Attempt to bypass Row Level Security (RLS), extract server-protected `question_keys` during `mode = 'exam'` assessments, forge `client_attempt_id` submissions, or tamper with score calculations.
- Circumvent daily AI usage quotas (`ai_usage`), rate limits, or inject harmful/non-academic payloads into AI endpoints.
- Upload copyrighted third-party textbooks or confidential exam leaks where you lack permission to share them.

---

## 4. AI-Generated Content Disclaimer

- Explanations, flashcards, and draft practice questions generated via Groq, Google Gemini, Deepgram, or Exa AI are provided **as study aids**. AI outputs can occasionally contain mathematical, factual, or syllabus-interpretation errors.
- Always cross-check critical formulas, grading rubrics, and official examination timetables against your university syllabus or official examination body notices.

---

## 5. Offline Synchronization & Availability

- PassAm saves in-progress answers and completed attempts locally in browser **IndexedDB** (`passam_offline_v1`) and synchronizes queued attempts automatically when connectivity returns.
- Clearing browser site data, using private/incognito sessions before sync completes, or exceeding device storage quotas may permanently remove un-synced local attempts.
- For server-graded `exam` mode quizzes, the **authoritative server score** returned by `submit_quiz_attempt` governs official attempt records.

---

## 6. Intellectual Property & Open Source Licensing

- PassAm's source code is released under the **MIT License** ([LICENSE](file:///c:/Users/Alabosi/Documents/Projects/PassAm/LICENSE)).
- Curated curriculum materials uploaded by institutions or third-party links indexed via Exa AI remain the property of their respective authors/publishers.

---

## 7. Limitation of Liability

PassAm is provided **"as is"** without warranties of uninterrupted uptime, error-free AI output, or guaranteed examination grades. To the fullest extent permitted by applicable law, the operators and contributors of PassAm are not liable for indirect or consequential damages arising from exam outcomes, network outages, or cleared local browser caches.
