/* Note routes that hang off a project: list the notes in it, add one.
 *
 * The single-note routes live in the second half of this file. */

import { Hono } from "hono";
import type {
	ApiErrorBody,
	CreateNoteBody,
	Note,
	NotePreview,
	ReorderNotesBody,
	UpdateNoteBody,
} from "../shared/types";
import { errorBody, isUsableId, readJson } from "./http";
import { PREVIEW_LENGTH, toNote, toNotePreview, type NoteRow } from "./rows";

export const projectNotes = new Hono<{ Bindings: Env }>();

/* The list the project page draws.
 *
 * The order is the whole Keep behaviour. Pinned notes carry a timestamp and
 * unpinned ones carry null, so the leading clause splits the two sections and
 * pinned rise to the top by themselves.
 *
 * Inside each section, a hand-dragged order comes next. Notes never dragged
 * hold a null position and sort FIRST, not last, so a new note keeps arriving
 * at the top of the list under the composer that made it even after the rows
 * below have been arranged. The trailing pair is the original order and is what
 * a database nobody has dragged still answers with, unchanged.
 *
 * The list is one tab's. Main, the project's own list, is every note that is
 * in no live tab: the ones never put in one, and the ones whose tab was
 * removed, which is what keeps a removed tab's notes reachable without
 * rewriting a single row.
 *
 * The body is clipped in SQL as well as in the mapper. The mapper is the
 * guarantee; the SQL is so a project full of long notes does not haul every
 * word out of the database to throw it away. Clipping twice is harmless. */
const MAIN_SCOPE = `(tab_id IS NULL OR tab_id NOT IN (SELECT id FROM tabs WHERE archived_at IS NULL))`;
const TAB_SCOPE = `tab_id = ?`;

function listSql(scope: string): string {
	return `
	SELECT id, project_id, tab_id, title,
	       substr(body, 1, ${PREVIEW_LENGTH}) AS body,
	       images, pinned_at, checked, position, created_at, updated_at, archived_at
	  FROM notes
	 WHERE project_id = ? AND archived_at IS NULL AND ${scope}
	 ORDER BY (pinned_at IS NULL),
	          position IS NOT NULL, position ASC,
	          pinned_at DESC, created_at DESC
	`;
}

/** One tab's list, or Main's when tabId is null. */
async function listNotes(
	db: D1Database,
	projectId: string,
	tabId: string | null,
): Promise<NotePreview[]> {
	const statement =
		tabId === null
			? db.prepare(listSql(MAIN_SCOPE)).bind(projectId)
			: db.prepare(listSql(TAB_SCOPE)).bind(projectId, tabId);
	const { results } = await statement.all<NoteRow>();
	return results.map(toNotePreview);
}

/**
 * Which tab the address asks for: `?tab=` names one, none means Main.
 *
 * Null means the tab is not this project's, or is gone, which the route turns
 * into a 404 rather than quietly answering Main for a tab that was removed.
 */
async function readTabQuery(
	db: D1Database,
	projectId: string,
	raw: string | undefined,
): Promise<{ tabId: string | null } | null> {
	if (raw === undefined || raw === "") return { tabId: null };
	if (!isUsableId(raw) || !(await tabIsLive(db, raw, projectId))) return null;
	return { tabId: raw };
}

projectNotes.get("/", async (c) => {
	/* The id comes from the address this router is mounted under. TypeScript
	   cannot prove a mount-path parameter is present, and neither should we:
	   an address with no id is simply not a project. */
	const projectId = c.req.param("projectId");
	if (projectId === undefined || !(await projectIsLive(c.env.DB, projectId))) {
		return c.json<ApiErrorBody>({ error: "No such project." }, 404);
	}

	const scope = await readTabQuery(c.env.DB, projectId, c.req.query("tab"));
	if (scope === null) {
		return c.json<ApiErrorBody>({ error: "No such tab." }, 404);
	}

	return c.json<NotePreview[]>(await listNotes(c.env.DB, projectId, scope.tabId));
});

/* The order one section of the list is in.
 *
 * Ahead of nothing here, but kept beside the list it rewrites. A section at a
 * time: the browser sends the ids of the section it dragged, so the two orders
 * stay separate and a row cannot change its pinned state by being dropped.
 *
 * `updated_at` is deliberately NOT touched. Arranging rows is not editing a
 * note, and that column belongs to the save path; the fewer writers it has, the
 * fewer ways a save can be confused about which write was last. */
