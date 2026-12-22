# Rogers: Decisions

Why non-obvious choices were made.

`project-os/History.md` records **what** changed. This file records **why** a direction was
chosen, so nobody re-argues it in six months and nobody quietly undoes it.

## How you maintain this file

- Add an entry when a choice was non-obvious and a reasonable person would have
  picked differently. Routine work needs no entry.
- **Append only.** Never rewrite or delete a past entry, even a wrong one. The
  wrong ones are the record of what this project already tried.
- **A changed decision is superseded, not edited.** Write a new entry naming the
  one it replaces, and italicize the old line in the Index so nobody follows a
  rule that has moved.
- **This file rotates, the way History does.** `project-os/Archive-old-rows.mjs` (or its `.ps1` twin)
  keeps the newest 25 entries live at `Go commit` and moves older ones into
  `Decisions-archive.md`, under its own `## Archived decisions` heading. Never
  move an entry there by hand: the script creates the archive the first time
  it is needed. Those entries still BIND the project; they only aged out of the
  live read, so treat one exactly as if it were still here. The Index keeps its
  line for every one of them, so nothing becomes invisible. An archived entry
  still binds; if its Index line is in italics, only the part that line names
  as replaced no longer holds. The `## Archived decisions` heading in the
  archive says so.
- Every new entry also gets a line in the Index, in the same change. The Index is
  the part people read; an entry missing from it is an entry nobody opens.
- Use the required format below. All four parts, every time: an entry without
  Consequences is a note, not a decision.
- Write it so a stranger can follow it without the conversation that produced it.

## Required format

```md
## YYYY-MM-DD · Decision title

### Context
What problem or constraint forced a choice.

### Options
1. Option one.
2. Option two.
3. Option three.

### Decision
What was chosen, and by whom.

### Consequences
What this enables, what it costs, what future work must not break, and what
would make it worth revisiting.
```

## Index

Every decision below, oldest first. Read this list; open only the entries your
task touches. A line in _italics_ means part of that entry no longer holds.

- 2026-09-04 · Plan v1 decisions live in PLAN.md until code exists
- 2026-09-04 · One nullable pinned_at column carries both the pin and the pinned order
- 2026-09-04 · The API speaks its own shape, not the table shape
- 2026-09-04 · Project order is a nullable position column, written for the whole list at once
- 2026-09-04 · A dragged note order is per section, and an undragged note sorts first
- 2026-09-05 · Rogers lives on rogers.rotem-e.com, not on workers.dev
- 2026-09-05 · Undo is the note's own stack, with pictures in it, not the browser's
- 2026-09-06 · Main is not a row, and a removed tab's notes fall back to Main
- 2026-09-06 · Main's name lives on the project, and tab undo replays actions
- 2026-09-07 · Lists are remembered across screens, the note editor never is
- 2026-09-08 · A checklist is the tab's switch, and the mark is the note's own
- 2026-09-07 · The remembered lists live in local storage, by the owner's call
- 2026-09-08 · Coming back to a project restores its place, from a page-lifetime map
- 2026-09-08 · Tabs are dragged into order, and Main is not one of them
- 2026-09-16 · A draft that could not become a note stays open, and keepalive is for pagehide only
- 2026-09-23 · Archive takes a tab's notes with it, stamped with the tab's own time
- 2026-10-20 · A note moves by being dropped on a tab, and undo writes back the exact tab it named
- 2026-10-22 · A project's emoji is an OpenMoji code point, served by Rogers itself
- _2026-11-29 · A reminder is shown by an open Rogers window, which claims it first_ (a window that may not notify, and the refusal to save there: replaced by the entry below)
- 2026-11-29 · A shown reminder stays as a card in every window until it is closed
- _2026-12-22 · A line's direction is an invisible mark in the text, turned with Ctrl+Alt and Ctrl+Shift_ (the keys only: replaced by the entry below)
- 2026-12-23 · The side of Ctrl+Shift is the side the line goes to

---

## 2026-09-04 — Plan v1 decisions live in PLAN.md until code exists

### Context

Rogers was planned before ProjectOS was installed. `PLAN.md` section 12 already
holds the verdicts of three external reviews: Tauri deferred to V1.1, no TanStack
Query, no project position column, Rive rejected, autosave serialized per note, no
real data before Access is verified.

### Options

1. Copy every verdict into this file now.
2. Leave them in `PLAN.md`, point here, and start this file at the first decision
   made after the install.
3. Move `PLAN.md` into `project-os/`.

### Decision

Option 2, taken by the assistant during the install. Where `PLAN.md` itself lives
is Rotem's call, raised in the install report under Clashes.

### Consequences

`PLAN.md` stays the one place for the build plan and its review log. A decision
that changes a `PLAN.md` verdict gets an entry here and one line in `PLAN.md`
section 12 pointing at it, so the two never disagree. Revisit when the plan is
done and `PLAN.md` retires to `notes/`.

