/* The reminders that were shown and not closed yet, as small cards stacked in
 * the bottom right corner of every screen.
 *
 * Each card says what its notification said, the note's title, and stays until
 * it is closed. The newest sits lowest, nearest the corner, and one that
 * arrives while the window is open slides in from the right edge; the ones
 * already up when the window opened are simply there.
 *
 * A click on a card opens its note. That is a way out of whatever screen is
 * open, so it goes through `beforeLeaving`: a note being edited saves first,
 * exactly as it does behind its own back arrow.
 *
 * It sits under the error toast, which matters more, and under the picture
 * window. Rendered once, by the app, outside the screens. */

import { useSyncExternalStore, type MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import type { ShownReminder } from "../../shared/types";
import {
	cardIsNew,
	dismissCard,
	getCards,
	reminderLabel,
	subscribeCards,
} from "../lib/reminders";
import { beforeLeaving } from "../lib/leave";
import { CloseIcon } from "./Icons";

export function ReminderCards() {
	const cards = useSyncExternalStore(subscribeCards, getCards);
	if (cards.length === 0) return null;

	return (
		<div
			/* A role named out loud: the note page tells a click on a control from
			   one on the bare page by looking for a role, and a click in here must
			   never be taken for one on the page. Clicks between and around the
			   cards fall through to the screen; only the cards take them. */
			role="region"
			aria-label="Reminders"
			aria-live="polite"
			className="pointer-events-none fixed right-2 bottom-2 z-20 flex max-h-[calc(100dvh-16px)] w-[336px] max-w-[calc(100vw-16px)] flex-col gap-2 overflow-x-hidden overflow-y-auto p-2"
		>
			{cards.map((card) => (
				<Card key={`${card.id} ${card.remindedAt}`} card={card} />
			))}
		</div>
	);
}

function Card({ card }: { card: ShownReminder }) {
	const navigate = useNavigate();
	const location = useLocation();
	const to = `/n/${card.id}`;

	/* Middle click and modifier clicks are left to the browser, so opening the
	   note in a new tab still works. */
	function open(event: MouseEvent<HTMLAnchorElement>) {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		/* Already on this note: nowhere to go, and nothing to finish. */
		if (location.pathname === to) return;
		void beforeLeaving().then(() => void navigate(to));
	}

	return (
		<div
			className={`pointer-events-auto flex items-start gap-2 rounded-card border border-border bg-surface py-2 pr-2 pl-4 shadow-raised ${
				cardIsNew(card) ? "motion-safe:animate-[card-in_200ms_ease-out]" : ""
			}`}
		>
			<Link
				to={to}
				onClick={open}
				dir="auto"
				className="bidi line-clamp-2 min-w-0 flex-1 self-center text-sm font-medium break-words text-text hover:underline"
			>
				{reminderLabel(card) || "Empty note"}
			</Link>
			<button
				type="button"
				aria-label="Close"
				onClick={(event) => {
					/* Focus goes to the next card's own close button, or the one
					   before, so closing several from the keyboard is one key each
					   and the last close does not strand focus on a removed button
					   while cards remain. */
					const own = event.currentTarget.parentElement;
					const neighbour = own?.nextElementSibling ?? own?.previousElementSibling;
					dismissCard(card);
					neighbour?.querySelector("button")?.focus();
				}}
				className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-card text-muted hover:bg-surface-hover hover:text-text"
			>
				<CloseIcon />
			</button>
		</div>
	);
}