projectNotes.put("/order", async (c) => {
	const projectId = c.req.param("projectId");
	if (projectId === undefined || !(await projectIsLive(c.env.DB, projectId))) {
		return c.json<ApiErrorBody>({ error: "No such project." }, 404);
	}

	/* The answer is the list the order came from, so `?tab=` rides along here
	   too. Positions only mean something next to their neighbours in one list,
	   and the ids sent are that list's, so the write itself needs no scope. */
	const scope = await readTabQuery(c.env.DB, projectId, c.req.query("tab"));
	if (scope === null) {
		return c.json<ApiErrorBody>({ error: "No such tab." }, 404);
	}

	const body = await readJson<ReorderNotesBody>(c.req.raw);
	const ids = body === null ? undefined : body.ids;

	if (!Array.isArray(ids) || !ids.every(isUsableId)) {
		return c.json(errorBody("An order is a list of note ids."), 400);
	}

	/* A repeated id would give one note two positions and leave another with
	   none, which is a half-applied order rather than a wrong one. */
	if (new Set(ids).size !== ids.length) {
		return c.json(errorBody("That order names a note twice."), 400);
	}

	if (ids.length > 0) {
		const statement = c.env.DB.prepare(
			`UPDATE notes SET position = ?
			 WHERE id = ? AND project_id = ? AND archived_at IS NULL`,
		);

		/* One batch, so a connection lost halfway cannot leave the list holding
		   part of the old order and part of the new one. The project id is in the
		   WHERE clause, so a stale list can only ever move notes inside the project
		   it came from, and an id this project does not have changes nothing. */
		await c.env.DB.batch(
			ids.map((id, index) => statement.bind(index, id, projectId)),
		);
	}

	return c.json<NotePreview[]>(await listNotes(c.env.DB, projectId, scope.tabId));
});

projectNotes.post("/", async (c) => {
	const projectId = c.req.param("projectId");
	if (projectId === undefined || !(await projectIsLive(c.env.DB, projectId))) {
		return c.json<ApiErrorBody>({ error: "No such project." }, 404);
	}

	const body = await readJson<CreateNoteBody>(c.req.raw);

	/* Both fields may be empty. A note is created the moment typing starts, and
	   at that point usually only one of the two has anything in it. An entirely
	   empty note is legal here and is discarded by the composer when it closes,
	   which is the only place that knows the difference between a draft and a
	   note. */
	const title = typeof body?.title === "string" ? body.title : "";
	const text = typeof body?.body === "string" ? body.body : "";

	/* The tab it goes in. Left out, the note is in Main. A tab that is not this
	   project's, or was removed, is refused rather than silently landing in Main,
	   because the composer that sent it is showing that tab's list. */
	let tabId: string | null = null;
	if (body !== null && "tabId" in body && body.tabId !== undefined) {
		if (
			!isUsableId(body.tabId) ||
			!(await tabIsLive(c.env.DB, body.tabId, projectId))
		) {
			return c.json(errorBody("No such tab."), 400);
		}
		tabId = body.tabId;
	}

	/* A browser-made id is untrusted input that ends up in an address, so it is
	   checked rather than trusted. */
	let id: string;
	if (body !== null && "id" in body && body.id !== undefined) {
		if (!isUsableId(body.id)) {
			return c.json(errorBody("That note id is not usable."), 400);
		}
		id = body.id;
	} else {
		id = crypto.randomUUID();
	}
	const now = new Date().toISOString();

	/* Creating the same id twice answers with the note that is already there, so
	   a request that was applied and then lost on the way back does not turn into
	   an error when the composer retries it. */
	const inserted = await c.env.DB.prepare(
		`INSERT INTO notes
		   (id, project_id, tab_id, title, body, images, pinned_at, created_at, updated_at, archived_at)
		 VALUES (?, ?, ?, ?, ?, '[]', NULL, ?, ?, NULL)
		 ON CONFLICT (id) DO NOTHING`,
	)
		.bind(id, projectId, tabId, title, text, now, now)
		.run();

	if (inserted.meta.changes === 0) {
		const existing = await rereadNote(c.env.DB, id);
		/* The same id already in a different project is a real collision, not a
		   retry. Answering with that note would hand one project's note to
		   another, so this refuses instead. */
		if (existing.project_id !== projectId) {
			return c.json(errorBody("That note id is already in use."), 409);
		}
		return c.json<Note>(toNote(existing));
	}

	return c.json<Note>(
		{
			id,
			projectId,
			tabId,
			title,
			body: text,
			images: [],
			pinnedAt: null,
			remindAt: null,
			createdAt: now,
			updatedAt: now,
		},
		201,
	);
});