---

## 2026-09-04 - One nullable pinned_at column carries both the pin and the pinned order

### Context

The project page shows pinned notes first, in the order they were pinned, then
everything else newest first, in one list. The schema had to carry three facts:
whether a note is pinned, when it was pinned, and where it sits in the list.

### Options

1. A boolean `pinned` column, plus a separate column for the pinned order.
2. A nullable `pinned_at` timestamp, null meaning not pinned.
3. A `position` column maintained by hand across both sections.

### Decision

Option 2, taken by the assistant while writing the first migration.

### Consequences

One column answers all three questions, and the list needs one query with no
CASE expression and no second fetch: `ORDER BY pinned_at DESC, created_at DESC`.
SQLite sorts nulls last under DESC, so unpinned notes fall below pinned ones by
themselves. Proven on the local database: pinned newest first, then unpinned
newest first, archived excluded, and the query planner uses `notes_by_project`
with no separate sort step.

What future work must not break: pinning is a timestamp write, never a boolean,
and unpinning writes null rather than a flag. Anything that starts storing a
manual order for notes has to revisit this, because a `position` column would
then compete with `pinned_at` for the same job. Revisit if drag to reorder is
ever wanted inside a section.

---

## 2026-09-04 - The API speaks its own shape, not the table shape

### Context

The shared types define what the Worker sends and the app receives. The easy
route is to send table rows straight out, which needs no mapping code at all.

### Options

1. Send rows as they are: snake_case, `archived_at` included, `images` as the
   stored JSON string.
2. Define a separate wire shape and map row to wire inside the Worker.

### Decision

Option 2, taken by the assistant while writing the shared types.

### Consequences

Three things follow. `archived_at` never appears in a response type, so an
archived note cannot reach a screen by accident, which protects the invariant
that a delete is recoverable and invisible rather than merely hidden by a
filter someone might forget. `images` is a real array on the wire and a JSON
string in the column, parsed in one place. And reading reports state,
`pinnedAt`, while writing expresses intent, `pinned` as a boolean, so no
redundant flag can drift away from the column that orders the list.

The cost is a mapping function per table, in the Worker. Future work must not
bypass it: a route that answers with a raw row would leak `archived_at` and
hand the app a JSON string where it expects an array. A check that reads the
columns and the types and compares them ran clean at this step and can be run
again whenever the schema moves.

---

## 2026-09-04 - Project order is a nullable position column, written for the whole list at once

### Context

Home shows projects in creation order. Rotem asked to drag them into an order of
his own, with no grip icon on the tile. `PLAN.md` had already anticipated this
and left it out of V1: "no position column in V1, one migration away if wanted."
Two questions had to be answered: how the order is stored without rewriting rows
that already exist, and what the browser sends when a tile is dropped.

### Options

1. Backfill a position for every existing project in the migration, so the
   column is never null.
2. Add a nullable position, leave every existing row untouched, and sort
   unpositioned projects after positioned ones, still by creation date.
3. Store a fractional position and write only the row that moved.

### Decision

Option 2 for the column, taken by the assistant. The migration adds
`position INTEGER` with no default, so no existing row is rewritten, which is
the additive-migration invariant in `CLAUDE.md` rule 11. The list sorts
`position IS NULL, position ASC, created_at ASC`, so a database nobody has
reordered keeps exactly the order it had, and a project created after a reorder
lands at the end where a new tile has always appeared.

For the write, the browser sends the whole ordered list of ids to
`PUT /api/projects/order` and the Worker writes a position to every one of them
in a single D1 batch. Option 3 was rejected: a fractional position is one write
instead of a handful, but it drifts, needs a rebalance nobody remembers to
write, and buys nothing at this size.

### Consequences

The order on screen and the order in the database are one fact rather than two
that have to agree, and a connection lost halfway cannot leave half of each,
because the batch is atomic. The cost is a write per project on every drop,
which is nothing at a few dozen projects and would need revisiting at a few
hundred. The list query now depends on the column, so **the migration must reach
a database before code that reads it does**: applying it to the live database is
a prerequisite of the next deploy, not a follow-up.

---

## 2026-09-04 - A dragged note order is per section, and an undragged note sorts first

### Context

Rotem asked for the same drag reordering inside a project that Home had just
got. A project list is not a grid of tiles: it is split into PINNED and the
rest, the order inside each is different, and the composer sits above it so new
notes arrive at the top. Two behaviours already existed and could not change: a
new note appears first, and pinning a note puts it at the top of Pinned.

### Options

1. One order across the whole page, so a row dragged from one section into the
   other is pinned or unpinned by the drop.
