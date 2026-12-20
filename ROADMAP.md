# GanitSathi — Build Roadmap & CEP Evaluation Strategy

## Step-by-Step Build Plan
1. **Lock Non-Tech Basics (Fieldwork):**
   - Confirm 1 partner school (or NGO) and obtain the signed CEP authorization letter.
   - Lock pilot scope: 1 standard, 1 division (~25–30 students), 1 Maths chapter.
   - Verify teacher devices, internet stability, A4 printer access, and English-only video suitability.
2. **Design UI in Google Stitch:** Export components and `DESIGN.md`.
3. **Setup Repo & AI Guardrails:** Push this repo to GitHub and open in Google Antigravity.
4. **Build One Vertical Slice First:**
   - Auth + RBAC (`SUPER_ADMIN`, `INSTITUTION_ADMIN`, `FACULTY`) + cross-tenant isolation test (`403`).
   - Add 1 school -> 1 class -> import 10 test students.
   - Add 1 English lesson + Classroom Display mode (expiring QR token).
   - Create 1 MCQ exam -> finalize (lock answer key) -> generate Question Paper PDF + A4 Blank OMR PDF.
   - Print 5 OMR sheets at 100% scale; fill manually including blurry, double-mark, and blank roll-digit edge cases.
   - Build `omr-service` (deskew -> QR verify -> bubble score -> match enrollment -> manual review queue).
   - Wire Redis + BullMQ -> Manual Review UI -> Class & Individual PDF reports + Recharts analytics.
5. **Security & Pilot Validation:**
   - Run Semgrep + Snyk scans.
   - Test on the school's actual printer and phone camera.
   - Record real baseline vs. GanitSathi checking time, auto-approved vs. manual-review rate, and accuracy vs. manual ground truth.
6. **Final CEP Deliverables:** Synopsis, Project Report (<20% plagiarism), Demo Video, Flyer, Poster, and 1–2 page individual contribution docs.

## Official CEP 100-Mark Evaluation Breakdown (BIT24EL01)
- **20 Marks:** Identification of project topic (field visit, interviews, authorization letter, validated problem).
- **10 Marks:** Environmental sustainability (digital lessons, controlled OMR print quantities, recycle wasted/used sheets).
- **20 Marks:** Timely project completion (milestones, Git commits, working vertical slice).
- **20 Marks:** Project report (<20% plagiarism, architecture, DB, OMR algorithm, pilot metrics, limitations).
- **30 Marks:** Presentation & demo (Synopsis, Report, Video, Flyer, Poster, live end-to-end demo).

## Maharashtra State Board Mathematics Topic Map (Std 1–10)
- **Primary (Std 1–5):** Numbers & Place Value, Basic Operations, Fractions & Decimals, Measurement & Time, Basic Geometry, Data Handling.
- **Upper Primary (Std 6–8):** Number System, Commercial Math, Algebra, Geometry & Constructions, Mensuration & Statistics.
- **Std 9 (Algebra):** Sets, Real Numbers, Polynomials, Ratio & Proportion, Linear Equations in Two Variables, Financial Planning, Statistics.
- **Std 9 (Geometry):** Basic Concepts, Parallel Lines, Triangles, Constructions, Quadrilaterals, Circle, Co-ordinate Geometry, Trigonometry, Surface Area & Volume.
- **Std 10 (Maths 1 — Algebra):** Linear Equations in Two Variables, Quadratic Equations, Arithmetic Progression, Financial Planning, Probability, Statistics.
- **Std 10 (Maths 2 — Geometry):** Similarity, Pythagoras Theorem, Circle, Geometric Constructions, Co-ordinate Geometry, Trigonometry, Mensuration.
