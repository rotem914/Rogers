/* Leaving a screen that has something to finish first.
 *
 * The note page saves on the way out of its own back arrow: it waits for
 * pictures still uploading, sends what was typed, and discards a note left
 * empty. A link that lives outside that page, such as a reminder card, would
 * walk straight past all of it. So the page registers that work here, and
 * anything that navigates from outside calls `beforeLeaving` first.
 *
 * One screen at a time has something to finish, so one slot is enough. A
 * screen with nothing registered costs the caller nothing. */

type Settle = () => Promise<void>;

let current: Settle | null = null;

/** Register the work to finish before this screen is left. Returns the way to
    take it back, for when the screen goes away by itself. */
export function onLeaving(settle: Settle): () => void {
	current = settle;
	return () => {
		if (current === settle) current = null;
	};
}

/** Finish whatever the open screen has to finish. Never throws: a save that
    fails parks the text itself, and the navigation must still happen. */
export async function beforeLeaving(): Promise<void> {
	try {
		await current?.();
	} catch {
		/* The screen keeps its own rescue; leaving is not held hostage to it. */
	}
}
