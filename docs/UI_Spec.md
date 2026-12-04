# 3. UI_Spec.md: Design system
Port tokens exactly. Admin uses the same tokens.

**Colors**
| Token | Hex | Use |
|---|---|---|
| `--bg` | #F2F0E5 | Page background (cream) |
| `--card` | #FBFAF4 | Cards |
| `--white` | #FFFFFF | Inputs, chips |
| `--ink` | #101812 | Main text |
| `--muted` | #5B6559 | Secondary text |
| `--line` | rgba(16,24,18,.12) | Borders |
| `--green` | #1C8443 | Primary accent |
| `--green-ink` | #0F5A2C | Accent text |
| `--forest` | #0F2A1B | Dark sections, dark buttons |
| `--on-forest` | #EEF0E2 | Text on forest |
| `--lime` | #D3EC4A | Highlights, marks |
| `--wa` | #25D366 | WhatsApp buttons only |

Manifest: `theme_color #0F2A1B`, `background_color #F2F0E5`.

**Type**
- Display: Barlow Condensed 600/700/800, uppercase headlines.
- Serif accent: Instrument Serif italic (one emphasised word in headings).
- Body: Manrope 400–800.
- Mono labels: JetBrains Mono 400/500, uppercase, letter-spacing .14em.
- Self-host the woff2 files (`@fontsource`), `font-display: swap`. No Google Fonts request at runtime.

**Spacing and shape:** `--wrap:1200px`, `--gut:clamp(16px,4vw,40px)`, `--sec:clamp(3.5rem,8vw,6.5rem)`, `--r:18px`, pills `999px`, shadow `--shadow` from source.

**Components (reuse source CSS classes, no new variants):** `.btn`, `.btn-dark`, `.btn-wa`, `.chip`, `.card`, `.form`, `.fnote`, reel `.tile`, section headings. Icons: the existing inline SVG sprite (`#i-*`). New screens (Insights, Admin) are built only from these.

**Rules:** Mobile first, 16px side gutter, no horizontal scroll at 360px. Focus ring visible. Contrast AA. Respect `prefers-reduced-motion` (stop rail auto-scroll).
