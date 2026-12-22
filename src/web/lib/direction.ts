/* Pushing paragraphs right or left from the keyboard.
 *
 * Each paragraph of a note takes its direction from its own first letter: the
 * `bidi` class, `unicode-bidi: plaintext`. Ctrl+Shift overrules that for the
 * paragraph the caret stands in, or for every paragraph a selection touches,
 * the way most Windows programs do it, Rotem's call of 2026-12-23: the Shift
 * on the right of the keyboard pushes them right, the one on the left pushes
 * them left, with either Ctrl.
 *
 * The override is an invisible direction mark at the start of the paragraph,
 * RLM for right and LRM for left. Plaintext reads it as the paragraph's first
 * letter, so the paragraph turns and aligns with it, in the editor and in the
 * list alike. It is part of the text, so it is saved, undone and remembered
 * exactly the way typing is, and nothing else has to store it. A mark that
 * would only repeat what the first letter already says is taken out instead,
 * so a note carries marks only where they change something. */

export type Direction = "rtl" | "ltr";

const RLM = "‏";
const LRM = "‎";
const MARKS = /[‎‏]/g;
const LETTER = /\p{L}/u;
const RTL_LETTER = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

/** The text as the eye reads it, without the direction marks. */
export function unmarked(text: string): string {
	return text.replace(MARKS, "");
}

/** True when the text holds nothing but spaces and direction marks. A title or
 *  a note that is empty to the eye is empty to the app too, so a mark left
 *  behind by deleting the words around it never keeps an empty note alive. */
export function blank(text: string): boolean {
	return unmarked(text).trim() === "";
}

/** The way a paragraph turns on its own: by a mark, or by its first letter.
 *  Null when it has neither. */
function natural(paragraph: string): Direction | null {
	for (const char of paragraph) {
		if (char === RLM) return "rtl";
		if (char === LRM) return "ltr";
		if (LETTER.test(char)) return RTL_LETTER.test(char) ? "rtl" : "ltr";
	}
	return null;
}

/** The text with the caret's paragraph, or every paragraph the selection
 *  touches, turned one way, and the selection moved along so it covers the
 *  same words. Null when nothing would change. A selection inside one
 *  paragraph turns all of it, since a line aligns as one. A blank paragraph
 *  inside a selection is left alone, it has nothing to show; one the caret
 *  stands on is turned, for the words about to be typed there. */
export function redirect(
	text: string,
	start: number,
	end: number,
	direction: Direction,
): { text: string; start: number; end: number } | null {
	const caret = start === end;
	const mark = direction === "rtl" ? RLM : LRM;
	let out = "";
	let copied = 0;
	let changed = false;
	let nextStart = start;
	let nextEnd = end;
	for (let from = 0; ; ) {
		const newline = text.indexOf("\n", from);
		const to = newline === -1 ? text.length : newline;
		/* Touched when the caret stands in it, or when a selected character is in
		   it, its own line break included. */
		const last = newline === -1 && !caret ? to - 1 : to;
		if (start <= last && (caret ? end >= from : end > from)) {
			const has = text[from] === RLM || text[from] === LRM ? text[from] : "";
			const rest = text.slice(from + has.length, to);
			const want = natural(rest) === direction ? "" : mark;
			if ((caret || !blank(rest)) && want !== has) {
				out += text.slice(copied, from) + want;
				copied = from + has.length;
				changed = true;
				/* A mark put in sits before the caret, so typing goes after it; a
				   mark taken out pulls everything after it back by one. */
				if (want.length > has.length) {
					if (start >= from) nextStart += 1;
					if (end >= from) nextEnd += 1;
				} else if (want.length < has.length) {
					if (start > from) nextStart -= 1;
					if (end > from) nextEnd -= 1;
				}
			}
		}
		if (newline === -1) break;
		from = newline + 1;
	}
	if (!changed) return null;
	return { text: out + text.slice(copied), start: nextStart, end: nextEnd };
}

/** Turns the caret's paragraph, or the selected ones, in `field`. `write`
 *  takes the new text and must have it on screen before it returns, through
 *  `flushSync`, because the selection is put back onto that text straight
 *  after. */
export function moveSelection(
	field: HTMLInputElement | HTMLTextAreaElement,
	direction: Direction,
	write: (text: string) => void,
): void {
	const next = redirect(field.value, field.selectionStart ?? 0, field.selectionEnd ?? 0, direction);
	if (next === null) return;
	const way = field.selectionDirection ?? undefined;
	write(next.text);
	field.setSelectionRange(next.start, next.end, way);
}

/* The keys. The pair counts when it is pressed and let go with no other key in
   between, the way Windows reads its own Ctrl+Shift, so Ctrl+Shift+Z, a
   Shift+arrow selection and a typed capital never count. Only the press of
   Shift says which side it is on, so that is remembered until it is let go,
   and Ctrl may come before it or after. One listener for the whole app, so an
   editor that renders in the middle of a press does not lose the press. */

type Listener = (direction: Direction) => void;
const listeners = new Set<Listener>();
const MODIFIERS = new Set(["Shift", "Alt", "Control"]);
/** The way the Shift now held down points, by its side of the keyboard. */
let side: Direction | null = null;
let held: Direction | null = null;
let installed = false;

function pair(event: KeyboardEvent): Direction | null {
	if (event.key === "Shift") {
		side = event.location === KeyboardEvent.DOM_KEY_LOCATION_RIGHT ? "rtl" : "ltr";
	}
	const pressed = event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey;
	return pressed ? side : null;
}

function onDown(event: KeyboardEvent): void {
	if (!MODIFIERS.has(event.key)) held = null;
	else if (!event.repeat) held = pair(event);
}

function onUp(event: KeyboardEvent): void {
	if (event.key === "Shift") side = null;
	if (held === null || !MODIFIERS.has(event.key)) return;
	const direction = held;
	held = null;
	for (const listener of listeners) listener(direction);
}

function drop(): void {
	held = null;
}

/** The window lost the keyboard, so a Shift let go meanwhile is never seen. */
function forget(): void {
	side = null;
	held = null;
}

/** Calls `listener` each time Ctrl+Shift is pressed, with the way it points.
 *  Returns the function that stops it. */
export function onDirectionKeys(listener: Listener): () => void {
	if (!installed) {
		installed = true;
		document.addEventListener("keydown", onDown, true);
		document.addEventListener("keyup", onUp, true);
		document.addEventListener("pointerdown", drop, true);
		window.addEventListener("blur", forget);
	}
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
