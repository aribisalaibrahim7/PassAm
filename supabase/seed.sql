-- PassAm Seed Data: Starter University & WAEC/NECO/JAMB Curriculum
-- Safe to re-run (uses ON CONFLICT DO NOTHING).

-- ── 1. Subjects ───────────────────────────────────────────────────────────────
insert into public.subjects (id, slug, title, track, description, position, is_published)
values
  ('10000000-0000-4000-8000-000000000001', 'csc-301-operating-systems', 'CSC 301: Operating Systems', 'university', 'Processes, CPU scheduling, deadlocks, memory management, and file systems.', 1, true),
  ('10000000-0000-4000-8000-000000000002', 'mth-201-linear-algebra', 'MTH 201: Linear Algebra', 'university', 'Vector spaces, matrices, determinants, eigenvalues, and linear transformations.', 2, true),
  ('10000000-0000-4000-8000-000000000003', 'exam-mathematics', 'Mathematics (WAEC / JAMB)', 'exam_prep', 'Algebra, trigonometry, calculus basics, and probability for UTME & SSCE.', 3, true),
  ('10000000-0000-4000-8000-000000000004', 'exam-use-of-english', 'Use of English (WAEC / JAMB)', 'exam_prep', 'Comprehension, lexis and structure, concord, and oral English.', 4, true),
  ('10000000-0000-4000-8000-000000000005', 'exam-physics', 'Physics (WAEC / NECO / JAMB)', 'exam_prep', 'Mechanics, waves, electricity, and modern physics.', 5, true)
on conflict (id) do nothing;

-- ── 2. Topics ─────────────────────────────────────────────────────────────────
insert into public.topics (id, subject_id, slug, title, position)
values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'cpu-scheduling', 'CPU Scheduling Algorithms', 1),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'deadlocks-sync', 'Deadlocks & Semaphores', 2),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'eigenvalues', 'Eigenvalues & Eigenvectors', 1),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', 'matrices-determinants', 'Matrices & Determinants', 2),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000003', 'quadratic-equations', 'Quadratic Equations & Indices', 1),
  ('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000003', 'probability-sets', 'Probability & Set Theory', 2),
  ('20000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000004', 'concord-grammar', 'Concord & Sentence Structure', 1),
  ('20000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000004', 'lexis-idioms', 'Lexis, Antonyms & Idioms', 2),
  ('20000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000005', 'motion-newton', 'Kinematics & Newton''s Laws', 1),
  ('20000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000005', 'current-electricity', 'Ohm''s Law & Circuits', 2)
on conflict (id) do nothing;

