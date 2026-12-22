/* The first row of a project: "Take a note…", modelled on Keep.
 *
 * Collapsed it is one line. Clicking it opens title, body, a pin and a Close.
 * A note exists on the server from the first keystroke and is autosaved from
 * then on, so closing the tab mid-sentence loses nothing. Closing the composer
 * with nothing in it discards the draft, which is the only place that knows
 * the difference between an empty note and a note that has not started.
 *
 * Pictures come in by paste, by drop, or through the image button, and are
 * uploaded at once; the note keeps their keys. */

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import type { CreateNoteBody, Note } from "../../shared/types";
import { apiFetch } from "../platform/api-client";
import { onSessionExpired, parkDraft, takeParkedDraft } from "../platform/session";
import { NoteSaver, type SaveStatus } from "../lib/autosave";
import { UndoStack, undoShortcut } from "../lib/undo";
import { blank, moveSelection, onDirectionKeys } from "../lib/direction";
import { ACCEPT_ATTRIBUTE, imageFiles, uploadImage } from "../lib/upload";
import { AutoGrowTextarea } from "./AutoGrowTextarea";
import { ImageStrip } from "./ImageStrip";

/** What the page can ask the composer: the N shortcut opens it, and the page's
 *  own Ctrl+Z stands aside while it is open. */
export type ComposerHandle = { open: () => void; isOpen: () => boolean };

/** The draft's own fields, the shape parked when there is no note to park under. */
type Draft = { title: string; body: string; pinned: boolean; images: string[] };

/* Where a draft that has no note yet is parked when the login expires. Keyed by
   the list it was typed into, because after the reload the same list is what
   comes back on screen, and its composer is the one that picks it up. */
const draftKey = (projectId: string, tabId: string | null) =>
	`composer:${projectId}:${tabId ?? ""}`;