2. One order per section, with a drag that crosses the line simply refused.
3. No manual order in the pinned section at all.

### Decision

Option 2, taken by the assistant. Each section sends only its own ids to
`PUT /api/projects/:projectId/notes/order`, and the two sections keep separate
drag state on the page, which is what makes a cross-section drop impossible
rather than merely discouraged: the section being dragged into never learns a
drag is running, so it never becomes a drop target.

Two supporting choices came with it. A note with no position sorts FIRST inside
its section, the opposite of the projects grid, so a new note keeps arriving at
the top under the composer even after the rows below have been arranged.
And pinning or unpinning clears the note's position, so pinning still puts a
note at the top of Pinned instead of dropping it wherever its old number
happened to land among the pinned rows.

### Consequences

Changing a note's section stays the pin button's job, which is one obvious
control rather than two ways to do the same thing. The cost is the one behaviour
that does shift: a note that is unpinned comes back at the TOP of the list
rather than in its creation slot, because clearing its position is what puts it
back among the undragged. Revisit if Rotem wants a drop across the line to pin,
which would mean the drag has to write the pinned state as well as the order.

## 2026-09-05 - Rogers lives on rogers.rotem-e.com, not on workers.dev

### Context

Rotem's iPhone on 4G could not open rogers.rotem914.workers.dev: a white page
and a progress bar frozen near the start, in Chrome, in Incognito, and in
Safari. Cloudflare's own login host loaded fine on the same phone, and so did
everything else, but Cloudflare's demo page on workers.dev hung the same way.
Some mobile carriers drop the whole workers.dev domain family because of the
abuse it hosts; nothing in Rogers can change what a carrier drops.

### Options

1. A domain of Rotem's own in front of the Worker, with the login extended to it.
2. Keep workers.dev and accept that the phone only works on other networks.
3. A different temporary domain family, such as pages.dev, by moving the hosting.

### Decision

Option 1, chosen by Rotem: the Worker gets `rogers.rotem-e.com` as a custom
domain under his existing rotem-e.com zone, and the Access application covers
the new hostname first, so the new address is never public for a moment.

### Consequences

The phone can reach Rogers on any network, and the address is his, not
Cloudflare's. Wrangler disables the workers.dev address the moment a route is
declared, so the old bookmark goes dark unless `workers_dev: true` is added
back; that is an open verdict, not a decision. Every future deploy carries the
custom domain, and the Access application must keep the hostname or the notes
become public. Revisit only if the domain itself moves.

---
## 2026-09-05 - Undo is the note's own stack, with pictures in it, not the browser's

### Context

Rotem asked for undo and redo covering text and pictures. A textarea already
undoes its own typing, but that stack is per field, knows nothing about a
removed picture, and vanishes the moment React sets the field's value from
outside, which is what restoring a picture or a parked draft does.

### Options

1. Leave text to the browser and add a separate undo for pictures only.
2. One stack per open editor, owned by the app: title, body and pictures as
   one history, Ctrl+Z taken over from the browser.
3. A full document model with selection tracking, as an editor library would.

### Decision

Option 2. `src/web/lib/undo.ts` keeps snapshots of title, body and images; a
run of typing in one field within a second folds into one step, a picture is
always its own step. Undo and redo go through the same `change()` as typing,
so they queue a save like any edit. The shortcut keys on `event.code`, so a
Hebrew layout works, with the key name as fallback. Parking and the composer's
reset start the stack over, since neither is an edit the person made.

### Consequences

One Ctrl+Z means the same thing everywhere in a note, pictures included, and
an undone edit can never be lost because it is saved like typing. The cost is
that the browser's own undo is gone in these fields, and the caret lands at
the end of a field after an undo rather than where the change was; option 3
is what fixes that, and it was not worth its weight for a notes app. There is
no on-screen control yet, so on the phone the feature does not exist until
buttons are added.

---
## 2026-09-06 - Main is not a row, and a removed tab's notes fall back to Main

### Context

Rotem asked for tabs on the project page, each with its own list of notes:
nothing until a plus is clicked, then the existing list becomes "Main" and
"New tab" appears beside it, with a way to remove a tab. Two questions had to
be answered: what Main is in the database, and where a removed tab's notes go,
under the invariant that a notes app never loses a note.

### Options

1. Main is a real tab row, created with every project and backfilled for the
   existing ones, and every note gets a tab id.
2. Main is the absence of a tab: a null tab id, no row, and a project with no
   tab rows shows no strip at all.
3. On remove, move the tab's notes to Main by writing their tab id to null.
4. On remove, archive the tab and leave its notes pointing at it; the list
   query treats a note in no live tab as Main.
5. On remove, archive the notes with the tab, the way archiving a project
   hides its notes.

### Decision