-- ── 3. Offline-Ready Markdown Study Notes ─────────────────────────────────────
insert into public.resources (id, subject_id, topic_id, title, type, content_md, size_bytes, is_published)
values
  (
    '30000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'CSC 301 Quick Note: CPU Scheduling Cheat Sheet',
    'note',
    E'# CPU Scheduling Cheat Sheet\n\n## Key Metrics\n- **Turnaround Time** = Completion Time - Arrival Time\n- **Waiting Time** = Turnaround Time - Burst Time\n- **Throughput**: Processes completed per unit time.\n\n## Core Algorithms\n1. **FCFS (First-Come, First-Served)**: Non-preemptive; simple queue, suffers from the *convoy effect*.\n2. **SJF (Shortest Job First)**: Optimal average waiting time, requires knowing burst times.\n3. **Round Robin (RR)**: Preemptive with a fixed time quantum *q*. Great for time-sharing.',
    460,
    true
  ),
  (
    '30000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000003',
    'MTH 201 Note: Finding Eigenvalues Step-by-Step',
    'note',
    E'# Eigenvalues & Eigenvectors\n\nFor a square matrix $A$, a scalar $\\lambda$ is an eigenvalue if there is a non-zero vector $v$ such that:\n\n`A v = lambda v`\n\n## Steps to Solve\n1. Form `A - lambda * I`.\n2. Solve the characteristic equation `det(A - lambda * I) = 0`.\n3. For each eigenvalue `lambda`, solve `(A - lambda * I) v = 0` to obtain eigenvectors.',
    340,
    true
  ),
  (
    '30000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000005',
    'WAEC / JAMB Maths: Quadratic Roots & Discriminant',
    'note',
    E'# Quadratic Equations\n\nStandard form: `ax^2 + bx + c = 0` (where `a != 0`).\n\n- **Sum of roots**: `alpha + beta = -b / a`\n- **Product of roots**: `alpha * beta = c / a`\n- **Discriminant** `D = b^2 - 4ac`:\n  - `D > 0`: Two distinct real roots\n  - `D = 0`: Equal (repeated) real roots\n  - `D < 0`: No real roots',
    320,
    true
  ),
  (
    '30000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000004',
    '20000000-0000-4000-8000-000000000007',
    'JAMB English: High-Frequency Concord Rules',
    'note',
    E'# Rules of Concord (Subject-Verb Agreement)\n\n1. **Neither...nor / Either...or**: The verb agrees with the subject *closer* to it (Proximity Rule).\n   - *Example:* Neither the lecturer nor the **students were** late.\n2. **With, together with, as well as**: Verb agrees with the *first* subject.\n   - *Example:* **The principal**, as well as the teachers, **is** attending.\n3. **Each, every, anyone, everybody**: Always take a *singular* verb.',
    430,
    true
  ),
  (
    '30000000-0000-4000-8000-000000000005',
    '10000000-0000-4000-8000-000000000005',
    '20000000-0000-4000-8000-000000000010',
    'Physics Note: Series & Parallel Resistor Circuits',
    'note',
    E'# DC Circuits Summary\n\n- **Ohm''s Law**: `V = I * R`\n- **Series Resistors**: Same current flows through each; `R_total = R1 + R2 + ...`\n- **Parallel Resistors**: Same voltage across each; `1 / R_total = 1 / R1 + 1 / R2 + ...`\n- **Electrical Power**: `P = I * V = I^2 * R = V^2 / R`',
    290,
    true
  )
on conflict (id) do nothing;

-- ── 4. Published Quizzes (Practice & Exam Modes) ──────────────────────────────
insert into public.quizzes (id, subject_id, topic_id, title, mode, status, version, source, duration_seconds)
values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'CSC 301: CPU Scheduling & Deadlocks (Practice)', 'practice', 'published', 1, 'manual', null),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'MTH 201: Matrices & Eigenvalues (Timed Exam)', 'exam', 'published', 1, 'manual', 600),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000005', 'JAMB Mathematics Drill: Quadratics & Probability', 'practice', 'published', 1, 'manual', null),
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000007', 'WAEC / JAMB Use of English Mock Exam', 'exam', 'published', 1, 'manual', 480)
on conflict (id) do nothing;

