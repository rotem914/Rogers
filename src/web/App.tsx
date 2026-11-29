/* The three addresses Rogers has.
 *
 * Home is the project grid, /p/:id is one project's list of notes, /n/:id is
 * one note on its own page. Each is a real address, so a note can be opened
 * directly, reloaded, or kept in a tab.
 *
 * The router type is a platform decision, not a preference: real paths need a
 * server that answers every address with the app shell, which the Worker does.
 * A bundled desktop build loads from a file and only hash addresses survive a
 * reload there, so plan step 8 flips this by changing platform.ts alone. */

import { useEffect } from "react";
import { BrowserRouter, HashRouter, Link, Route, Routes } from "react-router";
import { usePathRouting } from "./platform/platform";
import { backfillThumbnails } from "./lib/upload";
import { startReminders } from "./lib/reminders";
import { Home } from "./pages/Home";
import { Project } from "./pages/Project";
import { Note } from "./pages/Note";
import { ReminderCards } from "./components/ReminderCards";

const Router = usePathRouting ? BrowserRouter : HashRouter;

/** How long the app has been open before the picture backfill may start. */
const BACKFILL_DELAY_MS = 3000;

function App() {
	/* Old pictures get their small copies in the background, once the screen
	   the visit opened on has long since painted. */
	useEffect(() => {
		const timer = window.setTimeout(() => void backfillThumbnails(), BACKFILL_DELAY_MS);
		return () => window.clearTimeout(timer);
	}, []);

	/* The reminders' clock runs for as long as any screen is open, so a note's
	   reminder shows whichever screen Rogers happens to be on. */
	useEffect(() => startReminders(), []);

	return (
		<Router>
			<div className="min-h-screen bg-bg text-text">
				<Routes>
					<Route path="/" element={<Home />} />
					<Route path="/p/:id" element={<Project />} />
					<Route path="/n/:id" element={<Note />} />
					<Route path="*" element={<NotFound />} />
				</Routes>
				{/* Outside the screens, so the cards stay put while the screens change. */}
				<ReminderCards />
			</div>
		</Router>
	);
}

/* An address that matches nothing. The Worker returns the app shell for every
 * path, so a typo lands here rather than on a server error page. */
function NotFound() {
	return (
		<main className="mx-auto max-w-2xl px-4 py-10">
			<p className="text-muted">That address does not exist.</p>
			<Link className="mt-6 inline-block text-accent hover:underline" to="/">
				Back to Rogers
			</Link>
		</main>
	);
}

export default App;