Options 2 and 4, taken by the assistant. Main is null, so the migration
touches no row and a project with no tabs reads exactly as it did before.
Removing a tab writes one timestamp to the tab row; Main's query is "every
note in no live tab", so the notes reappear there at once, and clearing the
tab's archived_at brings the tab back with every note still in it.

### Consequences

A note is never hidden by removing a tab, and a mis-click costs one row write
that is fully reversible. Main cannot be removed or renamed, because it is not
a thing in the database. The cost is a subquery in Main's list and one extra
round trip on the project page, since the notes wait for the tabs so a tab's
address never flashes Main's list first. Option 5 was rejected because a tab
is a grouping, not content, and archiving content behind a grouping's remove
button is how a notes app eats notes. Revisit if tabs get their own restore
screen, or if moving notes between tabs arrives, which would make option 3 a
real choice.

---
## 2026-09-06 - Main's name lives on the project, and tab undo replays actions

### Context

Two questions came out of the same sitting. Rotem asked to rename the first
tab, which the entry above had deliberately left without a row of its own. He
also asked for undo and redo over adding, removing and renaming a tab, in a
project whose only undo so far was the note editor's stack of snapshots.

### Options

For the name:

1. Give Main a real tab row, created when the first tab is added, and write
   that id onto every note that had none.
2. Keep Main as the absence of a tab and store its name on the project, in one
   nullable column, null reading as "Main".

For the undo:

3. Reuse the note's `UndoStack` by snapshotting the whole tab list and
   replacing it on undo.
4. Keep the actions themselves, and undo one by asking the Worker to do its
   opposite.

### Decision

Options 2 and 4, taken by the assistant.

`migrations/0005_main_tab_name.sql` adds `main_tab_name` to projects: additive,
nullable, no row rewritten, and Main stays exactly what it was, the notes in no
live tab. Option 1 was rejected because it would rewrite every existing note
row to say what is already true, which is the one thing migrations here may not
do.

`TabHistory` in `src/web/lib/undo.ts` keeps a list of `add`, `remove` and
`rename` actions. Undoing an add archives the tab, undoing a remove restores it,
and undoing a rename sends the old name. Restoring needed a way back that did
not exist, so the tab route learned `archived: false`; because removing never
touched a note, clearing that one timestamp brings the tab back with every note
still in it. A step leaves the history only once the Worker agreed, so a failed
undo can simply be pressed again.

### Consequences

Renaming Main is a project edit, not a tab edit, so anything that later lists
tabs must remember that the first one is not among them. A snapshot undo
(option 3) would have had to invent ids to recreate removed tabs, and could not
have restored their notes at all; replaying actions costs one request per step
instead.

Two limits are worth knowing. Ctrl+Z on the project page steps through tabs
whenever the keystroke is not inside a field, so with the composer open and
focus off its fields, both stacks hear the same press. And the history lives in
the page, so leaving the project and coming back starts it empty, while the
changes themselves are already saved.

## 2026-09-07 - Lists are remembered across screens, the note editor never is

### Context

Rotem saw the project page assemble itself in steps on the way back from a
note: "Take a note" first, the rows a beat later. Two causes. Every screen is
unmounted on navigation and starts from nothing, so a list it showed a second
ago costs a full round trip again. And the notes waited for the tabs answer
before they were even asked for, so Main's list was always two round trips out.

### Options

1. A query library with a cache, which PLAN.md had already rejected for size.
2. Keep the last answer per address in the read hook, show it at once, and
   fetch the fresh copy behind it, for every read including the note.
3. The same, but opt-in per read, with the note page left out.
4. Prefetch a project's lists while the tile is hovered.

### Decision

Option 3, taken by the assistant. `useApi` grew a `remember` flag; the three
list reads opt in, the single-note read does not.

The note is left out on purpose. The editor seeds itself from the first answer
it gets and never from a later one, which is how a save response can never
overwrite newer text. A remembered note would be seeded from a stale copy, the
fresh copy would be ignored, and the next keystroke would save the stale text
over the newer one: the exact loss invariant one forbids. So the editor keeps
paying its round trip.

The waterfall fix rides along: when the address names no tab, the list is Main
whatever the tabs say, so it is fetched beside them instead of after them.

### Consequences

A list can show a preview or a note count that is up to one round trip old,
roughly a tenth of a second in the dev app, before the fresh answer replaces
it. That is the price of the instant paint, and it is a preview, never the
text being edited. Anything that later reads what it edits must not opt in.
Option 4 would make a first visit instant too and is still open.

## 2026-09-07 - The remembered lists live in local storage, by the owner's call

### Context

The remembered lists first went into session storage, which dies with the tab.
Rotem asked for everything that saves a load, and a new tab or a restarted
browser still paid one round trip.

### Options

1. Session storage: a reload paints at once, a new tab does not, and nothing
   about a private note outlives the window it was read in.
