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