-- ── 5. Questions ──────────────────────────────────────────────────────────────
insert into public.questions (id, quiz_id, topic_id, type, prompt, options, difficulty, position)
values
  -- Quiz 1: CSC 301
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'objective', 'Which CPU scheduling algorithm can suffer from the convoy effect when a long CPU-bound process arrives first?', '["Round Robin", "First-Come, First-Served (FCFS)", "Shortest Remaining Time First", "Multilevel Feedback Queue"]'::jsonb, 'easy', 0),
  ('50000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'objective', 'In Round Robin scheduling, if the time quantum becomes extremely large, the algorithm behaves like:', '["SJF", "Priority Scheduling", "FCFS", "EDF"]'::jsonb, 'medium', 1),
  ('50000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'objective', 'Which of the following is NOT one of the four Coffman necessary conditions for deadlock?', '["Mutual Exclusion", "Hold and Wait", "Circular Wait", "Preemption Allowed"]'::jsonb, 'easy', 2),
  ('50000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'objective', 'A counting semaphore is initialized to 3. After 5 P (wait) operations and 2 V (signal) operations, what is its value?', '["0", "1", "2", "-1"]'::jsonb, 'medium', 3),

  -- Quiz 2: MTH 201
  ('50000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000004', 'objective', 'If A is a 2x2 matrix with det(A) = 5, what is det(2A)?', '["10", "20", "5", "40"]'::jsonb, 'medium', 0),
  ('50000000-0000-4000-8000-000000000006', '40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'objective', 'The sum of the eigenvalues of any square matrix equals its:', '["Determinant", "Rank", "Trace", "Nullity"]'::jsonb, 'medium', 1),
  ('50000000-0000-4000-8000-000000000007', '40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'objective', 'What are the eigenvalues of the diagonal matrix diag(3, -1)?', '["3 and 1", "3 and -1", "2 and -1", "0 and 3"]'::jsonb, 'easy', 2),

  -- Quiz 3: JAMB Maths
  ('50000000-0000-4000-8000-000000000008', '40000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000005', 'objective', 'Find the sum of the roots of the quadratic equation 2x^2 - 7x + 3 = 0.', '["-7/2", "7/2", "3/2", "-3/2"]'::jsonb, 'easy', 0),
  ('50000000-0000-4000-8000-000000000009', '40000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000005', 'objective', 'For what value of k does x^2 - 6x + k = 0 have equal roots?', '["3", "6", "9", "12"]'::jsonb, 'medium', 1),
  ('50000000-0000-4000-8000-000000000010', '40000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000006', 'objective', 'A fair die is tossed once. What is the probability of obtaining a prime number?', '["1/6", "1/3", "1/2", "2/3"]'::jsonb, 'easy', 2),

  -- Quiz 4: Use of English
  ('50000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000007', 'objective', 'Neither the lecturer nor the students _____ aware of the timetable change.', '["was", "is", "were", "has been"]'::jsonb, 'easy', 0),
  ('50000000-0000-4000-8000-000000000012', '40000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000007', 'objective', 'The vice-chancellor, together with the deans, _____ inspecting the new laboratory.', '["are", "were", "is", "have been"]'::jsonb, 'medium', 1),
  ('50000000-0000-4000-8000-000000000013', '40000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000008', 'objective', 'Choose the option opposite in meaning to "ephemeral":', '["temporary", "permanent", "fragile", "brief"]'::jsonb, 'medium', 2)
on conflict (id) do nothing;

-- ── 6. Answer Keys (Server-Protected in Exam Mode) ────────────────────────────
insert into public.question_keys (question_id, correct_option, explanation)
values
  ('50000000-0000-4000-8000-000000000001', 1, 'In FCFS, short processes wait behind one long CPU-bound job, causing the convoy effect.'),
  ('50000000-0000-4000-8000-000000000002', 2, 'When the quantum exceeds every burst time, processes finish before preemption—equivalent to FCFS.'),
  ('50000000-0000-4000-8000-000000000003', 3, 'Deadlock requires NO preemption alongside Mutual Exclusion, Hold and Wait, and Circular Wait.'),
  ('50000000-0000-4000-8000-000000000004', 0, '3 - 5 (wait) + 2 (signal) = 0.'),
  ('50000000-0000-4000-8000-000000000005', 1, 'For an n x n matrix, det(kA) = k^n * det(A) = 2^2 * 5 = 20.'),
  ('50000000-0000-4000-8000-000000000006', 2, 'The trace (sum of main diagonal entries) equals the sum of eigenvalues.'),
  ('50000000-0000-4000-8000-000000000007', 1, 'Eigenvalues of a diagonal matrix are simply its diagonal entries: 3 and -1.'),
  ('50000000-0000-4000-8000-000000000008', 1, 'Sum of roots = -b/a = -(-7)/2 = 7/2.'),
  ('50000000-0000-4000-8000-000000000009', 2, 'Equal roots require b^2 - 4ac = 0 -> (-6)^2 - 4(1)(k) = 0 -> k = 9.'),
  ('50000000-0000-4000-8000-000000000010', 2, 'Prime numbers on a die are {2, 3, 5}, so 3/6 = 1/2.'),
  ('50000000-0000-4000-8000-000000000011', 2, 'By proximity concord, the verb agrees with "students" (plural) -> "were".'),
  ('50000000-0000-4000-8000-000000000012', 2, 'Phrases like "together with" do not make a singular subject plural; "vice-chancellor" takes "is".'),
  ('50000000-0000-4000-8000-000000000013', 1, '"Ephemeral" means short-lived; its opposite is "permanent".')
on conflict (question_id) do nothing;