2. Local storage: every tab and every restart paint at once, and the note
   titles and previews stay on the machine until Rogers overwrites them,
   logged out or not.

### Decision

Option 2, Rotem's, on 2026-09-07, after the cost was laid out in plain words.
Rogers is his own machine's app; the speed is worth more than the exposure of
previews to someone at his unlocked computer.

### Consequences

The full note is still never stored, so the editor always starts from the
server. If Rogers is ever used on a shared machine, this is the entry to
revisit: one word in `useApi.ts` moves it back. Logging out does not clear
the copy; a "clear on logout" would need a logout the app does not have.

## 2026-09-08 - Coming back to a project restores its place, from a page-lifetime map

### Context

Opening a note and pressing back is a fresh arrival at the project's address,
not a step back through history, so the list started at the top again. The note
page rejects history-based back on purpose: a note opened from a link has no
history to step through.

### Options

1. Step back through history when there is history, and navigate to the address
   otherwise.
2. Remember the offset per address, for every arrival at that address.
3. Remember it only for the trip to a note, and forget it the moment the page
   is left for Home.
4. Any of the above, persisted in storage, so a reload lands where it was too.

### Decision

Option 3, Rotem's, on 2026-09-08, after option 2 put him mid-list when he
opened a project from Home.

The page cannot be told where a visit came from, so it is told where each visit
GOES instead: the address bar has already moved by the time the page is taken
down, so leaving for a note keeps the offset and leaving for anything else
drops it.

### Consequences

Every way back from a note lands in place, the arrow, Escape and the browser's
own back button, because what is remembered hangs off the address rather than
off the way the address was reached. Opening a project from Home always starts
at the top. A reload starts at the top too, which option 4 would change in two
lines. Nothing is written to storage, so no note text leaves memory. The one
thing a future change must not break: the departure is judged by the address
bar, so a new screen between the list and a note would have to be named there.

---

## 2026-09-08 — Tabs are dragged into order, and Main is not one of them

### Context
Rotem asked to drag the tabs on a project page into the order he wants. Every
tab except the first is a row in the `tabs` table, so it has somewhere to keep a
place. Main is not a row at all: it is the notes that are in no live tab, and
only its NAME lives on the project. So the strip on screen is one list, and the
data behind it is a list plus a special case.

### Options
1. Reorder the real tabs only. Main stays the first chip and is not draggable.
2. Give the project a `main_tab_position` column, send Main through the order
   route as a null or a magic id, and let it move like the others.
3. Turn Main into a real row for every project, backfilled by a migration, so
   the special case disappears and everything reorders uniformly.

### Decision
Option 1, mine, and it is the smallest change that answers the ask. One nullable
`position` on `tabs`, a `PUT .../tabs/order` that writes the whole list in one
batch, and a strip that rearranges under the mouse the way Home's tiles already
do. Main is not draggable and nothing can be dropped in front of it.

Option 3 is the honest fix and was rejected as far too large for the request: it
rewrites what "Main" means across the notes query, the removal fallback, undo
and every address that carries no `?tab=`, and it contradicts the 2026-09-06
decision that Main is not a row.

### Consequences
The order is per project, saved, and it follows Rotem to every device. A tab
made later lands at the end, because null sorts last, which keeps the new tab
beside the plus that made it. Existing tabs, which all carry null, keep exactly
the creation order they had.

What it costs: the first chip cannot move. If Rotem wants Main movable, that is
option 2 and it needs a column on `projects` plus a way to name Main inside an
order that is otherwise a list of tab ids.

Reordering is pointer-only, the same as Home's tiles and the note rows, so this
adds a third place a keyboard cannot reach. Worth revisiting for all three at
once, never for this one alone.

The deploy rule this inherits: the remote migration runs before the Worker
ships, or the tabs list answers 500 for every project, since the list query now
names a column the live database does not have yet.

## 2026-09-08 — A checklist is the tab's switch, and the mark is the note's own

### Context
Rotem asked for "Add checklist" on a tab's right-click menu: every row in that
tab then draws a checkbox, and clicking one marks it and saves it. The mark has
no other job. That leaves one real question, because two different things have
to be stored: the switch that turns the boxes on, and the mark on each row.

### Options
1. Both on the tab: the switch, and a list of the ids that are marked.
2. The switch on the tab, the mark on the note.
3. Neither stored on the server; keep both in the browser's own storage.

### Decision
Option 2. `tabs.checklist` is the switch, `notes.checked` is the mark, both
nullable columns added by `migrations/0007_checklist.sql`.

