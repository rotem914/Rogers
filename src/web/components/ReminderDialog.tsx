/* The small window that asks when a note should remind.
 *
 * A date and a time, in the computer's own clock, and three ways out: save,
 * cancel, and remove when a reminder is already set. It is the browser's own
 * modal dialog, so the page behind it cannot be reached by mouse or keyboard
 * until it closes, and focus goes back to the button that opened it.
 *
 * Saving is also the moment the browser is asked for the right to notify,
 * because that question may only follow a click. The answer changes nothing
 * here: a reminder always shows as a card inside Rogers, and the system's own
 * notification comes on top where the browser allows it. */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { askToNotify } from "../lib/reminders";

function pad(value: number): string {
	return String(value).padStart(2, "0");
}

/** The value a date field takes, in local time. */
function dateField(at: Date): string {
	return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/** The value a time field takes, in local time. */
function timeField(at: Date): string {
	return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** Where a new reminder starts: the next full hour. */
function nextHour(): Date {
	const at = new Date();
	at.setHours(at.getHours() + 1, 0, 0, 0);
	return at;
}

const FIELD =
	"mt-1 block w-full rounded-[8px] border border-transparent bg-card px-3 py-2 text-text outline-none focus:border-accent";
const BUTTON = "cursor-pointer rounded-card px-3 py-1 text-sm font-medium hover:bg-surface-hover";

export function ReminderDialog({
	remindAt,
	onSave,
	onRemove,
	onClose,
}: {
	/** The reminder already set, as an ISO timestamp, or null for a new one. */
	remindAt: string | null;
	onSave: (remindAt: string) => void;
	onRemove: () => void;
	onClose: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [start] = useState(() => (remindAt === null ? nextHour() : new Date(remindAt)));
	const [date, setDate] = useState(() => dateField(start));
	const [time, setTime] = useState(() => timeField(start));
	const [problem, setProblem] = useState<string | null>(null);
	const open = useRef(true);

	/* Opened as a modal here rather than with the `open` attribute, which
	   would draw it in the page's flow with nothing behind it held back.

	   Focus is handed back by hand. The browser would do it on close, but by
	   the time this cleanup runs React has already taken the dialog off the
	   page, and a focused element that leaves the page drops focus on the body,
	   which strands the keyboard. */
	useEffect(() => {
		const element = dialog.current;
		if (element === null) return;
		const opener = document.activeElement;
		open.current = true;
		element.showModal();
		return () => {
			open.current = false;
			element.close();
			if (opener instanceof HTMLElement) opener.focus();
		};
	}, []);

	/* While it is open no key reaches the note page: its Escape would leave
	   the note and its Ctrl+Z would undo text behind this window. Caught on
	   the way down, before the page's own listener. The dialog still closes on
	   Escape, which the browser handles itself, and typing is untouched. */
	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			event.stopPropagation();
		}
		document.addEventListener("keydown", onKey, true);
		return () => document.removeEventListener("keydown", onKey, true);
	}, []);

	async function save(event: FormEvent) {
		event.preventDefault();
		const at = new Date(`${date}T${time}`);
		if (date === "" || time === "" || Number.isNaN(at.getTime())) {
			setProblem("Enter a date and a time.");
			return;
		}
		if (at.getTime() <= Date.now()) {
			setProblem("That time has already passed.");
			return;
		}
		/* Whatever the browser answers, the reminder is saved: the card inside
		   Rogers needs no permission, and only the system's own notification is
		   skipped where the browser blocks it. */
		await askToNotify();
		/* Closed while the browser's question was up: that was a cancel. */
		if (!open.current) return;
		onSave(at.toISOString());
	}

	return (
		<dialog
			ref={dialog}
			/* Named out loud, though a dialog is one already: the note page tells
			   its own clicks from a control's by looking for a role, and a click
			   in here must never be taken for one on the bare page. */
			role="dialog"
			aria-labelledby="reminder-title"
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onClick={(event) => {
				/* The dialog has no padding of its own, so a click whose target is
				   the dialog itself landed on the dark around it. */
				if (event.target === event.currentTarget) onClose();
			}}
			className="m-auto w-[320px] max-w-[calc(100vw-32px)] rounded-card border border-border bg-surface text-text shadow-raised backdrop:bg-bg/90"
		>
			<form noValidate onSubmit={(event) => void save(event)} className="p-6">
				<h2 id="reminder-title" className="text-[18px] font-medium">
					Reminder
				</h2>

				<div className="mt-4 flex gap-3">
					<label className="min-w-0 flex-1 text-sm text-muted">
						Date
						<input
							type="date"
							value={date}
							min={dateField(new Date())}
							onChange={(event) => {
								setDate(event.target.value);
								setProblem(null);
							}}
							className={FIELD}
						/>
					</label>
					<label className="min-w-0 flex-1 text-sm text-muted">
						Time
						<input
							type="time"
							value={time}
							onChange={(event) => {
								setTime(event.target.value);
								setProblem(null);
							}}
							className={FIELD}
						/>
					</label>
				</div>

				{problem !== null && (
					<p role="alert" className="mt-3 text-sm text-danger">
						{problem}
					</p>
				)}

				<div className="mt-6 flex items-center gap-2">
					{remindAt !== null && (
						<button type="button" onClick={onRemove} className={`${BUTTON} text-danger`}>
							Remove
						</button>
					)}
					<span className="flex-1" />
					<button type="button" onClick={onClose} className={`${BUTTON} text-muted`}>
						Cancel
					</button>
					<button type="submit" className={`${BUTTON} text-text`}>
						Save
					</button>
				</div>
			</form>
		</dialog>
	);
}
