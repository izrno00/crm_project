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
- **Landing animation pass (user decision 2026-11-21):** the landing page `/` is an exception to the "no gradients" and "minimal motion" rules while it is being made more lively, section by section. Gradients must be built from theme tokens (mostly `primary`), and every animation must be off under `prefers-reduced-motion`. `/privacy`, `/terms` and the app keep the rules above. Done so far:
  - **Hero:** `.hero-backdrop` (white easing into a soft `primary` tint, with faint vertical pinstripes over the lower half) and the `.hero-in` load entrance (decided through 13 questions, 2026-11-21):
    - Title, lead and buttons each come into focus as one block. Opacity, a 10 px blur and an 8 px rise all change together over 1.2 s, starting 300 ms apart (0, 300, 600 ms).
    - The screenshot starts at 750 ms, shortly after the buttons. It has no blur, only a fade and a 16 px rise over 1.4 s.
    - Soft ease-out `cubic-bezier(0.25, 1, 0.5, 1)`. It looks settled at about 1.5 s and technically ends at about 2.15 s.
    - The header and the gradient stay static. Later sections decide their own reveal style, one at a time.
  - **Value section** (decided through 15 questions + 1 follow-up, 2026-11-21; layout inspired by a reference, all drawings and copy original):
    - **Heading:** one left-aligned h2, `text-3xl md:text-5xl font-medium tracking-tight leading-[1.1]`, full container width. The first sentence is `foreground`, the rest `muted-foreground`.
    - **Columns:** three, no cards. Thin `divide-x` lines on desktop; on mobile they stack with `divide-y`. Each has a `01`/`02`/`03` label in Geist Mono `text-xs`, a 240 px drawing area, then the unchanged title and text. The section keeps the grey band, and the columns keep the existing `.reveal` fade.
    - **Drawings:** isometric line art drawn as SVG in code (`components/landing/iso.ts`), no 3D models or libraries. 1 px opaque grey lines, white tops, `muted` sides, a few dashed hidden or guide lines. Concepts:
      - Capture: four envelopes stacked above an open inbox tray. They lift apart, and the top envelope is the accent.
      - Organize: a board with three dashed lanes holding stacks of 2, 3 and 1 blocks. The blocks lift apart, and the top of the tallest stack is the accent.
      - Follow up: six upright message plates on a dashed timeline, tallest at the back. They slide apart along the timeline, uncovering their message lines, and the front plate (the latest follow-up) is the accent.
      - Each figure has its own zoom (`size`), so all three carry the same visual weight.
    - **Interaction (value section):** the drawing tilts toward the cursor over the whole column, and its layers drift by depth and spread apart while hovered. One part (the accent layer) turns `primary`. There are no scripted per-concept animations. On touch screens a gentle tilt-and-spread sweep plays once when the column scrolls into view. With reduced motion the drawings stay still.
  - **Features section** (Features + AI merged; decided through 15 questions, 2026-11-21; layout inspired by a reference, copy original):
    - **Frame:** a white section framed by thin vertical lines (`lg:border-x` on the container).
    - **Header:** a `primary/10` "Features" badge, then a two-tone h2 (`md:text-[2.5rem] font-medium`). The first sentence sits on its own line and the rest is muted. A border separates the header from the list area.
    - **List:** on `lg` and up, a sticky list on the left (1/4 width, `border-r`): "Track inquiries", "Reply by email", "AI replies", "Smart follow-ups". The active item is `foreground` with a 2 px `primary` line on the frame's left edge that slides between items; the others are `muted-foreground/50`. The active item is the panel crossing the middle of the screen, and clicking an item smooth-scrolls to its panel.
    - **Panels:** about `80svh` tall. Each has a two-tone `text-2xl` sentence (from the old title and body, trimmed), a border, then a dotted grey canvas (`.feature-canvas`).
    - **Screenshots:** in a window anchored top-left that bleeds off the right and bottom. Each crop starts at a per-panel focus point (% of the screenshot), so the relevant part shows; for example, Follow-ups opens on the violet AI reply and the "follow-up scheduled · Cancel" line.
    - **Motion:** none when panels arrive (user choice), so the screenshot window has no entrance animation.
    - **Mobile:** no list; the panels stack.
    - **Dropped:** the old bullet points. "Built to know its limits" moved to its own section (`ai-limits.tsx`).
  - **AI limits section** (dark; concept "A + (ii) + X" picked from alternatives, then 21 answers, 2026-11-21; style inspired by a reference, concept and drawings original):
    - **Dark scope:** near-black, full width. `.landing-dark` re-uses the app's dark tokens inside the forced-light page. The frame lines continue. The glow colours are `--glow-a` (bright teal, dark `--sidebar-primary`) into `--glow-b` (AI violet, dark `--ai`).
    - **Stage:** faint pinstripes, a small muted "Flowdesk AI is" and a big "Built to know its limits." (40 / 60 / 72 px).
      - The headline sharpens from a 16 px blur as the stage scrolls in, and blurs again on the way back (scroll-linked).
      - A wide rounded-rectangle boundary draws itself in two halves from the top centre down both sides, teal into violet with a soft glow, and meets at the bottom centre. It is only a line: the flash dot at the meeting point was removed.
      - Faint white streaks (about 80 px, soft tails) slide down single pinstripe lines. Each takes about 3 s, on its own random 9, 12 or 15 s period, so 3 to 5 show at once. They stay inside the stripes' fade and pass behind the headline.
      - It is fully drawn when the stage is centred. Mobile has its own taller shape.
    - **Four items:**
      - Columns split by thin lines: 4 on `lg`, 2 × 2 on `sm`, stacked on mobile.
      - Each has a static ~56 px isometric mini-drawing with one violet detail: pages with a check, a price tag with "≈", a block behind a striped barrier, two speech bubbles.
      - Then a white title sentence and a muted sentence. No hover or entrance animation (user choice).
    - **"How the AI handles an inquiry":** left, a teal "AI replies" badge, a two-tone heading, an outline "Get started →" (/login) and three steps.
      - The steps advance every 5 s in an endless loop (1 → 2 → 3 → 1) with a progress bar filling under the active step; the description opens smoothly.
      - Clicking jumps to a step. The cycle pauses only while off screen. Pausing on hover was removed on 2026-11-21: with the cursor resting on the block, the steps looked stuck.
      - Right, a line diagram on a faint grid: website forms → New inquiry → Your business info → Reply / Left to you.
      - Light pulses run along the paths (about 1.2 s per trip, staggered). The active step's paths and nodes glow (teal, violet for the end nodes); the rest stay dim.
    - **Reduced motion:** the headline is sharp, the line fully drawn, there are no pulses and no auto-advance (clicks still work).
  - **Header over dark sections** (2026-11-21): while a `data-header-tone="dark"` section is under the header's bottom edge, the header turns solid near-black (the dark tokens), with white text. It fades over 400 ms, instantly under reduced motion. The mobile menu stays light.
  - **Curtain into Pricing** (2026-11-21, reference-inspired):
    - Pricing is pinned below the header while the dark section's bottom edge (plain, no shadow) lifts off it over one screen of scrolling. Then the page scrolls normally.
    - The Pricing heading sharpens out of a blur as the edge passes it. The `#pricing` link lands with "Simple pricing." 75 px from the top (just under the header), fully revealed and sharp.
  - **Section links glide** (2026-11-22): header, mobile menu, hero and footer links to a section on the same page scroll smoothly instead of jumping (instant under reduced motion).
    - Same on mobile. Off under reduced motion (plain scrolling, no streaks).
  - **Footer** (16 answers, 2026-11-22; layout inspired by a reference):
    - **Look:** near-black (`landing-dark`, the same as the AI section), at the page container's width, with no frame lines and no stripes. The header stays light over it. Shared by `/`, `/privacy` and `/terms`.
    - **Top:** the tagline (`text-lg`, muted) with an outline "Get started →" (/login). A **Product** column (Features, AI replies, Pricing, FAQ) and a **Contact** column (a muted "Email" label over `hello@flowdesk.app`). The column titles are `text-xs` uppercase, letter-spaced, in `--glow-a`; the product links are `text-xs` uppercase, letter-spaced, muted, white on hover.
    - **Wordmark:** the logo mark in `--glow-a`, then "Flow" white + "desk" muted, Geist semibold, tight tracking. Exactly the container's content width at every size (`font-size: 19.09cqw`, measured; re-measure if the mark, gap, tracking or font change).
      - It comes into focus once when scrolled to: the mark first, then the word 250 ms later, from a 24 px blur and a 16 px rise.
    - **Bottom bar:** a border, then "© 2026 Flowdesk" left and "Privacy policy · Terms of service" right (stacked on mobile).
    - **Mobile:** the columns stack.
  - **Frame lines** (`lg:border-x`) run continuously from Features through the dark section, Pricing and FAQ. The FAQ keeps a `max-w-3xl` reading column inside the frame.