### Consequences
A note carries its own mark, so a note that moves between tabs keeps it, and
turning the switch off and on again finds every mark exactly where it was
rather than wiping the lot. Nothing has to keep a list of ids in step with the
notes that exist, which is the way option 1 goes wrong the first time a note is
archived. Main has no row of its own, so it cannot hold the switch and can
never have a checklist; that is the same limit that already stops Main being
renamed on the server or removed. The marks are on the server, so they are the
same on the phone and on the desktop, which option 3 could not do.

What this costs: the note wire shape gained a field, which means the lists
remembered in the browser's storage had to be versioned up, and every list is
fetched once more than it would have been on the first load after this ships.

What must not break: the mark is only ever written on its own. It must never
join a save that carries the title, the body or the pictures, or it becomes one
more way for a note's text to be overwritten by an older answer.

Worth revisiting if the mark ever has to DO something, hide a row, cross it
out, or sort it to the bottom. All three are list behaviour, and the moment one
of them lands the row order stops being the only thing that decides what is on
screen.

---

## 2026-09-16 — A draft that could not become a note stays open, and keepalive is for pagehide only

### Context
The 2026-09-16 code review found the composer discarding typed text on any
click outside once its create request had failed, and every flush of a note
going out keepalive, which the fetch spec caps at 64 KiB, so a long note failed
on blur and on the back arrow. Both sit on invariant one.

### Options
1. Park the failed draft in session storage on close and let it go from the screen.
2. Keep the composer open, red, and retry the create on every attempt to close.
3. Keep keepalive on every flush and cap notes at 64 KB.
4. keepalive only on pagehide, and only under the cap; park on pagehide as well.

### Decision
Options 2 and 4, Rotem's "FIX ALL" on the review. A draft with text and no
note on the server never leaves the screen until the note exists; a parked
draft that nobody knows to look for is a note lost more slowly. keepalive is
reserved for the one moment the page is really going away, and the pagehide
handler parks first, so a reload restores the text whether or not the request
made it.

### Consequences
The composer can refuse to close: with the Worker unreachable it stays open
with "Could not save" and every word in place, and closes the moment a create
goes through. A pagehide parks text that the request may also have saved, so
the next open of that note re-queues text the server already has; harmless,
because it is the newest text by construction. What must not break: no flush
other than pagehide may set keepalive, and the park on pagehide must run before
the flush. Worth revisiting if a browser ever drops the 64 KiB cap, or if the
composer gains a way to park a draft that a later visit is guaranteed to pick up.

---

## 2026-09-23 - Archive takes a tab's notes with it, stamped with the tab's own time

### Context
Rotem asked to archive a tab with everything in it, kept and never deleted.
A tab could only be removed, which archives the tab row and lets its notes
fall into Main; the 2026-09-06 entry rejected archiving the notes behind that
button. He chose to keep Remove as it is and add Archive beside it, with no
Archive screen, the same as archived notes and projects today.

### Options
1. A flag on the tab row that hides its notes while the tab is archived: a
   migration, plus Main's list, Home's note count and a note's own address
   each learning to read the flag.
2. Archive the tab's live notes in the same write, with the tab's exact
   timestamp, and have a restore clear the notes carrying that timestamp.
3. Replace Remove with Archive.

### Decision
Option 2, taken by the assistant; keeping both items and having no screen are
Rotem's calls. `DELETE /api/projects/:id/tabs/:tab?notes=archive` archives the
tab and its live notes in one batch with one timestamp. `archived: false` on
the tab clears its stamp and, in the same batch, every note of that tab with
the same stamp. No schema change, and every place that already hides an
archived note hides these without being touched.

### Consequences
The timestamp is the link between a tab and the notes it took along. A note
archived on its own before keeps its older stamp and stays archived when the
tab comes back. A removed tab carries no such notes, so restoring it changes
no note. What must not break: nothing else may write a tab's archive stamp
onto notes, and a bulk archive of notes must never reuse one. Ctrl+Z on the
page is the only way back from the screen; after leaving the page, a restore
is a database edit on request. Revisit when an Archive screen arrives, which
would list these notes as ordinary archived notes unless it groups them by
their tab's stamp.

---

## 2026-10-20 · A note moves by being dropped on a tab, and undo writes back the exact tab it named

### Context
Rotem asked to move notes between tabs. The 2026-09-06 entry on Main had named
this as the moment to revisit writing a note's tab id. Two questions were his:
how a note moves, and whether Ctrl+Z takes a move back. Three were left to the
assistant: where a moved note lands, what undo writes back for a note that sits
in Main while still naming a removed tab, and what undo does when the moved
note was archived since.

### Options
1. A Move to item on the row's right-click, listing the other tabs.
2. Dragging the row onto a tab chip in the strip.
3. Both.
4. Undo writes back the tab the page had open, null for Main.
5. Undo writes back the tab id the note itself carried, removed or not, so the
   list rows carry it and the PATCH accepts any tab of the note's project.
