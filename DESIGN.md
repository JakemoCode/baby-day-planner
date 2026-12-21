---
name: Baby Day Planner
description: What happens next, and how did the latest bottle or nap change today?
colors:
  bg: "#f2ebde"
  surface: "#ffffff"
  surface-raised: "#fefcf7"
  fg: "#2a2520"
  fg-soft: "#4a4138"
  muted: "#7a716a"
  border: "#e9e3d8"
  border-strong: "#d4ccbf"
  accent: "#7d9a7a"
  accent-soft: "#b5c8b3"
  success: "#5e7c5b"
  warning: "#c97e5b"
  danger: "#a64f3a"
  rust: "#bc5b2e"
  honey: "#d9b347"
  honey-soft: "#f5e2a5"
  pump: "#9b7bb3"
  pump-tint: "#ddd2e5"
  owner-parent-1: "#7a8fa9"
  owner-parent-2: "#ce8e7e"
  owner-3: "#9a8e82"
  owner-4: "#7d8a5f"
  mauve: "#b7869c"
  ochre: "#b8943f"
typography:
  display:
    fontFamily: "ui-rounded, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1
  title:
    fontFamily: "ui-rounded, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "ui-rounded, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "ui-rounded, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.04em"
rounded:
  sm: "4px"
  md: "8px"
  lg: "16px"
  xl: "24px"
  pill: "999px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.5rem"
  "6": "2rem"
  "8": "3rem"
  "10": "4rem"
components:
  button-primary:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.fg}"
    rounded: "{rounded.md}"
    padding: "0.75rem 1rem"
    height: "56px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.md}"
    padding: "0.75rem 1rem"
    height: "56px"
  button-danger:
    backgroundColor: "{colors.warning}"
    textColor: "{colors.fg}"
    rounded: "{rounded.md}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.lg}"
    padding: "1.5rem"
  owner-pill:
    textColor: "{colors.fg-soft}"
    rounded: "{rounded.pill}"
    padding: "2px 0.5rem"
  bottom-tabs:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    height: "64px"
  header:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    height: "56px"
---

# Design System: Baby Day Planner

This file records the interface as it exists on `main` in December 2026,
extracted from `src/styles/tokens.css` and the component CSS modules. A UI
refresh is in progress; where a section below is about to change, the
refresh replaces it and this file is rewritten from the result.

## Overview

**Creative North Star: "The nursery at 5 AM"**

The tokens file states the brief in its own header: designed for 5 AM
groggy use on a phone, soft contrast, a warm palette and generous touch
targets. White cards sit on a warm cream page. One muted green marks the
primary action and the current tab, and the event colors (rust for
bottles, purple for pumps, honey for extras) appear only as small dots,
edges and tinted fills.

The system is quiet to the point of being plain. Hierarchy comes from
type size and weight inside cards, with small uppercase labels above
large values. There is no dark theme in use: a `[data-theme="dark"]`
token block exists but nothing sets it, and an earlier automatic dark
mode was switched off because it was not the look Jake wanted.

**Key Characteristics:**
- Warm cream ground, white cards, one sage accent.
- Rounded system type (`ui-rounded`), no webfont.
- Single 480px column at every viewport width.
- Color identifies event types and owners; it never decorates.

## Colors

Muted earth tones on a warm cream ground.

### Primary
- **Sage** (`accent`): the active tab, focus rings, links, and the dot on
  the Now pill. Its lighter step, **Soft Sage** (`accent-soft`), fills
  the primary button and nap blocks, with near-black text on top.
- **Deep Sage** (`success`): the large time value on the next-event card.

### Secondary
- **Terracotta** (`warning`): the "now" state on a countdown, the
  unconfirmed-plan dot on the Tomorrow tab, and the destructive button.
- **Deep Rust** (`danger`): reserved for errors.

### Tertiary
- **Rust** (`rust`): the bottle dot. **Honey** (`honey`, `honey-soft`):
  extra events. **Dusty Purple** (`pump`, `pump-tint`): pump sessions.
- **Owner hues** (`owner-parent-1` dusty blue, `owner-parent-2` soft
  terracotta, `owner-3`, `owner-4`, `mauve`, `ochre`): assigned by
  caregiver slot. Tints are derived at render time with `color-mix()`.