/**
 * Does this project exist and is it still live?
 *
 * Archived counts as absent. Notes inside an archived project are left whole in
 * the database, but nothing can reach them until the project comes back, so the
 * honest answer to a request for them is that there is no such project.
 */
export async function projectIsLive(db: D1Database, id: string): Promise<boolean> {
	const row = await db
		.prepare(`SELECT 1 AS ok FROM projects WHERE id = ? AND archived_at IS NULL`)
		.bind(id)
		.first<{ ok: number }>();
	return row !== null;
}

/** Is this tab live, and is it this project's? Removed counts as absent. */
async function tabIsLive(
	db: D1Database,
	id: string,
	projectId: string,
): Promise<boolean> {
	const row = await db
		.prepare(
			`SELECT 1 AS ok FROM tabs
			  WHERE id = ? AND project_id = ? AND archived_at IS NULL`,
		)
		.bind(id, projectId)
		.first<{ ok: number }>();
	return row !== null;
}

/** Is this tab this project's, removed or not? What a move may name. */
async function tabIsInProject(
	db: D1Database,
	id: string,
	projectId: string,
): Promise<boolean> {
	const row = await db
		.prepare(`SELECT 1 AS ok FROM tabs WHERE id = ? AND project_id = ?`)
		.bind(id, projectId)
		.first<{ ok: number }>();
	return row !== null;
}

/* ------------------------------------------------------------------ one note
 *
 * A note by its own address. This is what the note page reads and what autosave
 * writes, so the first project invariant lives here: text already typed is never
 * lost or overwritten. */

export const notes = new Hono<{ Bindings: Env }>();

const ONE_SQL = `SELECT * FROM notes WHERE id = ?`;

/**
 * Is this note there to be read or written?
 *
 * Archived counts as absent, and so does a live note inside an archived
 * project: the project routes promise its notes are out of reach until it
 * comes back, and a note reachable by its own address would break that.
 */
async function noteIsLive(db: D1Database, row: NoteRow): Promise<boolean> {
	if (row.archived_at !== null) return false;
	return projectIsLive(db, row.project_id);
}

notes.get("/:id", async (c) => {
	const row = await c.env.DB.prepare(ONE_SQL)
		.bind(c.req.param("id"))
		.first<NoteRow>();

	if (row === null || !(await noteIsLive(c.env.DB, row))) {
		return c.json<ApiErrorBody>({ error: "No such note." }, 404);
	}
	return c.json<Note>(toNote(row));
});