6. A failed undo of a move always stays on the stack, like every other step.
7. A move whose note answers 404 is stepped over, the toast still shown.

### Decision
Option 2, Rotem's call on 2026-10-20, knowing it is mouse only. Ctrl+Z takes a
move back, also his call, through the same `TabHistory` as the tab actions, so
Ctrl+Z right after a move never undoes the tab action before it instead.

Options 5 and 7, taken by the assistant. Option 4 was rejected because a note
in Main can still name a removed tab: writing null there would leave it behind
in Main when that tab is brought back. Option 6 was rejected because a note
archived from its own row is gone for good, and its step would fail on every
press and keep every earlier step out of reach.

A move drops the note's hand-dragged place and keeps its pin, the same rule a
pin crossing between sections already follows.

### Consequences
A moved note lands among the never-dragged notes of its new list, by its date,
not always on top, and undo puts it back the same way, not in the exact slot it
held. The keyboard has no way to move a note. A note may now name a removed
tab through the API, which shows it in Main, never nowhere. Revisit if Rotem
wants a moved note on top, which means writing positions for the whole target
section, or if a keyboard path is needed, which is option 1.

## 2026-10-22 · A project's emoji is an OpenMoji code point, served by Rogers itself

### Context
Rotem asked for a 32 by 32 emoji left of each project's name. A typed emoji
character is drawn by each device's own font, so Windows and the iPhone would
show two different drawings. He wanted one look everywhere, from a library he
could approve.

### Options
1. The device's own emoji: no files, a different drawing on every device.
2. Microsoft Fluent 3D: Rotem's first pick, MIT, 1,285 emoji at 256px.
3. OpenMoji: the library Rotem then linked, CC BY-SA 4.0, colour SVGs.
4. Any set loaded from a CDN instead of from Rogers.

### Decision
Option 3, by Rotem, replacing his pick of option 2 before any Fluent file was
fetched. The colour SVGs of OpenMoji 15.1.0 are copied unchanged into
`public/emoji`, named by lowercase code points, with every emoji except the
1,875 skin-tone variants and the 9 bare components: 2,400, the OpenMoji extras
included. A project stores only the code, `1f4dd`, in a nullable column. The
pictures come from Rogers, as the fonts do, so the tile never depends on an
outside host. Rotem's other calls: the whole library with search, nothing when
no emoji is picked, always on the left, 12px from the name.

### Consequences
The repository carries about 12 MB of SVG, and the Worker serves 2,400 more
static files. The CC BY-SA credit lives in `public/emoji/LICENSE.txt`; no credit
line shows in the app. Storing code points, not file names, means another set
named the same way could replace this one without touching a row. Skin tones
can come back by adding the variants to the index. A long Hebrew name wraps and
keeps to the right, so its first line can sit apart from an emoji on the left.
Revisit if Rotem wants the credit on screen, skin tones, or a lighter set.

## 2026-11-29 · A reminder is shown by an open Rogers window, which claims it first

### Context
Rotem asked for a reminder on a note: a calendar button on the note page, a
small window asking for a date and a time, and a Windows notification showing
the note's title. He ruled out the heavy route himself: keep it simple, he
makes sure Rogers is open.

### Options
1. Push from the Worker: fires with Rogers closed, needs a push subscription,
   keys, a scheduled job and a service worker that handles it.
2. A Tauri shell with native notifications: the desktop track, not built.
3. The open window shows it: the browser's own notification, which Windows
   draws as its own toast for the installed app and for a plain tab alike.

### Decision
Option 3, on Rotem's "keep it simple". The time is one nullable column on the
note, `remind_at`, set and removed through the note's own PATCH and the note's
own saver. Every open window keeps the list of waiting reminders and a timer
on the nearest. Showing one is a claim: the window asks the Worker to clear
the reminder at the exact time it knows, and only the window told `fired`
shows it, with the note's words as the Worker has them at that moment.
Calls made by the assistant inside that, each small: a reminder that came due
with every window closed is shown late on the next open, not dropped; a note
with no title shows its first line; a window that may not notify claims
nothing, and the small window refuses to save there and says why; the time is
entered and shown in the computer's own clock and stored in UTC.

### Consequences
Nothing fires while Rogers is closed, and nothing fires while the monthly
login has lapsed, until he signs in again. Two open windows show one
notification between them, and a reload cannot show one twice. A window left
hidden for long can be late, at worst about a minute, since a browser slows
the timers of a hidden page; the half-minute watch catches a computer that
slept through its timer. The claim does not touch `updated_at`:
a reminder going off is not an edit. Clicking the notification does only what
the browser does by default. Phones take the service worker fallback in
`lib/reminders.ts`, which nobody has run on a phone. Revisit with option 1 if
reminders must arrive with Rogers closed.

## 2026-11-29 · A shown reminder stays as a card in every window until it is closed

