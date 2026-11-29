/* The small icons, on a note's bar and on a reminder card: 16 by 16, drawn on
 * a 16 grid.
 *
 * Line art in the text's own colour, so a button tints its icon the way it
 * tints a word: muted at rest, the accent when it is on. Each is decoration;
 * the button around it carries the name. */

import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
	return (
		<svg
			viewBox="0 0 16 16"
			aria-hidden="true"
			className="size-4"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			{children}
		</svg>
	);
}

/** A picture: a frame, a sun, a hill. */
export function ImageIcon() {
	return (
		<Icon>
			<rect x="2.25" y="2.75" width="11.5" height="10.5" rx="2" />
			<circle cx="5.75" cy="6.25" r="1" />
			<path d="m13.75 10.25-3.25-3.25-6.5 6.25" />
		</Icon>
	);
}

/** A calendar page: a frame, two rings, the line under the month. */
export function CalendarIcon() {
	return (
		<Icon>
			<rect x="2.25" y="3.25" width="11.5" height="10.5" rx="2" />
			<path d="M5.25 1.75v3M10.75 1.75v3M2.25 6.75h11.5" />
		</Icon>
	);
}

/** A pushpin, leaning. Its body fills when the note is pinned. */
export function PinIcon({ filled }: { filled: boolean }) {
	return (
		<Icon>
			<g transform="rotate(45 8 8)">
				<path d="M5 2.25h6M8 9.75v4.5" />
				<path
					d="M6.25 2.25h3.5v4.25l2 3.25h-7.5l2-3.25z"
					fill={filled ? "currentColor" : "none"}
				/>
			</g>
		</Icon>
	);
}

/** A cross, for closing. */
export function CloseIcon() {
	return (
		<Icon>
			<path d="m4 4 8 8M12 4l-8 8" />
		</Icon>
	);
}

/** Three dots in a row, for a menu. */
export function DotsIcon() {
	return (
		<Icon>
			<g fill="currentColor" stroke="none">
				<circle cx="3" cy="8" r="1.25" />
				<circle cx="8" cy="8" r="1.25" />
				<circle cx="13" cy="8" r="1.25" />
			</g>
		</Icon>
	);
}
