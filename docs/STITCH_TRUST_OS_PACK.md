---
name: "Kavach Trust OS"
description: "Editorial fintech and enterprise security operations design system for pre-payment UPI fraud intelligence."
---

## Overview

Kavach Trust OS is a pre-payment trust and fraud-intelligence platform for Indian UPI payments. The visual system balances two distinct audiences within one cohesive language: reassuring, accessible mobile-first protection for everyday customers (such as 67-year-old Kamla Devi), and high-density, high-clarity enterprise investigation tooling for fraud analysts, trust operations teams, and technical judges.

The aesthetic combines **Stripe's product polish**, **Linear's information hierarchy**, and the **rigorous precision of a banking security operations centre**. It is predominantly light-mode (`#F7F8FA` warm white canvas, `#FFFFFF` crisp surfaces) anchored by a **Midnight Navy (`#101B2B`)** navigation rail and selective dark intelligence panels, punctuated by **Electric Teal (`#18B6A4`)** for trust and verified safety, **Amber (`#E5A33B`)** for holds and warnings, and **Muted Red (`#DC525B`)** for critical fraud blocks.

## Colors

The palette preserves Kavach's exact brand and semantic hexes while providing accessible foreground pairs (`>= 4.5:1` WCAG AA) for text, badges, and interactive controls.

- **Midnight Navy (`primary`):** `#101B2B` — Persistent enterprise navigation rail, dark intelligence panels, and high-authority primary text/controls.
- **Electric Teal (`electric-teal` / `accent`):** `#18B6A4` — Primary trust indicator, verified safety states, active navigation highlights, and key analyst actions. Use `teal-deep` (`#006B5F`) for small text or solid buttons carrying white labels, and `teal-tint` (`#E6F7F5`) for subtle verified backgrounds.
- **Warm White (`background`) & Pure White (`surface`):** `#F7F8FA` canvas ground paired with `#FFFFFF` elevated cards and `#F0F1F3` secondary containers.
- **Semantic Risk States:** Muted Red (`#DC525B` / `critical-deep: #B82935` / `critical-tint: #FFEDEA`) for critical fraud indicators and blocks; Amber (`#E5A33B` / `warning-deep: #855000` / `warning-tint: #FFF5E1`) for 60-minute holds and medium-risk caution.

```yaml
colors:
  primary: "#101B2B"
  on-primary: "#FFFFFF"
  primary-soft: "#1E2D44"
  primary-muted: "#3D4759"
  electric-teal: "#18B6A4"
  teal-deep: "#006B5F"
  on-teal-deep: "#FFFFFF"
  teal-tint: "#E6F7F5"
  on-teal-tint: "#003731"
  background: "#F7F8FA"
  surface: "#FFFFFF"
  on-surface: "#101B2B"
  on-surface-muted: "#545F72"
  surface-container-low: "#F4F5F8"
  surface-container: "#ECEEF2"
  surface-container-high: "#E1E2E9"
  outline: "#8F9193"
  outline-variant: "#D9DCE3"
  critical-red: "#DC525B"
  critical-deep: "#B4232E"
  on-critical-deep: "#FFFFFF"
  critical-tint: "#FEECEF"
  on-critical-tint: "#690005"
  warning-amber: "#E5A33B"
  warning-deep: "#804C00"
  on-warning-deep: "#FFFFFF"
  warning-tint: "#FFF4E0"
  on-warning-tint: "#3F2D14"
  nav-surface: "#101B2B"
  nav-surface-hover: "#1A293F"
  nav-surface-active: "#22344F"
  on-nav: "#E8EDF5"
  on-nav-muted: "#94A3B8"
  nav-border: "#1E2E45"
```

## Typography

