# Rogers: Map

The architecture snapshot: the stack in a line, the folder tree, where the data
lives, what owns what.

Read it at task pickup to find your way around. Keep it true, because a map that
lies costs more than no map.

## How you maintain this file

- **Replace the skeleton tree below with the real one during setup.** Walk the
  project root, then write what is actually there. Until you do, this file
  describes a project that does not exist.
- **Update it in the same change** that adds, moves or removes a folder, a route,
  a data store, or a major file. Never as a follow-up task: a follow-up is a
  task that does not happen.
- One line per entry: what it is, not how it works. The how lives in the code.
- Paths are relative to the repository root.
- This is a snapshot, not a plan. Nothing here describes work that has not landed.

## Stack

one Cloudflare Worker: Hono API + React/Vite SPA served as static assets · D1 + R2 · Cloudflare Access

| Setting | Value |
|---|---|
| Project root | this repository, wherever this copy of it lives |
| Runs locally at | `http://localhost:5173`, started by Rotem |
| Checks | `npm run check`: typecheck, lint, build, and a dry-run deploy |

## Tree

```text
Rogers/
├── CLAUDE.md              # entry file, read first
├── PLAN.md                # the build plan: approval-gated steps and the review log
├── index.html             # page shell; loads src/web/main.tsx
├── vite.config.ts         # React plugin + the Cloudflare plugin
├── wrangler.json          # the Worker: main, assets dir, SPA fallback, /api/* to the Worker
├── tsconfig.json          # solution file; references app / node / worker
├── tsconfig.app.json      # src/web + src/shared
├── tsconfig.worker.json   # src/api + src/shared
├── tsconfig.node.json     # build tooling
├── eslint.config.js
├── worker-configuration.d.ts   # generated; rerun npm run cf-typegen after wrangler.json changes
├── migrations/            # D1 migrations, applied local and remote; additive only
├── src/
│   ├── api/               # the Worker: projects, tabs, notes, reminders, images (upload and serve), rows, http
│   ├── web/               # the SPA
│   │   ├── pages/         # one file per address: Home, Project, Note
│   │   ├── components/    # TopBar, Logo, ProjectTile, EmojiPicker, TabStrip, NoteRow, Composer, Menu, Feedback, ImageStrip, AutoGrowTextarea, ReminderDialog, ReminderCards, Icons
│   │   ├── platform/      # api-client, session expiry, web-or-tauri shim
│   │   ├── lib/           # useApi, the read hook; autosave.ts, the one-in-flight saver; upload.ts, pictures in; reorder.ts, the shared drag helpers; emoji.ts, where an emoji's picture lives; reminders.ts, the clock that shows a due reminder and keeps the open cards; leave.ts, the work a screen finishes before a link from outside it navigates; direction.ts, the keys that push a line right or left
│   │   └── styles/        # tokens.css, the whole palette; fonts/, the Google Sans files and their licence
│   └── shared/            # types both sides import
├── public/                # served as-is: manifest.webmanifest, sw.js (offline page only), offline.html, icons/, emoji/ (OpenMoji SVGs, index.json, LICENSE.txt)
├── notes/                 # free-standing documents
├── project-os/            # the process docs, hooks installer, rotation scripts
├── .claude/               # settings.local.json with the hooks; personal, not committed
├── .tmp/                  # scratch, gitignored
├── .gitignore
└── .gitattributes
```

`desktop/` arrives with the plan step that creates it, and this
tree is updated in the same change.

## Data

Where state lives and who is allowed to write it.

| What | Where | Format | Written by |
|---|---|---|---|
| Projects, tabs and notes | D1 database `rogers-db`, bound as `env.DB` | SQLite | `src/api/*` only. No other module opens the database. |
| Images | R2 bucket `rogers-images`, bound as `env.IMAGES` | binary, keyed by uuid; a small WebP copy for lists under `thumb/<key>`, made by the browser at upload and backfilled for older pictures a few seconds after the app opens | `src/api/*` only, through the upload route and the thumb route; a note stores keys, never bytes |

## Ownership

Which area owns which files. Use this to answer "who owns this?" before changing
anything.

| Area | Files | Notes |
|---|---|---|
| Process | `CLAUDE.md`, `project-os/*` | The kit. Rules change only through the workflow's documentation routing. |
| Plan | `PLAN.md` | Rotem's approval-gated build plan; its checkboxes track progress. |
| Schema | `migrations/*.sql` | The only way the database shape changes. Additive only: a migration never drops a column or rewrites a row. |
| API | `src/api/*`, `wrangler.json` | The Worker. Every route lives under `/api`; `run_worker_first` sends those to the Worker before the assets. |
| Web | `src/web/pages/*`, `src/web/components/*`, `index.html` | The screens. Any address that is not `/api/*` returns the app shell. |
| Saving | `src/web/lib/autosave.ts` | The only code that saves a note's text and pictures. One request in flight per note, later edits coalesced, answers never written back into the editor, unsaved text parked on dispose and on pagehide, keepalive only when the page is going away. Both the composer and the note page go through it; nothing else may PATCH a note's title, body or images. A row's pin, mark and archive PATCH the note from `NoteRow.tsx`, and a move to another tab PATCHes its `tabId` from `Project.tsx`; none of them touch those three fields. |
| Reminders | `src/api/reminders.ts`, `src/web/lib/reminders.ts`, `src/web/components/ReminderDialog.tsx`, `src/web/components/ReminderCards.tsx` | A note's reminder time is set and removed by the note page through the saver, in the note's own PATCH, beside the pin. The clock in `lib/reminders.ts` is started once by `App.tsx` and is the only code that shows a notification: it claims a due reminder at the Worker first, and the claim moves it from waiting to shown without touching `updated_at`. A shown one is a card in `ReminderCards.tsx`, drawn once by `App.tsx` on every screen until closed. Both decisions of 2026-11-29. |
| Leaving | `src/web/lib/leave.ts` | The note page registers what it finishes before it is left: pictures, the save, an empty note discarded. Anything that navigates from outside a screen, a reminder card today, calls `beforeLeaving` first; a link that skips it walks past the save. |
| Platform | `src/web/platform/*` | Where the API lives, what an expired Access session looks like, and web versus Tauri. Every request goes through `api-client.ts`; no screen calls `fetch` itself. |
| Look | `src/web/styles/tokens.css`, `src/web/index.css`, `src/web/styles/fonts/` | The palette and the base sheet. A raw hex anywhere else is a bug. The fonts are served by Rogers itself, never from Google; `OFL.txt` and `TRADEMARKS.txt` must stay beside them, since shipping the licence is the condition for using the typeface. |
| Shared | `src/shared/*` | Types both sides import. One definition only; never a second copy under api or web. |
| Emoji | `public/emoji/*`, `src/web/components/EmojiPicker.tsx` | 2,400 OpenMoji 15.1.0 colour SVGs, copied unchanged and named by lowercase code points, plus `index.json` for the picker's search. A project stores only the code. `LICENSE.txt` must stay beside them: CC BY-SA 4.0 asks for the credit. |