- **Font:** Geist, loaded only by the marketing shell. The app keeps Noto Sans.
- **Container:** `mx-auto max-w-[87rem] px-4 sm:px-6` (widened from `max-w-6xl` on 2026-11-21, so the frame lines sit near the screen edges). **Sections:** `py-20 md:py-28`. Bands alternate `bg-background` and `bg-muted/40 border-y`: the value section and the AI section are on the muted band, the rest on white.
- **Type:**
  - H1: `text-4xl sm:text-5xl md:text-6xl font-semibold tracking-tight text-balance`
  - H2: `text-3xl md:text-4xl font-semibold tracking-tight text-balance`
  - No eyebrow (small label) above section or feature titles (user decision 2026-11-21)
  - Lead: `text-lg text-muted-foreground text-pretty max-w-2xl`
- **Colour:** theme tokens only: `primary` as the accent, `muted` and `border`. No icon or label above section titles, including the AI section (user decision 2026-11-21); the violet only appears inside the AI screenshot.
- **Screenshot frame:** `rounded-xl border bg-card p-1.5` with a soft shadow; the image inside is `rounded-lg`. Just the app viewport, no fake browser chrome.
- **Cards:** shadcn `Card`, `rounded-xl`, flat. On hover: `border-foreground/15` with `transition-colors`. Icons are Remix icons in a `size-9 rounded-lg bg-primary/10 text-primary` tile.
- **Buttons:** shadcn `Button` (`default`, `outline`, `ghost`), size `lg` in the hero and pricing. Links that look like buttons use the preset's button-as-link pattern, as in the app.
- **Motion:** hover transitions and the CSS-only `.reveal` scroll fade-in, plus the landing exceptions listed under "Landing animation pass". All of it is off under `prefers-reduced-motion`.
- **Responsive:** check at 375, 768, 1024 and 1440 px. Feature rows stack on mobile (text first, then the image). Pricing cards stack. No horizontal scroll.
- **No social proof:** no made-up logos, testimonials or metrics.
