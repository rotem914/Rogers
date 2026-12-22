/* The clock behind a note's reminder, and the cards it leaves on screen.
 *
 * Nothing reminds from the server: a reminder is shown by a Rogers window that
 * is open when it comes due. So every open window keeps the list of waiting
 * reminders and a timer on the nearest one.
 *
 * Showing one is a claim, not a guess. The window asks the Worker to move the
 * reminder from waiting to shown at the exact time it knows, and only the
 * window told `fired` announces it, with the note's words as the Worker has
 * them at that moment. Two open windows therefore announce it once between
 * them, a reminder moved or removed elsewhere is never shown from a stale
 * list, and a reload cannot announce it twice.
 *
 * A shown reminder is two things. A card inside Rogers, which every window
 * draws from the Worker's own list until it is closed, in any of them. And,
 * where the browser allows it, the operating system's notification, from the
 * one window that won the claim. A window that may not notify holds its claim
 * back for a few seconds, so a window that can draw the system's notification
 * gets there first; the card needs no permission, so a reminder is never lost
 * to a blocked browser.
 *
 * One that came due while every window was closed is shown late, on the next
 * open, rather than dropped. */

import type {
	DismissReminderBody,
	DismissedReminder,
	FireReminderBody,
	FiredReminder,
	Reminder,
	ShownReminder,
} from "../../shared/types";
import { apiFetch } from "../platform/api-client";
import { blank } from "./direction";

/** How often the list is held against the clock, with no request sent. This is
    what catches a reminder after the computer slept through its timer. */
const WATCH_MS = 30_000;

/** How often the lists are read again, to pick up a reminder set, shown or
    closed in another window. A window brought back into view reads at once. */
const REFRESH_MS = 5 * 60_000;

/** The longest wait a browser timer can hold; past it the delay overflows. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/** The head start a window that can draw the system's notification gets over
    one that cannot. */
const GRACE_MS = 3000;

let waiting: Reminder[] = [];
let timer: number | null = null;
let run = 0;
const claiming = new Set<string>();

/** What a screen is told when a reminder is over: the note, and the time it
    stood at, so a screen already showing a newer time can tell it is not that one. */
type Ended = (noteId: string, remindAt: string) => void;
const listeners = new Set<Ended>();

/* ------------------------------------------------------------------ cards */

/* The cards on screen, oldest first. Replaced, never changed in place: the
   screen that draws them compares the list itself to know something moved. */
let cards: ShownReminder[] = [];
const cardListeners = new Set<() => void>();

/** False until the Worker's list was read once. Cards found by that first
    read were shown before this window opened, so they do not slide in. */
let seeded = false;
/** Cards that arrived while this window was open: those slide in. */
const arrived = new Set<string>();
/** Cards closed in this window, so a read that was already on its way when
    the close went out cannot draw one again. */
const closed = new Set<string>();

/** A card is one showing of one note: the note and the moment together. */
function cardKey(card: { id: string; remindedAt: string }): string {
	return `${card.id} ${card.remindedAt}`;
}

function setCards(next: ShownReminder[]): void {
	cards = next;
	for (const listener of cardListeners) listener();
}

/** For the screen that draws the cards: hear when the list is replaced. */
export function subscribeCards(listener: () => void): () => void {
	cardListeners.add(listener);
	return () => {
		cardListeners.delete(listener);
	};
}

/** The cards as they stand. The same list object until something moves. */
export function getCards(): ShownReminder[] {
	return cards;
}

/** Did this card arrive while the window was open, so it should slide in? */
export function cardIsNew(card: ShownReminder): boolean {
	return arrived.has(cardKey(card));
}

/** What a reminder says: the note's title, or its first line without one.
    Empty for a note with neither; each caller has its own words for that. */
export function reminderLabel(note: { title: string; preview: string }): string {
	const firstLine = note.preview.split("\n").find((line) => !blank(line)) ?? "";
	return blank(note.title) ? firstLine.trim() : note.title.trim();
}

/** The Worker's list of cards replaces this window's, minus any closed here. */
function takeShown(list: ShownReminder[]): void {
	const next = list.filter((card) => !closed.has(cardKey(card)));
	if (seeded) {
		const known = new Set(cards.map(cardKey));
		for (const card of next) if (!known.has(cardKey(card))) arrived.add(cardKey(card));
	}
	seeded = true;
	setCards(next);
}

/**
 * Close a card, here at once and everywhere through the Worker.
 *
 * It leaves the screen before the request answers. If the close never reaches
 * the Worker the card comes back, rather than staying away in this window
 * while every other one still shows it.
 */
export function dismissCard(card: ShownReminder): void {
	const key = cardKey(card);
	closed.add(key);
	setCards(cards.filter((other) => cardKey(other) !== key));

	const body: DismissReminderBody = { remindedAt: card.remindedAt };
	apiFetch<DismissedReminder>(`/api/reminders/${card.id}/dismiss`, {
		method: "POST",
		body: JSON.stringify(body),
	}).catch(() => {
		closed.delete(key);
		if (cards.some((other) => cardKey(other) === key)) return;
		setCards(
			[...cards, card].sort((a, b) => a.remindedAt.localeCompare(b.remindedAt)),
		);
	});
}

/* ------------------------------------------------------------------ clock */

/** May this window draw the operating system's notification right now? */
function allowed(): boolean {
	return "Notification" in window && Notification.permission === "granted";
}