notes.patch("/:id", async (c) => {
	const id = c.req.param("id");
	const existing = await c.env.DB.prepare(ONE_SQL).bind(id).first<NoteRow>();

	if (existing === null || !(await noteIsLive(c.env.DB, existing))) {
		return c.json<ApiErrorBody>({ error: "No such note." }, 404);
	}

	const body = await readJson<UpdateNoteBody>(c.req.raw);

	/* Only the fields the request carries are written, and `in` is the test, not
	   a comparison against undefined. This is the invariant in code: a save that
	   assigned every column would let a title-only autosave blank the body the
	   moment the two are sent separately, which is the exact way a notes app
	   eats a note while reporting success. */
	const assignments: string[] = [];
	const values: unknown[] = [];

	if (body !== null && "title" in body) {
		if (typeof body.title !== "string") {
			return c.json<ApiErrorBody>({ error: "Title must be text." }, 400);
		}
		assignments.push("title = ?");
		values.push(body.title);
	}

	if (body !== null && "body" in body) {
		if (typeof body.body !== "string") {
			return c.json<ApiErrorBody>({ error: "Body must be text." }, 400);
		}
		assignments.push("body = ?");
		values.push(body.body);
	}

	if (body !== null && "images" in body) {
		const images = body.images;
		if (
			!Array.isArray(images) ||
			!images.every((key) => typeof key === "string")
		) {
			return c.json<ApiErrorBody>(
				{ error: "Images must be a list of keys." },
				400,
			);
		}
		/* The whole list, in order. A partial list would silently drop pictures. */
		assignments.push("images = ?");
		values.push(JSON.stringify(images));
	}

	if (body !== null && "pinned" in body) {
		if (typeof body.pinned !== "boolean") {
			return c.json<ApiErrorBody>({ error: "Pinned must be true or false." }, 400);
		}
		/* Pinning an already pinned note leaves its timestamp alone. Rewriting it
		   would jump the note to the top of the pinned section for a click that
		   changed nothing. */
		if (body.pinned && existing.pinned_at === null) {
			assignments.push("pinned_at = ?");
			values.push(new Date().toISOString());
			/* Crossing between the two sections drops the hand-dragged place the
			   note held in the one it left. Without this, a note pinned after the
			   list had been arranged would land wherever its old number happened to
			   put it among the pinned rows, instead of on top where pinning has
			   always put it. */
			assignments.push("position = NULL");
		} else if (!body.pinned && existing.pinned_at !== null) {
			assignments.push("pinned_at = NULL");
			assignments.push("position = NULL");
		}
	}

	if (body !== null && "checked" in body) {
		if (typeof body.checked !== "boolean") {
			return c.json<ApiErrorBody>({ error: "Checked must be true or false." }, 400);
		}
		/* The mark and nothing else. It is not a pin: it moves no row, splits no
		   section and never touches the title, the body or the pictures, so it
		   cannot take part in losing text the way a full assignment could. */
		assignments.push("checked = ?");
		values.push(body.checked ? 1 : 0);
	}

	if (body !== null && "remindAt" in body) {
		const when = body.remindAt;
		/* A moment or null, and nothing else about the note. Stored in the one
		   canonical form, so the claim that later clears it can compare text
		   with text. A time already past is accepted: it is simply due. */
		if (when !== null && (typeof when !== "string" || Number.isNaN(Date.parse(when)))) {
			return c.json<ApiErrorBody>({ error: "A reminder is a date and time." }, 400);
		}
		assignments.push("remind_at = ?");
		values.push(when === null ? null : new Date(when).toISOString());
	}

	if (body !== null && "tabId" in body) {
		const target = body.tabId;
		/* Any tab of this note's own project, a removed one included: that is
		   what undo sends back for a note that sat in Main while still naming its
		   removed tab, so restoring that tab later takes the note with it. A
		   note sent to a tab that is not live shows in Main, never nowhere. */
		if (
			target !== null &&
			(!isUsableId(target) || !(await tabIsInProject(c.env.DB, target, existing.project_id)))
		) {
			return c.json<ApiErrorBody>({ error: "No such tab." }, 400);
		}
		/* A move is a crossing between two lists, so the hand-dragged place it
		   held in the one it left is dropped, the same as a pin crossing between
		   sections. The pin itself is kept: a pinned note stays pinned. */
		if (target !== existing.tab_id) {
			assignments.push("tab_id = ?");
			values.push(target);
			assignments.push("position = NULL");
		}
	}

	if (assignments.length === 0) {
		return c.json<Note>(toNote(existing));
	}

	const now = new Date().toISOString();
	assignments.push("updated_at = ?");
	values.push(now);

	await c.env.DB.prepare(`UPDATE notes SET ${assignments.join(", ")} WHERE id = ?`)
		.bind(...values, id)
		.run();

	return c.json<Note>(toNote(await rereadNote(c.env.DB, id)));
});

notes.delete("/:id", async (c) => {
	const id = c.req.param("id");
	const existing = await c.env.DB.prepare(ONE_SQL).bind(id).first<NoteRow>();

	if (existing === null || !(await projectIsLive(c.env.DB, existing.project_id))) {
		return c.json<ApiErrorBody>({ error: "No such note." }, 404);
	}

	/* Already archived: answer calmly, so a double click or a retry after a lost
	   answer does not look like a failure for work that succeeded. */
	if (existing.archived_at !== null) {
		return c.json<Note>(toNote(existing));
	}

	const now = new Date().toISOString();
	await c.env.DB.prepare(
		`UPDATE notes SET archived_at = ?, updated_at = ? WHERE id = ?`,
	)
		.bind(now, now, id)
		.run();

	/* The images stay in R2. A note that comes back must come back whole. */
	return c.json<Note>(toNote(await rereadNote(c.env.DB, id)));
});

/** Read a note back after writing it. Throwing here answers a JSON 500. */
async function rereadNote(db: D1Database, id: string): Promise<NoteRow> {
	const row = await db.prepare(ONE_SQL).bind(id).first<NoteRow>();
	if (row === null) {
		throw new Error(`Note ${id} could not be read back after writing.`);
	}
	return row;
}