### Context
Rotem asked for notifications inside Rogers as well: small cards that slide in
from the right on whatever screen is open, stacked one above the other, staying
until he closes them. The earlier decision of the same day made a reminder
something the operating system shows once and forgets.

### Options
1. Cards kept in the window's memory: a reload clears them.
2. Cards kept in the browser's storage: they survive a reload in that browser
   and no other browser or device ever sees them.
3. Cards saved with the note, in a second nullable column: every window draws
   them from the Worker, and one close closes them everywhere.

### Decision
Option 3, by Rotem, with two more of his calls from the same question panel: a
click on a card opens its note, and a browser that blocks notifications can
still save a reminder. A reminder is now in exactly one of two places, waiting
in `remind_at` or shown in `reminded_at`, and one statement moves it across.

This replaces one part of "A reminder is shown by an open Rogers window, which
claims it first": a window that may not notify no longer claims nothing, and
the reminder window no longer refuses to save there. Any window claims, since
the card needs no permission; one that cannot draw the system's notification
waits three seconds first, so a window that can gets there before it.

Calls made by the assistant inside that: the stack sits in the bottom right
corner, since he named the right side only, with the newest lowest; a note has
one card, its latest showing; a card already up when a window opens does not
slide in; a close takes effect at once and the card returns if the close never
reached the Worker; the stack sits under the error toast.

### Consequences
A card is a link out of whatever screen is open, the note editor included, the
first such link the editor ever had. So it leaves through `lib/leave.ts`, which
runs the same work as the back arrow, and the note page refuses to draw one
note's answer under another note's address. Any later link drawn outside the
screens must call `beforeLeaving` too. A card closed in one window leaves
another on that window's next read, at once when it comes back into view and
within five minutes otherwise. The cards cover the bottom right of every
screen, the new-project tile on Home among it, and the error toast overlaps the
lowest card on a mid-width window. In a browser that blocks notifications a
card arrives three seconds after its time. Revisit the corner if the cards get
in the way, and option 1 of the earlier decision if reminders must arrive with
Rogers closed.

## 2026-12-22 · A line's direction is an invisible mark in the text, turned with Ctrl+Alt and Ctrl+Shift

### Context
A line in a note takes its side from its first letter. Rotem wanted to overrule
that from the keyboard, for the line he stands on or for several selected. A
note's body is plain text, with nowhere to keep a setting per line.

### Options
1. An invisible direction mark at the start of the line, inside the text.
2. A new column holding a side per line, kept in step with every edit.
3. One side for the whole note.

And for the keys: Alt+Shift and Ctrl+Shift on selected text only, his answer of
2026-12-09, or Ctrl+Alt and Ctrl+Shift on the caret's line too, his words of
2026-12-22.

### Decision
Option 1, by the assistant: the mark is text, so the one saver, the undo and the
list carry it with no schema change. Ctrl+Alt is right and Ctrl+Shift is left,
on the caret's line or every selected one. Rotem named the two pairs; which one
is right was read from his mapping of 2026-12-09, where Ctrl+Shift was left.
Alt+Shift was dropped: Windows switches the keyboard language with it, so once
the caret alone counts, every switch would throw the line across.

### Consequences
A note copied out of Rogers carries its marks along, unseen. Backspace at the
start of a turned line removes the mark first. Anything that asks whether a
title or a body is empty uses `blank` from `lib/direction.ts`, never `trim`,
or a note holding only a mark would never be discarded. A search added later
has to ignore the marks. Revisit if notes ever hold rich text, where a side
belongs to the paragraph itself.

## 2026-12-23 · The side of Ctrl+Shift is the side the line goes to

### Context
The decision of 2026-12-22 put right on Ctrl+Alt and left on Ctrl+Shift. Rotem
rejected it on sight: most programs already have a pair for this, and he wants
that one.

### Options
1. Ctrl+Alt for right, Ctrl+Shift for left, as built the day before.
2. The Windows pair: right Ctrl+Shift for right, left Ctrl+Shift for left.
3. The same, but only when the Ctrl is on that side too.

### Decision
Option 2, by Rotem. The assistant's call inside it: the Shift alone decides the
side, with either Ctrl, as Windows itself reads the pair, so a keyboard with no
right Ctrl can still push right.

This replaces the key mapping of "A line's direction is an invisible mark in the
text, turned with Ctrl+Alt and Ctrl+Shift". The mark, the caret's line counting
without a selection, and Alt+Shift staying out of it all still hold.

### Consequences
Nothing else in Rogers may use a bare Ctrl+Shift. A key sent without a side,
which a remapping tool can do, counts as the left one. Chrome turns the whole
field on the same pair on a Windows with a Hebrew keyboard; the lines are drawn
each by its own first letter, so that shows nowhere, and it must stay so.
