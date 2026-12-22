/* One note, on its own page.
 *
 * The editor is the source of truth while it is open: what you type is what is
 * on screen, and the server is told about it after typing settles. Nothing the
 * server answers is ever written back into the fields, so an older save can
 * never overwrite newer text. Saves go out one at a time and flush on blur, on
 * the way back, and when the tab is closed.
 *
 * Pictures come in by paste, by drop, or through the image button. */

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useNavigate, useParams } from "react-router";
import type { Note as NoteType, UpdateNoteBody } from "../../shared/types";
import { apiFetch } from "../platform/api-client";
import { onSessionExpired, takeParkedDraft } from "../platform/session";
import { NoteSaver, draftKey, type SaveStatus } from "../lib/autosave";
import { UndoStack, undoShortcut } from "../lib/undo";
import { blank, moveSelection, onDirectionKeys, unmarked } from "../lib/direction";
import { useApi } from "../lib/useApi";
import { TopBar } from "../components/TopBar";
import { AutoGrowTextarea } from "../components/AutoGrowTextarea";
import { ImageStrip } from "../components/ImageStrip";
import { ACCEPT_ATTRIBUTE, imageFiles, uploadImage } from "../lib/upload";
import { Menu } from "../components/Menu";
import { Toast } from "../components/Feedback";
import { CalendarIcon, ImageIcon, PinIcon } from "../components/Icons";
import { ReminderDialog } from "../components/ReminderDialog";
import { onReminderEnded, refreshReminders } from "../lib/reminders";
import { onLeaving } from "../lib/leave";

export function Note() {
	const { id } = useParams<{ id: string }>();
	const note = useApi<NoteType>(id === undefined ? null : `/api/notes/${id}`);

	/* The answer drawn has to be this address's own. Stepping from one note
	   straight to another, which a reminder card does, leaves the last note's
	   answer in hand for a moment, and for good if the new note is gone.
	   Drawing it would put one note's editor under another note's address. */
	const data = note.data !== null && note.data.id === id ? note.data : null;
	const stale = data === null && note.data !== null && note.error === null;

	if (note.loading || stale) {
		return (
			<>
				<TopBar backTo="/" title="" />
				<main className="mx-auto max-w-2xl px-4 py-6" />
			</>
		);
	}

	if (data === null || id === undefined) {
		return (
			<>
				<TopBar backTo="/" title="Rogers" />
				<main className="mx-auto max-w-2xl px-4 py-8">
					<p className="text-muted">That note is not here any more.</p>
				</main>
				<Toast message={note.error} />
			</>
		);
	}

	/* Keyed by id so a different note gets a fresh editor, never leftover state. */
	return <Editor key={id} note={data} />;
}

