---
name: "GanitSathi — Maharashtra Maths & OMR Platform"
description: "A calm, trustworthy, and uncluttered light-mode design system for school teachers and institution administrators using GanitSathi."
---

## Overview

GanitSathi is a Mathematics learning and automated OMR examination platform built for Maharashtra State Board schools (Standards 1–10). The interface is designed specifically for busy school teachers and institution administrators who need clarity, speed, and zero visual clutter.

- **Design Style:** Clean, modern educational SaaS with generous whitespace, soft rounded cards (`12px`), subtle ambient elevation, and clear visual hierarchy.
- **Core Principles:** One primary task per screen, large readable interactive targets, high-contrast typography, and unmistakable semantic status cues (emerald green for verified/detected, soft amber for needs review).

## Colors

The palette pairs a clean white (`#FFFFFF`) and soft slate (`#F8FAFC`) canvas with a trustworthy deep indigo (`#1E3A8A`) primary action color and bright blue (`#3B82F6`) interactive accents. Status colors are strictly semantic: emerald (`#10B981`) indicates verified or detected OMR bubbles, and amber (`#F59E0B`) highlights items needing teacher review.

```yaml
colors:
  primary: "#1E3A8A"
  on-primary: "#FFFFFF"
  primary-container: "#EFF0FF"
  on-primary-container: "#00164E"
  secondary: "#1D4ED8"
  on-secondary: "#FFFFFF"
  secondary-container: "#D8E2FF"
  on-secondary-container: "#001A42"
  accent-blue: "#3B82F6"
  success: "#10B981"
  on-success: "#022C22"
  success-container: "#ECFDF5"
  on-success-container: "#065F46"
  warning: "#F59E0B"
  on-warning: "#451A03"
  warning-container: "#FFFBEB"
  on-warning-container: "#92400E"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  error-container: "#FFDAD6"
  on-error-container: "#93000A"
  background: "#F8FAFC"
  on-background: "#0F172A"
  surface: "#F8FAFC"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F1F5F9"
  surface-container: "#E2E8F0"
  surface-container-high: "#CBD5E1"
  on-surface: "#0F172A"
  on-surface-variant: "#475569"
  outline: "#64748B"
  outline-variant: "#E2E8F0"
```

## Typography

**Plus Jakarta Sans** provides approachable geometric warmth for headings and navigation, paired with **Instrument Sans** for crisp, legible UI labels, tables, and body text. **Red Hat Mono** is used for roll numbers, OMR question indices, and tabular counts.

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.25px
  mono-md:
    fontFamily: "Red Hat Mono"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
```

## Layout & Spacing

The application uses a fixed-width `240px` left navigation sidebar paired with a fluid main content area (`max-w-6xl`, generous `32px` page padding on desktop). Spacing follows an `8px` base grid (`4px` half-step for tight icon-text gaps).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 32px
```

## Elevation & Depth

Hierarchy relies on tonal contrast between `#F8FAFC` page backgrounds and `#FFFFFF` cards (`surface-container-lowest`), reinforced by crisp `1px` `outline-variant` borders and subtle, diffused shadows (`shadow-sm`). Heavy drop shadows and decorative blurs are avoided.

## Shapes

Soft, approachable rounded corners unify cards, buttons, and inputs. Cards use `rounded-xl` (`12px`), buttons and inputs use `rounded-lg` (`8px`), and status pills use `rounded-full`.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 10px
  lg: 12px
  xl: 16px
  full: 9999px
```

## Motion & Micro-interaction

Interactions are crisp and reassuring. Hover and active states respond in `120ms` with `ease-out` timing; page transitions and modal reveals settle within `220ms`. Motion never loops or distracts from grading and teaching tasks.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Warm, plain-spoken, and encouraging. Avoid technical OMR jargon like "optical mark threshold" in favor of clear teacher language like "Needs Review" or "Detected".
- **Capitalisation:** Title Case for navigation items, page titles, and primary action buttons (`Download OMR PDF`, `Approve & Save`); sentence case for descriptions and helper text.
- **Numbers:** Use `tabular-nums` for student counts, roll numbers (`015`), durations (`18 min`), and exam scores.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
