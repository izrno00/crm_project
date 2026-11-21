# UI rules for this project

- When adding components use MCP to check what’s available and to pull the latest.
- Always check for the shadcn preset and use preset from components.json
- Always use shadcn/ui components and patterns for UI when possible.
- Prefer existing components from "@/components/ui/*" before creating custom UI.
- Follow ui.shadcn.com component structure, composition, and naming.
- Do not invent custom button, input, dialog, select, table, or form primitives if shadcn/ui already provides them.
- Keep styling in Tailwind CSS.
- Reuse shadcn variants instead of writing ad-hoc styles.
- For forms, prefer shadcn form patterns and accessible labels/errors.
- Before adding a new UI primitive, check whether shadcn/ui already has that component.

## Conversation chat window (inquiry detail, agreed 2026-11-20)

- The conversation is a messenger-style chat window: one card, a scrolling message area on top, the reply input bar docked at the bottom. See PRD DET-4 to DET-5 and Tech.md §11.4 for the details.
- Keep it clean: bubbles show only the message text, in full. No avatars, sender names, To / From / Subject, labels or "Show full email" toggles.
- Customer on the left (`bg-muted`), owner on the right (soft primary tint, `bg-primary/10` with a `border-primary/20` border). AI replies and follow-ups are also on the right, in soft violet from the `--ai` theme token (`bg-ai/10` with a `border-ai/25` border; Phase 12). Colours come from theme tokens only, so dark mode works.
- Day chips, status-change chips and the "New" divider are centred. Times under bubbles are short ("09:24"); the full date and time show on hover.
- Build it from existing shadcn components (`Card`, `Badge`, `Separator`, `Textarea`, `Button`, `Tooltip`) and Tailwind. Do not add a new chat primitive.

## Landing page and public pages (agreed 2026-11-21)

See PRD §5.14 and Tech.md §19. Applies to `/`, `/privacy` and `/terms`.

- **Look:** clean, light B2B SaaS. Light theme only. No gradients, decorative illustrations or floating blobs. Real screenshots carry the visuals.
- **Font:** Geist, loaded only by the marketing shell. The app keeps Noto Sans.
- **Container:** `mx-auto max-w-6xl px-4 sm:px-6`. **Sections:** `py-20 md:py-28`. Bands alternate `bg-background` and `bg-muted/40 border-y`: the value cards and the AI section are on the muted band, the rest on white.
- **Type:**
  - H1: `text-4xl sm:text-5xl md:text-6xl font-semibold tracking-tight text-balance`
  - H2: `text-3xl md:text-4xl font-semibold tracking-tight text-balance`
  - No eyebrow (small label) above section or feature titles (user decision 2026-11-21)
  - Lead: `text-lg text-muted-foreground text-pretty max-w-2xl`
- **Colour:** theme tokens only: `primary` as the accent, `muted` and `border`. No icon or label above section titles, including the AI section (user decision 2026-11-21); the violet only appears inside the AI screenshot.
- **Screenshot frame:** `rounded-xl border bg-card p-1.5` with a soft shadow; the image inside is `rounded-lg`. Just the app viewport, no fake browser chrome.
- **Cards:** shadcn `Card`, `rounded-xl`, flat. On hover: `border-foreground/15` with `transition-colors`. Icons are Remix icons in a `size-9 rounded-lg bg-primary/10 text-primary` tile.
- **Buttons:** shadcn `Button` (`default`, `outline`, `ghost`), size `lg` in the hero and pricing. Links that look like buttons use the preset's button-as-link pattern, as in the app.
- **Motion:** hover transitions and the CSS-only `.reveal` scroll fade-in, both off under `prefers-reduced-motion`.
- **Responsive:** check at 375, 768, 1024 and 1440 px. Feature rows stack on mobile (text first, then the image). Pricing cards stack. No horizontal scroll.
- **No social proof:** no made-up logos, testimonials or metrics.