export function Composer({
	ref,
	projectId,
	tabId,
	onClosed,
}: {
	ref?: Ref<ComposerHandle>;
	projectId: string;
	/** The tab the list on screen is, so a new note lands in it. Null is Main. */
	tabId: string | null;
	/** Called after a close that may have changed the list. */
	onClosed: () => void;
}) {
	const [open, setOpen] = useState(false);
	const openRef = useRef(false);
	useEffect(() => {
		openRef.current = open;
	}, [open]);
	useImperativeHandle(
		ref,
		() => ({ open: () => setOpen(true), isOpen: () => openRef.current }),
		[],
	);
	const [title, setTitle] = useState("");
	const [body, setBody] = useState("");
	const [pinned, setPinned] = useState(false);
	const [images, setImages] = useState<string[]>([]);
	const [status, setStatus] = useState<SaveStatus>("idle");
	const [uploading, setUploading] = useState(0);
	const [uploadError, setUploadError] = useState<string | null>(null);
	const [dragging, setDragging] = useState(false);

	const root = useRef<HTMLDivElement>(null);
	const titleField = useRef<HTMLInputElement>(null);
	const bodyField = useRef<HTMLTextAreaElement>(null);
	const picker = useRef<HTMLInputElement>(null);

	/* The draft's identity. The id is made here, before anything is sent, so a
	   create that is applied and then lost on the way back is recognised as the
	   same note when it is retried, rather than making a second one. */
	const idRef = useRef<string>(crypto.randomUUID());
	const saverRef = useRef<NoteSaver | null>(null);
	const creatingRef = useRef<Promise<void> | null>(null);
	/* Latest values, readable from inside async work without stale closures. */
	const latest = useRef({ title: "", body: "", pinned: false, images: [] as string[] });
	const [undo] = useState(() => new UndoStack({ title: "", body: "", images: [] }));

	/* Create the note on the server once, then sync whatever was typed while
	   the request was out. Returns the saver, or null while creation is still
	   in progress or has failed; either way the text is safe in local state. */
	const ensureCreated = useCallback(async (): Promise<NoteSaver | null> => {
		if (saverRef.current !== null) return saverRef.current;
		if (creatingRef.current !== null) {
			try {
				await creatingRef.current;
			} catch {
				/* The first caller reports it; this one only waited. */
			}
			return saverRef.current;
		}

		const request = (async () => {
			const created: CreateNoteBody = {
				id: idRef.current,
				title: latest.current.title,
				body: latest.current.body,
				...(tabId !== null ? { tabId } : {}),
			};
			await apiFetch<Note>(`/api/projects/${projectId}/notes`, {
				method: "POST",
				body: JSON.stringify(created),
			});
			const saver = new NoteSaver(idRef.current, setStatus);
			saverRef.current = saver;
			/* Everything typed during creation, sent as one patch. */
			saver.queue({
				title: latest.current.title,
				body: latest.current.body,
				...(latest.current.pinned ? { pinned: true } : {}),
				...(latest.current.images.length > 0 ? { images: latest.current.images } : {}),
			});
		})();

		creatingRef.current = request;
		try {
			await request;
		} catch {
			/* The text stays on screen; the next keystroke retries the create with
			   the same id. */
			setStatus("error");
		} finally {
			creatingRef.current = null;
		}
		return saverRef.current;
	}, [projectId, tabId]);

	/* `record` is off when the patch comes from the undo stack itself. */
	function change(
		patch: { title?: string; body?: string; pinned?: boolean; images?: string[] },
		record = true,
	) {
		if (patch.images !== undefined) {
			latest.current.images = patch.images;
			setImages(patch.images);
		}
		if (patch.title !== undefined) {
			latest.current.title = patch.title;
			setTitle(patch.title);
		}
		if (patch.body !== undefined) {
			latest.current.body = patch.body;
			setBody(patch.body);
		}
		if (patch.pinned !== undefined) {
			latest.current.pinned = patch.pinned;
			setPinned(patch.pinned);
		}
		if (record && (patch.title ?? patch.body ?? patch.images) !== undefined) {
			const { title, body, images } = latest.current;
			undo.record(
				{ title, body, images },
				patch.title !== undefined ? "title" : patch.body !== undefined ? "body" : undefined,
			);
		}

		const saver = saverRef.current;
		if (saver !== null) {
			saver.queue(patch);
		} else {
			/* First change, or a retry after a failed create. The sync inside
			   ensureCreated picks up this value, so it is not queued twice. */
			void ensureCreated();
		}
	}

	/* Undo or redo: only the fields that differ go on screen and out to save. */
	function travel(step: "undo" | "redo") {
		const snapshot = step === "undo" ? undo.undo() : undo.redo();
		if (snapshot === null) return;
		const patch: { title?: string; body?: string; images?: string[] } = {};
		if (snapshot.title !== latest.current.title) patch.title = snapshot.title;
		if (snapshot.body !== latest.current.body) patch.body = snapshot.body;
		if (snapshot.images !== latest.current.images) patch.images = snapshot.images;
		change(patch, false);
	}

	/* Pictures: upload each, append its key, and save through the same path as
	   typing. The picker, a paste and a drop all end up here. */
	const uploads = useRef(new Set<Promise<void>>());
	function addFiles(files: File[]) {
		if (files.length === 0) return;
		setOpen(true);
		/* Every batch under way is kept, so Close can wait for it: a key that
		   arrived after the reset would open a second, picture-only note. */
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
	}

	const reset = useCallback(() => {
		saverRef.current?.dispose();
		saverRef.current = null;
		idRef.current = crypto.randomUUID();
		latest.current = { title: "", body: "", pinned: false, images: [] };
		undo.reset({ title: "", body: "", images: [] });
		setTitle("");
		setBody("");
		setPinned(false);
		setImages([]);
		setUploadError(null);
		setDragging(false);
		setStatus("idle");
		setOpen(false);
	}, [undo]);

	/* Close: let the pictures land, save what is pending, discard an empty
	   draft, tell the list.

	   A draft with text and no note on the server is never thrown away. That is
	   the case when the create request failed: Close tries it once more, and if
	   the note still cannot be made the composer stays open, red, with every
	   word where it was. A click on the page behind it must not be the click
	   that loses a note. */
	const close = useCallback(async () => {
		await Promise.all(uploads.current);
		const empty = () =>
			blank(latest.current.title) &&
			blank(latest.current.body) &&
			latest.current.images.length === 0;
		let saver = saverRef.current;
		if (saver === null && !empty()) saver = await ensureCreated();
		if (saver === null && !empty()) {
			setStatus("error");
			return;
		}
		if (saver !== null) {
			await saver.flush();
			if (empty()) {
				try {
					await apiFetch<Note>(`/api/notes/${idRef.current}`, { method: "DELETE" });
				} catch {
					/* An empty draft that could not be discarded is invisible anyway. */
				}
			}
		}
		reset();
		onClosed();
	}, [ensureCreated, onClosed, reset]);

	/* Click outside, and Escape, both close. Registered only while open. */
	useEffect(() => {
		if (!open) return;
		function onPointerDown(event: PointerEvent) {
			if (root.current !== null && !root.current.contains(event.target as Node)) {
				void close();
			}
		}
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape") void close();
			const step = undoShortcut(event);
			if (step !== null) {
				event.preventDefault();
				travel(step);
			}
		}
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKey);
		};
		// No dependency list: `travel` is a fresh closure every render, so the
		// listeners re-register on each one, the same bargain the note page makes.
	});

	/* The right Ctrl+Shift pushes the caret's line, or every selected one, right
	   and the left one pushes them left, the same as on the note page: through
	   `change`, as an undo step of its own. */
	useEffect(() =>
		onDirectionKeys((direction) => {
			const focused = document.activeElement;
			const write = (patch: { title?: string; body?: string }) => {
				flushSync(() => change(patch, false));
				const { title, body, images } = latest.current;
				undo.record({ title, body, images });
			};
			if (focused !== null && focused === titleField.current) {
				moveSelection(titleField.current, direction, (text) => write({ title: text }));
			} else if (focused !== null && focused === bodyField.current) {
				moveSelection(bodyField.current, direction, (text) => write({ body: text }));
			}
		}),
	);

	/* If the login expires mid-sentence, park the text before the reload. With a
	   note on the server it is parked under that note; without one, the draft
	   itself is parked under this list, and picked up below after the reload. */
	useEffect(
		() =>
			onSessionExpired(() => {
				const saver = saverRef.current;
				if (saver !== null) {
					saver.park();
					return;
				}
				const draft = latest.current;
				if (draft.title === "" && draft.body === "" && draft.images.length === 0) return;
				parkDraft(draftKey(projectId, tabId), JSON.stringify(draft));
			}),
		[projectId, tabId],
	);

	/* A draft parked by an expired login comes back here, on the list it was
	   typed into: it goes on screen, opens the composer, and becomes a note the
	   way a first keystroke does. */
	useEffect(() => {
		const parked = takeParkedDraft(draftKey(projectId, tabId));
		if (parked === null) return;
		try {
			const draft = JSON.parse(parked) as Partial<Draft>;
			const patch: Partial<Draft> = {};
			if (typeof draft.title === "string") patch.title = draft.title;
			if (typeof draft.body === "string") patch.body = draft.body;
			if (typeof draft.pinned === "boolean") patch.pinned = draft.pinned;
			if (Array.isArray(draft.images)) {
				patch.images = draft.images.filter((key): key is string => typeof key === "string");
			}
			setOpen(true);
			change(patch);
		} catch {
			/* Unreadable parked text is not restorable. */
		}
		// Runs when the list this composer belongs to is known, and again if the
		// tab arrives a beat later; a parked draft is taken exactly once, so the
		// repeat costs nothing. `change` is deliberately not a dependency.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [projectId, tabId]);

	/* Opening puts the caret in the title. */
	useEffect(() => {
		if (open) titleField.current?.focus();
	}, [open]);

	/* The hidden file input behind both image buttons. */
	const fileInput = (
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
	);

	if (!open) {
		return (
			<div className="flex items-center rounded-[10px] bg-card shadow-raised">
				<button
					type="button"
					onClick={() => setOpen(true)}
					className="min-w-0 flex-1 rounded-[10px] px-4 py-3 text-left text-lg text-muted transition-colors duration-[144ms] ease-out hover:bg-card-hover"
				>
					Take a note…
				</button>
				{fileInput}
			</div>
		);
	}

	return (
		<div
			ref={root}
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
			className={`rounded-[10px] bg-card shadow-raised ${
				dragging ? "ring-2 ring-accent" : ""
			}`}
		>
			<div className="flex items-start gap-2 px-4 pt-3">
				<input
					ref={titleField}
					value={title}
					dir="auto"
					placeholder="Title"
					aria-label="Title"
					onChange={(event) => change({ title: event.target.value })}
					onKeyDown={(event) => {
						/* Enter in the title finishes the note, the same as clicking away. */
						if (event.key === "Enter") {
							event.preventDefault();
							void close();
						}
					}}
					className="bidi min-w-0 flex-1 bg-transparent text-lg font-medium text-text outline-none placeholder:text-faint"
				/>
				<button
					type="button"
					aria-label={pinned ? "Unpin" : "Pin"}
					aria-pressed={pinned}
					onClick={() => change({ pinned: !pinned })}
					className={`rounded-card px-2 py-1 hover:bg-surface-hover ${
						pinned ? "text-accent" : "text-muted"
					}`}
				>
					{pinned ? "★" : "☆"}
				</button>
			</div>

			<div className="px-4 py-2">
				<AutoGrowTextarea
					ref={bodyField}
					value={body}
					placeholder="Take a note…"
					aria-label="Note"
					className="text-lg"
					onChange={(event) => change({ body: event.target.value })}
				/>
				{images.length > 0 && (
					<div className="mt-3">
						<ImageStrip
							keys={images}
							onRemove={(key) => change({ images: images.filter((k) => k !== key) })}
						/>
					</div>
				)}
			</div>

			<div className="flex items-center justify-between px-2 pb-2">
				<div className="flex items-center gap-1">
					<button
						type="button"
						aria-label="Add image"
						onClick={() => picker.current?.click()}
						className="rounded-card px-2 py-1 text-muted hover:bg-surface-hover hover:text-text"
					>
						🖼
					</button>
					{fileInput}
					<span className="px-1 text-sm text-faint">
						{uploadError !== null ? (
							<span className="text-danger">{uploadError}</span>
						) : uploading > 0 ? (
							"Uploading"
						) : (
							<>
								{status === "saving" && "Saving"}
								{status === "saved" && "Saved"}
								{status === "error" && <span className="text-danger">Could not save</span>}
							</>
						)}
					</span>
				</div>
				<button
					type="button"
					onClick={() => void close()}
					className="rounded-card px-3 py-1 text-sm font-medium text-text hover:bg-surface-hover"
				>
					Close
				</button>
			</div>
		</div>
	);
}
