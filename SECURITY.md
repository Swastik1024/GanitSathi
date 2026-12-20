# GanitSathi — Security Rules

Because GanitSathi handles multi-school data and minor students' records, enforce every rule below from day one:

1. **Strict Multi-Tenant Isolation (OWASP):**
   - NEVER trust `institution_id` or `role` sent from the client request body, query params, or headers.
   - Always derive `user_id`, `institution_id`, and `role` from the server-verified session/JWT.
   - Verify active membership on every request and **fail closed** (`401`/`403`) if missing or mismatched.
   - Enforce tenant scoping in backend queries and, where supported, PostgreSQL Row-Level Security (RLS).

2. **Authentication & Sessions:**
   - Staff-only accounts (`SUPER_ADMIN`, `INSTITUTION_ADMIN`, `FACULTY`). No student credentials.
   - Hash passwords with **Argon2id** (or bcrypt). Never store plain-text passwords.
   - Store session tokens in `HttpOnly`, `Secure`, `SameSite=Lax` cookies — never `localStorage`.

3. **Input Validation & Headers:**
   - Validate every request body and query parameter using `zod` (Node backend) or Pydantic (Python OMR service).
   - Enable security headers (`helmet` / Next.js headers): CSP, HSTS, X-Frame-Options.
   - Apply rate limiting on `/auth/login` and `/omr/scans`.

4. **File Upload & Storage Security:**
   - Restrict OMR uploads to `image/jpeg`, `image/png`, and `application/pdf` (max 10 MB).
   - Verify file magic bytes, not just file extensions.
   - Store scans, videos, and generated PDFs in **private object storage** and serve them via short-lived signed URLs.

5. **QR & Answer-Key Protection:**
   - Sign OMR QR payloads with **HMAC-SHA256** (`{ exam_id, template_version, sheet_serial }`). No PII inside QR.
   - Keep answer keys completely inaccessible from classroom display pages and unauthorized APIs.
   - Lock answer-key snapshots upon exam finalization.

6. **Classroom Display (TV) Pairing:**
   - Use short-lived pairing tokens (5–10 minutes), read-only permissions, scoped strictly to lesson media (zero access to student records, answer keys, or results).

7. **Audit Logging:**
   - Record logins, role/user changes, enrollment edits, exam finalization, manual OMR corrections (`who`, `old_value`, `new_value`, `reason`, `timestamp`), result approvals, and report exports in `audit_logs`.

8. **Pre-Demo Security Scans:**
   - Run **Semgrep** (SAST) and **Snyk** (dependency vulnerabilities) before pilot deployment.
   - Test cross-tenant IDOR attacks (confirm Faculty from School A gets `403` on School B resources).
