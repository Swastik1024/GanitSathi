# GanitSathi — Project Rules for AI Agents

## What We Are Building
GanitSathi is a multi-school, teacher-controlled Mathematics learning and automated OMR examination platform for **Maharashtra State Board schools (Standards 1–10)**.

## Hard Scope Rules (DO NOT VIOLATE)
- **Roles:** `SUPER_ADMIN`, `INSTITUTION_ADMIN`, `FACULTY` ONLY.
- **NO student login, NO student password, NO student dashboard.** Students are profile and enrollment records only in Version 1.0.
- **Board & Subject:** Maharashtra State Board, Mathematics only (Standards 1–10, phased content rollout).
- **Teaching videos:** English only. Teacher verification is mandatory.
- **Formal examinations:** Offline printed A4 OMR only (no online final examinations, no remote proctoring).
- **Assessment limit:** Single-correct-option MCQs only (A–D). Do NOT claim automatic grading of handwritten steps, derivations, or long answers.
- **UI:** Follow `DESIGN.md` strictly. Keep every screen simple, uncluttered, and focused on 1 main task.
- **Vertical Slice First:** Build 1 institution, 1 class section, 1 chapter, 1 exam, 1 OMR template, 1 scan, and 1 PDF report before expanding across all standards.

## Database & Multi-Tenant Rules
- **Primary keys:** UUIDs for all internal entities.
- **Text codes:** Store `roll_number` and `omr_code` as `VARCHAR` (never integer) to preserve leading zeroes such as `"015"`.
- **Tenant scoping:** Every school-owned record MUST include `institution_id`.
- **Required unique constraints:**
  - `(institution_id, academic_year_id, class_section_id, roll_number)` on `student_enrollments`
  - `(exam_id, sheet_serial)` on `omr_sheet_instances`
  - `(exam_id, enrollment_id)` on finalized `examination_results` (prevent duplicates unless authorized retake)
- **Immutable answer keys:** Lock/snapshot the correct answer key into `exam_questions` when an exam is finalized.
- **Transactions:** Use database transactions when finalizing results so marks, items, and status stay consistent.

## OMR Sheet & Processing Rules
- **Template:** Fixed, versioned A4 portrait layout (print at 100% scale, no "fit to page"). Never modify a template version already used in an exam—create a new version instead.
- **QR Payload:** Contains ONLY `{ exam_id, template_version, sheet_serial }` signed with HMAC-SHA256. **NO student names, phone numbers, or PII.**
- **Student Identity:** Identified primarily from numeric roll-number digit bubbles (0–9 per column) matched within the exam's institution, academic year, and class section.
- **Bubble Classification:** Use calibrated thresholds (`EMPTY`, `FILLED`, `AMBIGUOUS`) inside inner bubble ROIs (ignoring borders). Never rely on a single uncalibrated universal threshold.
- **Zero Silent Auto-Assignment:** Any ambiguous bubble, blank/multi-marked roll digit, unmatched roll code, invalid QR, or duplicate sheet MUST go to `MANUAL_REVIEW`. Never silently auto-assign doubtful scans.
- **Async Processing:** Process OMR scans as background jobs (Redis + BullMQ) showing `queued -> processing -> review-required -> completed`.
