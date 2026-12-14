# SURE SAVINGS — Extracted Video Colour Palette & Design Tokens

Canonical token definitions live in [src/styles/tokens.css](../src/styles/tokens.css) and [src/app/globals.css](../src/app/globals.css).

## 1. Primary Palette (Measured Video HEXs & Swatch Authority)
| Token Name | HEX / RGBA | Semantic Role |
| :--- | :--- | :--- |
| `--ss-bg-off-white` | `#f7f7f5` | Primary page canvas across homepage & Customer Portal shell |
| `--ss-bg-pure-white` | `#ffffff` | Solid financial ledger tables, six-balance cards, forms, Admin views |
| `--ss-bg-hero-sky` | `#fcfdfd` | Hero upper daylight gradient |
| `--ss-bg-studio` / `--ss-bg-studio-lower` | `#f4f5f5` / `#ecedec` | Studio transition backdrop |
| `--ss-bg-mist` | `#cecfce` | Cool horizon atmospheric fade above river boulders |
| `--ss-bg-sage-wash` | `#f4fdf6` | Subtle verified/mint accent wash |
| `--ss-ink-black` / `--ss-ink-charcoal` | `#000000` / `#1e1e1c` | Editorial primary headlines & primary CTAs |
| `--ss-ink-display-muted` | `#b6bab8` | Two-tone split display lead-in line |
| `--ss-ink-body-muted` | `#585c58` | Supporting paragraphs (WCAG AA compliant contrast on off-white) |
| `--ss-ink-label-muted` | `#686c68` | Micro-eyebrows, tabular labels, audit timestamps |
| `--ss-nav-dark-glass` | `rgba(34, 34, 34, 0.9)` | Scrolled sticky navbar container |
| `--ss-olive-deep` | `#292f21` | Deep olive CTA, dark card accents, verified headers |
| `--ss-forest-olive` | `#485735` | Primary interactive olive accent, chart lines, focus rings |
| `--ss-moss-green` | `#75864d` | Botanical highlights & ecosystem active pulse |
| `--ss-soft-sage` | `#a9b77f` | Sunlit moss streaks & area fill accents |
| `--ss-cream-sage` | `#ededd2` | Scene 6 featured column card & active navigation highlight |
| `--ss-warm-stone` / `--ss-warm-sand` / `--ss-driftwood` | `#b7b1a7` / `#c5ac87` / `#887261` | Stone cliffs, sand backing card, driftwood bark texture |
| `--ss-slate-blue` | `#8c9cb7` | Restrained cool secondary gradient accent |

## 2. Strict Color Guardrails
- Green (`#292f21` → `#485735` → `#75864d` → `#a9b77f`) is the sole primary brand accent.
- No bright neon blue, magenta, purple gradients, or generic retail banking themes appear anywhere in the application.