/**
 * Ask for the right to notify, the first time a reminder is set.
 *
 * It has to be called from a click, which is the only time a browser shows the
 * question. Answers whether notifications can be shown; a browser that was
 * told no before does not ask again, and answers false. Either way the
 * reminder can be set: the card inside Rogers needs no permission.
 */
export async function askToNotify(): Promise<boolean> {
	if (!("Notification" in window)) return false;
	if (Notification.permission === "default") {
		try {
			await Notification.requestPermission();
		} catch {
			/* A browser that refuses to ask leaves the answer where it was. */
		}
	}
	return Notification.permission === "granted";
}

/**
 * Hear when a due reminder stops standing: shown here, or found already gone
 * when this window went to claim it.
 */
export function onReminderEnded(listener: Ended): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Read the lists again: after a reminder was set here, or anything moved elsewhere. */
export function refreshReminders(): void {
	/* Only the newest read may write, so a slow answer cannot put back a list
	   a faster, later one already replaced. The two lists are read apart, so
	   one failing leaves the other working. */
	const mine = ++run;
	apiFetch<Reminder[]>("/api/reminders")
		.then((list) => {
			if (mine !== run) return;
			waiting = list;
			arm();
			void check();
		})
		.catch(() => {
			/* The list as it was stands; the next read tries again. */
		});
	apiFetch<ShownReminder[]>("/api/reminders/shown")
		.then((list) => {
			if (mine === run) takeShown(list);
		})
		.catch(() => {
			/* The cards as they were stand; the next read tries again. */
		});
}

/** When this window may claim a reminder: at its time, or a little after for
    a window that cannot draw the system's notification. */
function claimAt(reminder: Reminder): number {
	return Date.parse(reminder.remindAt) + (allowed() ? 0 : GRACE_MS);
}

/** One timer, on the nearest reminder still ahead. One already due is not
    timed: it is waiting on a claim, and the watch retries that.

    Set only when the list changes or the timer itself goes off, never from the
    half-minute watch. A browser slows a timer that was set by a repeating one
    to once a minute in a window left hidden, and a window behind other windows
    counts as hidden; a timer set from a fresh read keeps to the second. */
function arm(): void {
	if (timer !== null) window.clearTimeout(timer);
	timer = null;
	const now = Date.now();
	const ahead = waiting.map(claimAt).filter((at) => at > now);
	if (ahead.length === 0) return;
	const delay = Math.min(Math.min(...ahead) - now, MAX_TIMER_MS);
	timer = window.setTimeout(() => {
		arm();
		void check();
	}, delay);
}

/** Claim and show everything that is due. */
async function check(): Promise<void> {
	const now = Date.now();
	const due = waiting.filter((reminder) => claimAt(reminder) <= now);

	for (const reminder of due) {
		const key = `${reminder.id} ${reminder.remindAt}`;
		if (claiming.has(key)) continue;
		claiming.add(key);
		try {
			const body: FireReminderBody = { remindAt: reminder.remindAt };
			const answer = await apiFetch<FiredReminder>(`/api/reminders/${reminder.id}/fire`, {
				method: "POST",
				body: JSON.stringify(body),
			});
			waiting = waiting.filter(
				(other) => other.id !== reminder.id || other.remindAt !== reminder.remindAt,
			);
			if (answer.fired) {
				/* The card goes up at once, with the words the claim answered. A
				   note shown before and never closed keeps one card, the new one. */
				const card: ShownReminder = {
					id: reminder.id,
					title: answer.title,
					preview: answer.preview,
					remindedAt: answer.remindedAt,
				};
				arrived.add(cardKey(card));
				setCards([...cards.filter((other) => other.id !== card.id), card]);
				announce(card);
			}
			/* Either way the reminder no longer stands at that time. */
			for (const listener of listeners) listener(reminder.id, reminder.remindAt);
			/* And either way the lists are read again: after a claim that was
			   lost, this window's are stale and the card is someone else's to
			   hand over; after one that was won, a read already on its way
			   predates the card and must not be the one that writes. */
			refreshReminders();
		} catch {
			/* It stays on the list, and the watch claims it again. */
		} finally {
			claiming.delete(key);
		}
	}
}

/** The operating system's notification, where this window may draw one. */
function announce(card: ShownReminder): void {
	if (!allowed()) return;
	const label = reminderLabel(card) || "Rogers";
	const tag = `rogers-reminder-${card.id}`;
	try {
		new Notification(label, { tag });
	} catch {
		/* A phone refuses the constructor and wants the service worker to show
		   it. The card is already up either way. */
		void navigator.serviceWorker?.ready
			.then((registration) => registration.showNotification(label, { tag }))
			.catch(() => {});
	}
}

/**
 * Start the clock for as long as the app is open. Returns the way to stop it.
 *
 * A read on open, a read whenever the window comes back into view, and a slow
 * one in between; a cheap look at the clock every half minute.
 */
export function startReminders(): () => void {
	refreshReminders();
	const watch = window.setInterval(() => void check(), WATCH_MS);
	const reread = window.setInterval(refreshReminders, REFRESH_MS);
	const onVisible = () => {
		if (document.visibilityState === "visible") refreshReminders();
	};
	document.addEventListener("visibilitychange", onVisible);

	return () => {
		window.clearInterval(watch);
		window.clearInterval(reread);
		document.removeEventListener("visibilitychange", onVisible);
		if (timer !== null) window.clearTimeout(timer);
		timer = null;
	};
}
