# PassAm Documentation Index

Comprehensive product, UX, engineering, legal, and go-to-market documentation for **PassAm**:

## Product & Business
- [**Product Vision**](product-vision.md) — Mission, Nigerian student constraints, and core product principles.
- [**Product Requirements Document (PRD)**](prd.md) — User roles, functional specifications, and non-functional targets.
- [**Business Model Canvas**](business-model-canvas.md) — Segments, value proposition, channels, freemium/B2B revenue, and cost controls.
- [**User Personas**](user-personas.md) — University undergraduate, WAEC/JAMB candidate, and tutorial-center curator profiles.
- [**MVP & Evolution Roadmap**](mvp-roadmap.md) — Implemented features vs. active launch polish vs. planned expansion.
- [**Go-To-Market Strategy**](go-to-market-strategy.md) — Campus wedge, educator CSV loop, retention, and exam-season monetization.

## Design & Engineering
- [**UX / UI Specifications**](ux-ui-specifications.md) — Design tokens, glassmorphic layout, responsive shell, and offline UI states.
- [**Software Architecture**](architecture.md) — Layered system architecture, data flow diagrams, and key ADRs.
- [**Technical Specifications**](technical-specifications.md) — Package versions, Serwist/Dexie configuration, headers, quotas, and CI pipeline.
- [**Database Design**](database-schema.md) — PostgreSQL schema, ERD, RLS policies, SQL analytics views, and RPCs.
- [**API Documentation**](api-documentation.md) — `/api/v1/*` and `/api/*` endpoints, auth guards, Zod contracts, and error envelopes.
- [**Offline-First Quiz & Sync Spec**](offline-sync.md) — Zero-data-loss lifecycle, outbox retry rules, and idempotent `submit_quiz_attempt` details.
- [**Security Plan**](security-plan.md) — Threat model, exam answer-key isolation, RLS, secret hygiene, and audit trail.

## Legal & Visual Showcase
- [**Privacy Policy**](privacy-policy.md) — NDPA 2023-aligned data handling across cloud Postgres and local IndexedDB.
- [**Terms of Service**](terms-of-service.md) — Acceptable use, exam integrity, AI accuracy disclaimer, and MIT license.
- [**Screenshots & Demo Visuals**](screenshots/README.md) — Real app captures and `offline-sync.gif`.
