# Rogers: Mistakes

The waiting room for the assistant's own mistakes.

A mistake corrected in chat lives as long as the session does, and the next
session repeats it. This file is where a correction waits until it has proven
it needs to become a law.

The mechanism is two steps, and it is the whole file:

1. A slip happens and is corrected. It gets ONE row here.
2. The same slip happens again. It stops being a row and becomes a RULE, in
   the file that owns that behavior. The row moves to Promoted.

## What belongs here

Mistakes in HOW you worked:

- you broke a rule that is already written down,
- you decided something that was the owner's to decide,
- you skipped a step the process requires,
- you assumed instead of asking,
- you reported something as done, or as checked, when it was not.

## What does not

- **A code bug** goes to `project-os/BugAtlas.md`. That file maps bugs in the
  product; this one maps bugs in the way you work.
- **What changed** goes to `project-os/History.md`.
- **A product opinion the owner simply overruled.** Their call, not your
  error. Disagreement is not a mistake.
- **A slip whose rule home is obvious.** Write the rule immediately, in its
  own file, and skip the waiting room. This file is for slips with no clear
  home yet, or where it is not yet clear a law is warranted.

## How you use it

- **Write the row in the same reply where the correction landed**, before the
  work continues. A mistake recorded later is a mistake recorded never.
- **Read this file at task pickup.** It stays short on purpose, so there is no
  excuse to skip it.
- **The two tails rotate, Open never does.** `project-os/Archive-old-rows.mjs` (or its `.ps1` twin) keeps
  the newest 30 rows in Promoted and in Retired at `Go commit`, moving older
  ones verbatim into `Mistakes-archive.md`. That is a ceiling, not permission
  to let this file grow: the rule above still governs.
- **On a repeat, promote it.** Write the rule into the file that owns the
  behavior, then move the row to Promoted with that file named:

| The slip is about | Its rule goes to |
|---|---|
| How you write replies | `project-os/Conversations.md` |
| A step of the process | `project-os/Workflow.md` |
| What counts as checked | `project-os/QA.md` |
| Deciding, scope, permission | `CLAUDE.md` working rules |
| A review's severity or blind spot | `project-os/Code_review.md` |
| Using an outside tool | that server's file under `project-os/mcp/` |

- **Never let it grow into a diary.** It has exactly two ways out: promoted to
  a rule, or retired on the owner's word.
- **An Open row stays until the owner removes it.** Nothing retires on a
  timer: a row leaves the Open table only when the owner says so (it moves to
  Retired, with his reason in Why it left), or when it repeats and is promoted,
  naming the file that now holds the rule.
- **It is not a confession log and carries no apology.** One line of fact,
  because the next session needs the fact and not the feeling.

## Open

| Date | What I did | What was wanted | Home if it repeats | Times |
|---|---|---|---|---|
| 2026-09-04 | Ran a shell command whose text contained backticks, so bash executed a rollback line from inside it and reverted my own uncommitted work | Text carrying backticks or dollar signs is written to a file through a quoted heredoc, never pasted inside a double-quoted shell string | CLAUDE.md working rules, rule 4 | 1 |
| 2026-09-05 | Never opened `project-os/Conversations.md` at pickup and wrote a whole session of replies in my own layout: prose paragraphs, no `----` dividers, no `# H1` sections, sentences joined by commas | Read the project-os docs in full at pickup, before the first reply, and shape every reply by that file: dividers, H1 sections, one sentence per line, 3 lines of 16 words | `CLAUDE.md` "Read these before you work" | 1 |
| 2026-09-23 | Found port 5173 serving another project and stopped, handing Rotem an excuse instead of a way forward | When the owner's app is not on its port, propose running Rogers on a free port for the check and carry on; he said any port is fine | `CLAUDE.md` working rules, rule 16 | 1 |
| 2026-11-30 | Asked Rotem for a Fix, Drop or Backlog verdict in half a line, twice, without ever showing the finding: an empty note with a reminder is discarded when it is left. He could not tell what the problem was | A finding reaches the owner as a stacked point, where it sits on screen first, then Problem, Proposal and Your workflow in full. A findings list has no length ceiling, so the three-line budget is never a reason to shrink one into a clause | `project-os/Conversations.md`, rules 10 and 14 | 1 |

## Promoted

Newest at the bottom: add a row under the table's last row.
`project-os/Archive-old-rows.mjs` (or its `.ps1` twin) moves rows from the top.

| Date | The slip | Where its rule now lives |
|---|---|---|
| 2026-09-04 | Fired several file edits in parallel; Rotem read it as work spread across agents | `CLAUDE.md` working rules, rule 22 |
| 2026-09-04 | Pushed to main myself; the install took "I push" from the plan by silence instead of asking | `CLAUDE.md` Go commit, step 7 |
| 2026-09-04 | Stopped for approval after every plan step once he had made clear he wanted the work to run | `CLAUDE.md` working rules, rule 22 |

## Retired

Newest at the bottom: add a row under the table's last row.
`project-os/Archive-old-rows.mjs` (or its `.ps1` twin) moves rows from the top.

| Date | The slip | Why it left |
|---|---|---|
