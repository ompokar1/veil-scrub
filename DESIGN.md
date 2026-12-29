# Veil Design System (`DESIGN.md`)

## Direction
**Optical Redaction Bench** — a precision dark-room tool for inspecting and censoring video frames before they are shared. Every surface exists to make sensitive regions unmistakable and controls immediate, borrowing restraint from broadcast monitors and technical inspection benches rather than SaaS marketing pages.

## Anti-Generic Constraints (Do Not Violate)
- No centered single-column marketing hero above a rounded 3-card feature trio.
- No purple, violet, neon cyan, or blurred radial background glows.
- No eyebrow labels, `01/02/03` decorative numbering, or uppercase monospace badges above headings.
- No nested cards-inside-cards; use whitespace and `1px` hairlines (`rgba(255, 255, 255, 0.08)`).
- No generic `Inter` display headings — pair a characterful neo-grotesque display font with tabular monospace for data and timestamps.
- Show real interactive behavior instead of static mockups or decorative illustrations.

## Color Tokens
| Token | Value | Purpose |
| --- | --- | --- |
| `--bg-canvas` | `#0b0c0e` | Primary dark-room canvas |
| `--bg-panel` | `#111317` | Toolbars, inspector rails, surface bands |
| `--bg-elevated` | `#181b21` | Interactive controls, inputs, specimen frame |
| `--border-subtle` | `rgba(255, 255, 255, 0.08)` | Structural hairlines & ledger dividers |
| `--border-strong` | `rgba(255, 255, 255, 0.16)` | Active/hover outlines, dropzone |
| `--text-primary` | `#edeff3` | Headlines, active values |
| `--text-secondary` | `#9aa2b0` | Body prose, supporting labels |
| `--text-muted` | `#697282` | Technical metadata, hints |
| `--accent-amber` | `#f59e0b` | Primary action, playhead, compare wipe |
| `--signal-local` | `#10b981` | Strictly reserved for `Local only / 0 B uploaded` verification |

Semantic category colors (`api_key`, `jwt`, `card`, `secret`, `email`, `phone`, `ip`, `face`, `manual`) are reserved exclusively for redaction masks, outlines, filter dots, and timeline tracks.

## Typography
- **Display & UI:** `Schibsted Grotesk` (`400`, `500`, `600`, `700`) — tight `-0.03em` tracking on headings.
- **Technical & Data:** `IBM Plex Mono` (`400`, `500`) with `font-variant-numeric: tabular-nums` for timestamps, frame metrics, masked secrets, and coordinate telemetry.

## Layout & Rhythm
- **Landing view (`EmptyState`):** Asymmetric 12-column grid (`5` cols opening + dropzone action / `7` cols live interactive Raw vs. Redacted wipe specimen). Fits cleanly above the fold on `1440×900`, stacks cleanly on narrow/mobile screens. Below the hero sits a single hairline-ruled specification ledger showing real measured benchmark figures (no boxed cards).
- **Studio view (`VideoStage` + `Inspector` + `Timeline`):** Full-viewport locked workbench on `lg+` screens; stacks with a bounded `290px` inspector height below `1024px` so the canvas and transport controls remain accessible.

## Motion & Feedback
- Custom ease curve: `cubic-bezier(0.23, 1, 0.32, 1)`.
- Tactile press feedback (`scale(0.97)`) on buttons (`140ms`).
- Modals enter from `scale(0.96); opacity: 0` (`200ms`).
- Zero animation on keyboard seeks, frame stepping, or undo/redo jumps.
- Respect `prefers-reduced-motion: reduce`.