Kavach uses **Inter** across all display, heading, body, and UI label roles for crisp legibility at both mobile customer scales and dense desktop analyst tables. **Spline Sans Mono** is used for technical identifiers—UPI handles, case IDs, SHA-256 hashes, timestamps, and risk contribution deltas—with `tabular-nums` enforced on all numeric columns and currency figures (`₹`).

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.1px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.4px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop enterprise screens use a persistent `240px` Midnight Navy left navigation rail paired with a fluid main workspace (`max-w-[1440px]`) on a `4px`/`8px` spatial grid. Mobile customer screens use a focused single-column layout (`390px` frame) with `16px` horizontal gutters and generous `48px+` touch targets.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **crisp 1px hairline borders (`#D9DCE3`)** and **tonal surface contrast** (`#F7F8FA` ground vs `#FFFFFF` cards) rather than heavy drop shadows. Subtle ambient shadows are reserved only for floating popovers or primary mobile CTAs. Dark intelligence panels (`#101B2B`) are used selectively to anchor navigation or highlight deterministic audit/verification states.

## Shapes

Corners sit in a disciplined **10px–14px** architectural range—modern and approachable without looking bubbly or overly rounded. Badges and status pills use `full` (`9999px`) or `sm` (`6px`) depending on density.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 14px
  xl: 18px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp, mechanical, and restrained. Interactive hover and tab switches settle in `120ms` with `ease-out`; panel disclosures and drawer transitions settle in `200ms`. Nothing bounces, glows, or loops decoratively.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Customer Voice:** Warm, calm, plain-spoken, and reassuring (never blaming or alarming). Supports Hindi/English clarity without technical jargon (no log-odds, graphs, or agent names on customer screens).
- **Enterprise Voice:** Concise, forensic, and evidence-first. Every risk claim cites concrete signals (e.g., `+7.15 · 3 prior fraud reports`) and distinguishes synthetic demonstration data from live production metrics.
- **Numbers & Currency:** Always use Indian Rupee (`₹`) with Indian numbering commas (e.g. `₹48,000`, `₹60,998`, `₹9,999`) and `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`

## Do's and Don'ts

- **Do:** Keep the enterprise operations interface predominantly light (`#F7F8FA` / `#FFFFFF`) with Midnight Navy (`#101B2B`) navigation and selective dark intelligence panels.
- **Do:** Label synthetic demo portfolio data, simulated alerts, and prototype metrics honestly.
- **Don't:** Use generic AI dashboard aesthetics, excessive gradients, glowing neon elements, fake 3D graphics, or oversized decorative KPI cards.
- **Don't:** Request OTPs, UPI PINs, or banking passwords on any customer screen.


---

## Implemented in this repository (20 December 2026)

This pack is the **current** design system of the Kavach Trust OS app. The Stitch
export it came from also contains 17 screen mockups (customer home → payment →
risk assessment → adaptive check → outcome → trusted contacts → command centre →
case investigation → **beneficiary intelligence network graph** → Trust Council →
playbooks → portfolio intelligence → analyst copilot → audit & evidence →
landing → live verification → technical proof → system health) plus component
sheets; the product implements the design in code, not as static HTML.

| Pack element | Where it lives in the app |
|---|---|
| Tokens, Inter + Spline Sans Mono, warm-white canvas, semantic teal/amber/red | `web-next/app/stitch.css`, imported last in `web-next/app/layout.js` so its tokens override the legacy paper theme |
| Midnight Navy navigation rail + Customer/Ops/Proof switch + "Synthetic demo mode" card | `web-next/components/AppNav.js` + `.kv-rail*` in `stitch.css` (collapses to a top bar under 1100px) |
| **Beneficiary Intelligence Graph** screen (dark stage inside a light workspace, VPA subtitle, edge filters, metrics + evidence cards) | `web-next/app/graph/page.js`, `components/TrustNetwork.js`, `components/graph/*`, `app/graph/graph.css` |
| Status pills (`Live provider`, model, version) | rail footer, fed live by `GET /api/health` |
| Ops / customer / judge screens | existing `web-next/app/*` components re-skinned through the token remap (same markup, new palette + type) |

The pack's palette, type scale, spacing, radii and motion values are the source
of truth in `stitch.css` (`--st-*` custom properties); the legacy token names
(`--gold`, `--ink`, `--paper`, …) are remapped onto the same values so the
original components inherit the new theme without markup changes.