function Editor({ note }: { note: NoteType }) {
	const navigate = useNavigate();

	/* Where the back arrow goes: the tab the note is in, so the list you left is
	   the list you come back to. Deliberately not browser history: a note opened
	   from a link has none. */
	const backTo =
		note.tabId === null
			? `/p/${note.projectId}`
			: `/p/${note.projectId}?tab=${note.tabId}`;

	const [title, setTitle] = useState(note.title);
	const [body, setBody] = useState(note.body);
	const [pinned, setPinned] = useState(note.pinnedAt !== null);
	const [images, setImages] = useState<string[]>(note.images);
	const [remindAt, setRemindAt] = useState<string | null>(note.remindAt);
	const [reminding, setReminding] = useState(false);
	const [status, setStatus] = useState<SaveStatus>("idle");
	const [uploading, setUploading] = useState(0);
	const [uploadError, setUploadError] = useState<string | null>(null);
	const [dragging, setDragging] = useState(false);

	const saver = useRef<NoteSaver | null>(null);
	const picker = useRef<HTMLInputElement>(null);
	const titleField = useRef<HTMLInputElement>(null);
	const field = useRef<HTMLTextAreaElement>(null);
	const latest = useRef({ title: note.title, body: note.body, images: note.images });
	const [undo] = useState(
		() => new UndoStack({ title: note.title, body: note.body, images: note.images }),
	);

	/* `record` is off when the patch comes from the undo stack itself. */
	function change(patch: UpdateNoteBody, record = true) {
		if (patch.title !== undefined) {
			latest.current.title = patch.title;
			setTitle(patch.title);
		}
		if (patch.body !== undefined) {
			latest.current.body = patch.body;
			setBody(patch.body);
		}
		if (patch.pinned !== undefined) setPinned(patch.pinned);
		if (patch.remindAt !== undefined) setRemindAt(patch.remindAt);
		if (patch.images !== undefined) {
			latest.current.images = patch.images;
			setImages(patch.images);
		}
		if (record && (patch.title ?? patch.body ?? patch.images) !== undefined) {
			undo.record(
				{ ...latest.current },
				patch.title !== undefined ? "title" : patch.body !== undefined ? "body" : undefined,
			);
		}
		saver.current?.queue(patch);
	}

	/* Undo or redo: only the fields that differ go on screen and out to save. */
	function travel(step: "undo" | "redo") {
		const snapshot = step === "undo" ? undo.undo() : undo.redo();
		if (snapshot === null) return;
		const patch: UpdateNoteBody = {};
		if (snapshot.title !== latest.current.title) patch.title = snapshot.title;
		if (snapshot.body !== latest.current.body) patch.body = snapshot.body;
		if (snapshot.images !== latest.current.images) patch.images = snapshot.images;
		change(patch, false);
	}

	/* Pictures: upload each, append its key, save through the same path as typing.
	   Every batch under way is kept, so leaving the page can wait for it: a key
	   that arrived after the editor was gone would be a picture in no note. */
	const uploads = useRef(new Set<Promise<void>>());
	function addFiles(files: File[]) {
		const batch = (async () => {
			setUploadError(null);
			for (const file of files) {
				setUploading((n) => n + 1);
				try {
					const key = await uploadImage(file);
					change({ images: [...latest.current.images, key] });
				} catch (cause) {
					setUploadError(cause instanceof Error ? cause.message : "Could not add the image.");
				} finally {
					setUploading((n) => n - 1);
				}
			}
		})();
		uploads.current.add(batch);
		void batch.finally(() => uploads.current.delete(batch));
		return batch;
	}

	const flush = useCallback(() => saver.current?.flush(), []);

	/* Pinning is a decision, not typing: it goes out at once. */
	function togglePin() {
		change({ pinned: !pinned });
		void flush();
	}

	/* A reminder is a decision too. It goes out at once, through the same saver
	   as the text, so the title just typed is on the server before the reminder
	   that will show it; then the app's clock reads the list again. Null takes
	   the reminder away. */
	function setReminder(when: string | null) {
		setReminding(false);
		change({ remindAt: when });
		void Promise.resolve(flush()).then(refreshReminders);
	}

	/* The clock found this note's reminder over, shown here or in another
	   window: the button goes back to rest. Only if it still shows that exact
	   time, so a newer one set a moment ago is left alone. Nothing is saved
	   here; the Worker already cleared it. */
	useEffect(
		() =>
			onReminderEnded((noteId, endedAt) => {
				if (noteId === note.id) setRemindAt((current) => (current === endedAt ? null : current));
			}),
		[note.id],
	);

	/* Archive from the menu: nothing to save any more, put it away and leave. */
	async function archive() {
		saver.current?.dispose();
		try {
			await apiFetch<NoteType>(`/api/notes/${note.id}`, { method: "DELETE" });
		} catch {
			/* It stays; the list will still show it, which is the honest state. */
		}
		void navigate(backTo);
	}

	/* Escape leaves the way the back arrow does, saving first. Only when the
	   focus is not inside a menu, which handles its own Escape. Ctrl+Z and
	   Ctrl+Shift+Z step through the note's own undo stack, which covers the
	   pictures too, instead of the browser's per-field one. */
	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape") void goBack();
			const step = undoShortcut(event);
			if (step !== null) {
				event.preventDefault();
				travel(step);
			}
		}
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	});

	/* The right Ctrl+Shift pushes the caret's line right and the left one pushes
	   it left, or every selected line, in the title or in the note, whichever
	   holds the caret. The new text goes in through `change`, saved like typing, and is an
	   undo step of its own rather than part of the typing before it. */
	useEffect(() =>
		onDirectionKeys((direction) => {
			const focused = document.activeElement;
			const write = (patch: UpdateNoteBody) => {
				flushSync(() => change(patch, false));
				undo.record({ ...latest.current });
			};
			if (focused !== null && focused === titleField.current) {
				moveSelection(titleField.current, direction, (text) => write({ title: text }));
			} else if (focused !== null && focused === field.current) {
				moveSelection(field.current, direction, (text) => write({ body: text }));
			}
		}),
	);

	/* A click on the bare page below the text opens a new line at its end, with
	   the caret on it. A last line that is already empty is reused, so clicking
	   twice does not stack blank lines. The bar, the pictures, the menus and
	   every control keep their own clicks, and so does the page's scrollbar,
	   whose presses reach the document too. The line goes in through `change`,
	   like a typed Enter, so it is saved and undone the same way. */
	useEffect(() => {
		function onDown(event: MouseEvent) {
			const el = field.current;
			if (el === null || event.button !== 0 || !(event.target instanceof Element)) return;
			if (event.clientX >= document.documentElement.clientWidth) return;
			if (event.target.closest("header, button, a, input, textarea, ul, [role]") !== null) return;
			if (event.clientY <= el.getBoundingClientRect().bottom) return;
			event.preventDefault();
			const text = latest.current.body;
			/* A line holding only a direction mark is empty to the eye, so it is reused too. */
			const seen = unmarked(text);
			if (seen !== "" && !seen.endsWith("\n")) flushSync(() => change({ body: `${text}\n` }));
			el.focus({ preventScroll: true });
			el.setSelectionRange(el.value.length, el.value.length);
		}
		document.addEventListener("mousedown", onDown);
		return () => document.removeEventListener("mousedown", onDown);
	});

	/* Before this note is left: let the pictures land, save, discard an empty
	   note. Back does this and then goes.

	   A note with a reminder waiting is never empty, whatever else it lacks:
	   discarding it would take the reminder with it, and nothing would say so. */
	async function settle() {
		await Promise.all(uploads.current);
		await flush();
		const empty =
			blank(latest.current.title) &&
			blank(latest.current.body) &&
			latest.current.images.length === 0 &&
			remindAt === null;
		if (empty) {
			try {
				await apiFetch<NoteType>(`/api/notes/${note.id}`, { method: "DELETE" });
			} catch {
				/* An empty note left behind is invisible; nothing is lost. */
			}
		}
	}

	async function goBack() {
		await settle();
		void navigate(backTo);
	}

	/* A link that lives outside this page, a reminder card, leaves through the
	   same work as the back arrow: it calls this before it navigates. */
	useEffect(() => onLeaving(settle));

	/* The saver lives exactly as long as the mounted editor. It is created here
	   rather than during render because React's development mode runs this
	   effect, its cleanup, and then the effect again; a saver created outside
	   it would be disposed by that first cleanup and never send anything.

	   Text parked by an earlier failed flush or an expired login is restored
	   here too. It is newer than the server's copy by definition, so it goes
	   into the fields and is queued so it gets saved this time.

	   The tab closing and the login expiring are the two ways out that give no
	   chance to click anything; pagehide flushes with keepalive, and an expiring
	   session parks the text for the reload. */
	useEffect(() => {
		const current = new NoteSaver(note.id, setStatus);
		saver.current = current;

		const parked = takeParkedDraft(draftKey(note.id));
		if (parked !== null) {
			try {
				const patch = JSON.parse(parked) as UpdateNoteBody;
				/* A parked reminder whose time has passed is not put back. If its
				   save did land, it has been shown already, and sending it again
				   would show it twice. The text parked beside it is restored. */
				if (typeof patch.remindAt === "string" && Date.parse(patch.remindAt) <= Date.now()) {
					delete patch.remindAt;
				}
				if (patch.title !== undefined) {
					latest.current.title = patch.title;
					setTitle(patch.title);
				}
				if (patch.body !== undefined) {
					latest.current.body = patch.body;
					setBody(patch.body);
				}
				if (patch.pinned !== undefined) setPinned(patch.pinned);
				if (patch.remindAt !== undefined) setRemindAt(patch.remindAt);
				if (patch.images !== undefined) {
					latest.current.images = patch.images;
					setImages(patch.images);
				}
				current.queue(patch);
				/* What was parked is the note's real starting point, not a step back. */
				undo.reset({ ...latest.current });
			} catch {
				/* Unreadable parked text is not restorable; the server copy stands. */
			}
		}

		/* Park first, then send: a reload or a navigation away brings the
		   parked text back, and the keepalive send is for a tab that closes,
		   where nothing survives but the request itself. */
		const onHide = () => {
			current.park();
			void current.flush(true);
		};
		window.addEventListener("pagehide", onHide);
		const release = onSessionExpired(() => current.park());
		return () => {
			window.removeEventListener("pagehide", onHide);
			release();
			current.dispose();
			if (saver.current === current) saver.current = null;
		};
	}, [note.id, undo]);

	return (
		<>
			<TopBar
				backTo={backTo}
				onBack={() => void goBack()}
				title=""
				trailing={
					<div className="flex items-center gap-2">
						<span className="text-sm text-faint" aria-live="polite">
							{uploadError !== null ? (
								<span className="text-danger">{uploadError}</span>
							) : uploading > 0 ? (
								"Uploading"
							) : (
								<>
									{status === "saving" && "Saving"}
									{status === "saved" && "Saved"}
									{status === "error" && (
										<span className="text-danger">Could not save</span>
									)}
								</>
							)}
						</span>
						<button
							type="button"
							aria-label="Add image"
							onClick={() => picker.current?.click()}
							className="flex size-8 items-center justify-center rounded-card text-muted hover:bg-surface-hover hover:text-text"
						>
							<ImageIcon />
						</button>
						<input
							ref={picker}
							type="file"
							accept={ACCEPT_ATTRIBUTE}
							multiple
							hidden
							onChange={(event) => {
								void addFiles([...(event.target.files ?? [])]);
								event.target.value = "";
							}}
						/>
						<button
							type="button"
							aria-label={
								remindAt === null
									? "Reminder"
									: `Reminder, ${new Date(remindAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`
							}
							aria-haspopup="dialog"
							onClick={() => setReminding(true)}
							className={`flex size-8 items-center justify-center rounded-card hover:bg-surface-hover ${
								remindAt === null ? "text-muted hover:text-text" : "text-accent"
							}`}
						>
							<CalendarIcon />
						</button>
						<button
							type="button"
							aria-label={pinned ? "Unpin" : "Pin"}
							aria-pressed={pinned}
							onClick={togglePin}
							className={`flex size-8 items-center justify-center rounded-card hover:bg-surface-hover ${
								pinned ? "text-accent" : "text-muted"
							}`}
						>
							<PinIcon filled={pinned} />
						</button>
						<Menu
							label="Note actions"
							items={[{ label: "Archive", onSelect: () => void archive(), danger: true }]}
						/>
					</div>
				}
			/>

			<main
				onPaste={(event) => {
					const files = imageFiles(event.clipboardData);
					if (files.length > 0) {
						event.preventDefault();
						void addFiles(files);
					}
				}}
				onDragOver={(event) => {
					if (event.dataTransfer.types.includes("Files")) {
						event.preventDefault();
						setDragging(true);
					}
				}}
				onDragLeave={() => setDragging(false)}
				onDrop={(event) => {
					event.preventDefault();
					setDragging(false);
					void addFiles(imageFiles(event.dataTransfer));
				}}
				className={`mx-auto max-w-[1160px] rounded-card border px-4 pt-12 pb-6 ${
					dragging ? "border-accent" : "border-transparent"
				}`}
			>
				{/* The text reads in a narrow column; the pictures keep the full width. */}
				<div className="mx-auto w-full max-w-[720px]">
					<input
						ref={titleField}
						value={title}
						dir="auto"
						placeholder="Title"
						aria-label="Title"
						onChange={(event) => change({ title: event.target.value })}
						onBlur={() => void flush()}
						className="bidi mb-8 block w-full bg-transparent text-[32px] font-medium text-text outline-none placeholder:text-faint"
					/>

					<AutoGrowTextarea
						ref={field}
						value={body}
						placeholder="Take a note…"
						aria-label="Note"
						onChange={(event) => change({ body: event.target.value })}
						onBlur={() => void flush()}
						className="min-h-28 text-[18px]"
					/>
				</div>

				{images.length > 0 && (
					<div className="mt-4">
						<ImageStrip
							keys={images}
							onRemove={(key) => change({ images: images.filter((k) => k !== key) })}
							size="lg"
						/>
					</div>
				)}
			</main>

			{/* Beside the page, not inside it: a paste or a dropped file in here
			    must never reach the note's own handlers. */}
			{reminding && (
				<ReminderDialog
					remindAt={remindAt}
					onSave={setReminder}
					onRemove={() => setReminder(null)}
					onClose={() => setReminding(false)}
				/>
			)}
		</>
	);
}
