/* Reminders: which notes are waiting to remind, the claim that shows one, and
 * the cards that stay up until they are closed.
 *
 * Setting and removing a reminder is a note's own PATCH, beside the pin. These
 * routes are what an open window needs on top of that: the list it keeps its
 * clock against, a way to say "this one is due, I am showing it", the cards
 * every window draws, and the close.
 *
 * A reminder is always in one of two places: waiting, in `remind_at`, or
 * shown, in `reminded_at`. One statement moves it from the first to the
 * second, so it can never be in both, or in neither while still unseen.
 *
 * The Worker never sends anything by itself. A reminder is shown by a Rogers
 * window that is open at the time, so with every window closed it is shown
 * late, the next time one opens. */

import { Hono } from "hono";
import type {
	DismissReminderBody,
	DismissedReminder,
	FireReminderBody,
	FiredReminder,
	Reminder,
	ShownReminder,
} from "../shared/types";
import { errorBody, readJson } from "./http";
import { PREVIEW_LENGTH } from "./rows";

export const reminders = new Hono<{ Bindings: Env }>();

/* A note in the archive, or inside an archived project, reminds nobody: it is
   out of reach until it comes back, and its reminder waits with it. */
const LIVE = `notes.archived_at IS NULL
	   AND EXISTS (SELECT 1 FROM projects p WHERE p.id = notes.project_id AND p.archived_at IS NULL)`;

reminders.get("/", async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT notes.id, notes.remind_at
		   FROM notes
		  WHERE notes.remind_at IS NOT NULL AND ${LIVE}
		  ORDER BY notes.remind_at ASC`,
	).all<{ id: string; remind_at: string }>();

	return c.json<Reminder[]>(
		results.map((row) => ({ id: row.id, remindAt: row.remind_at })),
	);
});

/* The cards: every reminder shown and not closed yet, oldest first, with the
   note's words as they are now, so a title edited since is the title drawn. */
reminders.get("/shown", async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT notes.id, notes.title,
		        substr(notes.body, 1, ${PREVIEW_LENGTH}) AS preview,
		        notes.reminded_at
		   FROM notes
		  WHERE notes.reminded_at IS NOT NULL AND ${LIVE}
		  ORDER BY notes.reminded_at ASC`,
	).all<{ id: string; title: string; preview: string; reminded_at: string }>();

	return c.json<ShownReminder[]>(
		results.map((row) => ({
			id: row.id,
			title: row.title,
			preview: row.preview,
			remindedAt: row.reminded_at,
		})),
	);
});

/* The claim. One statement moves the reminder from waiting to shown, only
 * where it still stands at the moment the caller named, and answers the note's
 * words as they are right then. So exactly one caller is told `fired: true`:
 * two open windows cannot both announce it, and a reminder moved to another
 * time while this request was on its way is left alone.
 *
 * `updated_at` is deliberately not touched, here or in the close below. A
 * reminder going off is not an edit, and that column belongs to the save path. */
reminders.post("/:id/fire", async (c) => {
	const body = await readJson<FireReminderBody>(c.req.raw);
	if (body === null || typeof body.remindAt !== "string") {
		return c.json(errorBody("A claim names the reminder's time."), 400);
	}

	const row = await c.env.DB.prepare(
		`UPDATE notes SET remind_at = NULL, reminded_at = ?
		  WHERE notes.id = ? AND notes.remind_at = ? AND ${LIVE}
		 RETURNING title, substr(body, 1, ${PREVIEW_LENGTH}) AS preview, reminded_at`,
	)
		.bind(new Date().toISOString(), c.req.param("id"), body.remindAt)
		.first<{ title: string; preview: string; reminded_at: string }>();

	return c.json<FiredReminder>(
		row === null
			? { fired: false, title: "", preview: "", remindedAt: "" }
			: { fired: true, title: row.title, preview: row.preview, remindedAt: row.reminded_at },
	);
});

/* The close. It clears the card only where it still stands at the moment the
 * caller named, so a window holding a card from an earlier showing cannot
 * close a newer one. Closing a card that is already closed answers calmly: a
 * second window clicking the same card is not a failure. */
reminders.post("/:id/dismiss", async (c) => {
	const body = await readJson<DismissReminderBody>(c.req.raw);
	if (body === null || typeof body.remindedAt !== "string") {
		return c.json(errorBody("A close names the moment the card was shown."), 400);
	}

	const result = await c.env.DB.prepare(
		`UPDATE notes SET reminded_at = NULL WHERE id = ? AND reminded_at = ?`,
	)
		.bind(c.req.param("id"), body.remindedAt)
		.run();

	return c.json<DismissedReminder>({ dismissed: result.meta.changes > 0 });
});