### Neutral
- **Warm Cream** (`bg`): the page.
- **White** (`surface`) and **Warm White** (`surface-raised`): cards and
  timeline blocks.
- **Warm Near-Black** (`fg`), **Soft Brown** (`fg-soft`), **Warm Gray**
  (`muted`): text, from primary to caption.
- **Soft Border** (`border`) and **Visible Border** (`border-strong`).

**The Dark Text Rule.** Filled buttons carry `fg` text, never white.
White on sage or terracotta measures about 3:1 and failed contrast.

**The Slot Color Rule.** Owner colors come from the fixed slot tokens.
There is no per-owner color picker.

## Typography

**Display and Body Font:** `ui-rounded`, falling back to `system-ui`,
`-apple-system`, Segoe UI and Roboto. One family for everything.
**Mono Font:** `ui-monospace` stack, declared and rarely used.

**Character:** The rounded system face reads soft and familiar on iOS
without loading a font.

### Hierarchy
- **Display** (600, 2rem, line-height 1): the time on the next-event card.
- **Title** (600, 1.5rem, 1.2): page headings and card titles.
- **Body** (400, 1rem, 1.4): default text and button labels (600).
- **Small** (400 to 500, 0.875rem): deltas, owner pills, summaries.
- **Label** (600, 0.75rem, 0.04em tracking, uppercase): the caption above
  a card's main value, and tab labels (500, not uppercase).

## Layout

Mobile-first and single-column. Content is capped at 480px
(`--content-max`) and centered, including on desktop. The shell is pinned
to `100dvh`: a sticky 56px header, a scrolling main area, and a fixed
64px bottom tab bar with exactly three tabs. Pages stack cards with
`0.75rem` to `1rem` gaps and `1rem` page padding. Spacing follows a 4px
base scale. Tap targets are at least 44px, and primary buttons are 56px
tall.

## Elevation & Depth

A light hybrid. Dashboard cards lift off the cream page with a soft
two-layer shadow; list rows and the header and tab bar use a 1px border
instead.

### Shadow Vocabulary
- **Card** (`0 1px 2px rgba(42,37,32,0.06), 0 2px 8px rgba(42,37,32,0.04)`):
  dashboard cards.
- **Small** (`0 1px 2px rgba(42,37,32,0.05)`): minor lifts.
- **Elevated** (`0 4px 12px rgba(42,37,32,0.08), 0 2px 4px rgba(42,37,32,0.04)`):
  sheets and menus.

## Shapes

Rounded throughout. Buttons and list rows use 8px corners, cards 16px,
sheets 24px, and pills and dots are fully round. Borders are 1px in the
two warm border tones. Focus is a 2px sage outline offset by 2px.

## Components

### Buttons
- **Shape:** 8px corners, full width, 56px minimum height.
- **Primary:** soft sage fill, near-black semibold label.
- **Secondary:** white fill, 1px visible border.
- **Danger:** terracotta fill, near-black label.
- **Hover / Active / Focus:** slight darken, `scale(0.99)` on press, sage
  focus outline.

### Cards / Containers
- **Corner Style:** 16px.
- **Background:** white on the cream page.
- **Shadow Strategy:** the Card shadow, no border.
- **Internal Padding:** 1.5rem.
- **Anatomy:** uppercase label, title, then a large value row.

### Owner pill
A fully rounded chip tinted 20% with the owner's slot color, soft brown
text.

### Navigation
- **Header:** sticky, white, 1px bottom border, child name and age with
  the date beneath, sync icon and kebab menu on the right.
- **Bottom tabs:** three equal columns, 22px icon over a 12px label, warm
  gray at rest and sage when current.

### Timeline
The signature component: a vertical day of nap, wake-window, bedtime and
pump blocks with bottle and extra chips, colored by type or by owner.
It is out of scope for the refresh and stays as built.

## Do's and Don'ts

### Do:
- **Do** put near-black text on filled buttons.
- **Do** keep every tap target at 44px or more.
- **Do** route every color through a token in `src/styles/tokens.css`.
- **Do** keep the bottom nav at three tabs.

### Don't:
- **Don't** change the timeline's structure or behavior.
- **Don't** use the Inter typeface.
- **Don't** let the system color scheme switch the theme on its own; the
  earlier automatic dark mode was removed for that reason.
