# USMLE Planner — Claude Code setup

Next.js 14 + Tailwind + Supabase app. These tools are installed in this repo; use them without asking the user to find or install them.

## Skills (`.claude/skills/`)
- **impeccable** — main design skill for any UI design, redesign, critique, audit or polish work (`/impeccable ...`). Its hooks in `.claude/settings.json` check UI edits automatically.
- **Emil Kowalski's skills** — `emil-design-eng` (core taste and animation rules), `animate`, `review-animations`, `improve-animations`, `find-animation-opportunities`, `choreograph`, `gestures`, `fix-layout-shift`, `break-ui`, `interrupt-ui`, `pick-ui-library`, `prototype`, `learn-taste`, `apple-design`, `animation-performance`, `animation-vocabulary`, `remove-animations`, `ask-emil`, `ask-sonner`, `mobile-native`, `animate-expo`, `write-swift`.
- For motion work, build with `animate` and check with `review-animations`.

## MCP servers (`.mcp.json`)
- **shadcn** — browse and add shadcn/ui components.
- **magic-21st** (21st.dev Magic) — generate UI components. Needs `TWENTYFIRST_API_KEY` set in the environment.
- **posthog** — product analytics (signs in with OAuth on first use).

## Python audio libraries
`librosa` and `whisperx` install automatically in the background at session start (`scripts/setup-media.sh`, log at `/tmp/setup-media.log`). If an import fails, wait for that log to say "done", or run the script directly.
