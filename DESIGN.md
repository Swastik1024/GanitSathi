# GanitSathi — UI & Design Guidelines

*Note: Replace or merge this file with the exported `DESIGN.md` from Google Stitch if you have additional component tokens.*

## Core Design Principles
- **Simple & Uncluttered:** Easy for school teachers to use. Lots of whitespace, clear labels, large readable buttons, no complex nested menus or crowded tables.
- **Single-Task Focus:** Keep every screen focused on 1 main task with a clean left sidebar.
- **No Student Portal:** Never design a student login screen or student dashboard.

## Color Palette
- **Background:** Clean White (`#FFFFFF`)
- **Surface / Cards:** Soft Light Gray (`#F8FAFC`)
- **Primary:** Trustworthy Indigo / Blue (`#3B82F6` / `#1E3A8A`)
- **Success / Verified:** Emerald Green (`#10B981`)
- **Needs Review / Warning:** Soft Amber (`#F59E0B`)

## Typography & Components
- **Font:** Inter or Plus Jakarta Sans
- **Cards:** Soft rounded corners (`rounded-xl`), subtle shadows
- **Icons:** Lucide React

## 5 Core Screens
1. **Login & Welcome Screen:** Split layout with bright Indian classroom illustration + GanitSathi tagline on left; simple staff login card (Email, Password, Sign In) on right.
2. **Institution Admin Dashboard:** Top greeting, 4 stat cards (Total Students, Faculty, Active Classes, Exams Held), quick actions (`+ Add Class`, `+ Import Students (CSV)`, `+ Add Faculty`), clean Classes/Divisions table.
3. **Faculty Portal — Maths Lessons Library:** Dropdown filters (Standard 1–10, Chapter), grid of Maths lesson cards with thumbnail illustrations, duration, `"Play Lesson"` and `"Display on TV"` buttons.
4. **Faculty Portal — Exam & OMR Generator:** 3-step visual bar (`Exam Details -> Pick Questions -> Download PDFs`), right-side A4 blank OMR sheet preview (corner markers, QR, roll bubbles, A–D bubbles), and buttons for `"Download Question Paper PDF"` and `"Download OMR PDF"`.
5. **Manual OMR Review Screen:** Split-screen layout — left shows scanned sheet with green (detected) / amber (unsure) bubble overlays; right shows detected Roll Number (e.g., `"015"`), student name, flagged questions with one-click A/B/C/D correction, mandatory `"Reason"` field, and green `"Approve & Save"` button.
