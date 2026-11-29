-- Rogers, tenth migration: a reminder that was shown stays on screen until closed.
--
-- Additive, like every migration here. One nullable column, no default, and no
-- existing row is read or rewritten.
--
-- `notes.reminded_at` is the moment a note's reminder was shown, an ISO
-- timestamp in UTC. It is written by the same statement that clears
-- `remind_at`, so a reminder is always in exactly one of two places: waiting,
-- or shown. While it is set, every open Rogers window draws a card for the
-- note; closing the card puts it back to null. Null means no card, which is
-- what every note that existed before this migration reads as.

ALTER TABLE notes ADD COLUMN reminded_at TEXT;
