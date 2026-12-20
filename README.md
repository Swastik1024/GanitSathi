# GanitSathi

**AI-Assisted Mathematics Learning & Automated OMR Examination System**
B.Tech Information Technology — Community Engagement Project (CEP) | Course Code: `BIT24EL01` (Semester IV)
Pimpri Chinchwad College of Engineering (PCCOE), Nigdi, Pune

## Overview
GanitSathi is a multi-school, web-based Mathematics learning and examination management platform for **Maharashtra State Board (Standards 1–10)**. It combines Faculty-controlled classroom teaching, English-only video lessons, student profile management (no student login in v1.0), topic practice, teacher-led group quizzes, printable A4 OMR sheet generation, roll-number bubble identification, automated objective-answer evaluation, manual review for uncertain scans, and PDF-based result reporting.

## Repository Structure
```text
ganitsathi/
├── frontend/                  # Next.js (TypeScript) + Tailwind v4 + shadcn/ui
├── backend/                   # Node.js (TypeScript) + Fastify/Express + Prisma + PostgreSQL
│   └── prisma/
│       └── schema.prisma      # Starter PostgreSQL schema with tenant isolation & constraints
├── omr-service/               # Python + FastAPI + OpenCV + pyzbar
│   └── requirements.txt       # Python dependencies for OMR service
├── AGENTS.md                  # Hard scope, DB, and OMR rules for AI coding agents (Antigravity)
├── SECURITY.md                # Security & multi-tenant isolation rules
├── DESIGN.md                  # UI design guidelines matching Google Stitch
├── ROADMAP.md                 # Step-by-step build plan & CEP 100-mark evaluation strategy
└── .gitignore                 # Root gitignore
```

## Quick Start for Google Antigravity
1. Push this folder directly to your GitHub repository (`ganitsathi`).
2. Open the repo in **Google Antigravity**.
3. Give Antigravity this first prompt:
   > Read `AGENTS.md`, `SECURITY.md`, and `DESIGN.md`. Initialize the monorepo with `frontend/` (Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui), `backend/` (Node.js TypeScript, Fastify/Express, Prisma + PostgreSQL, Zod, Argon2), and `omr-service/` (Python FastAPI, OpenCV, pyzbar). Use `backend/prisma/schema.prisma` as the starting database schema and implement Auth + RBAC middleware with strict multi-tenant isolation. Do not build extra features yet.

## Tech Stack
- **Frontend:** Next.js (TypeScript), Tailwind CSS v4, shadcn/ui, Recharts, Lucide React
- **Backend:** Node.js (TypeScript, NestJS/Fastify/Express), PostgreSQL, Prisma ORM, Zod, Argon2id
- **OMR Engine:** Python, FastAPI, OpenCV, pyzbar / qrcode
- **Queue / Storage:** Redis + BullMQ, Private Object Storage (Cloudflare R2 / Supabase Storage)
- **PDF Generation:** Playwright / Puppeteer / WeasyPrint
- **Security Auditing:** Semgrep (SAST) & Snyk (dependency scanning)
