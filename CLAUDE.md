# NADI
- Before any refactor work, read `.claude/plans/refactor.md`: current phase, the owner's decisions, risks and next step.
- The project knowledge base is the Obsidian vault in `vault/` (local, gitignored). Start at `vault/00 Home.md`.
- Before any work, and whenever you don't know an answer, check the vault first.
- After any change, update the vault: the affected notes, `vault/Log/Change Log.md`, and `vault/Project/Current State.md` if the state changed.
- If a vault note disagrees with the code, the code wins; fix the note.
- This repo is public. Never commit `vault/` and never write secret values into it.
- This is Next.js 16. Read `node_modules/next/dist/docs/` before relying on an API from memory.
