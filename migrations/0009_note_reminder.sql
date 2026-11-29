-- Rogers, ninth migration: a note can carry a reminder time.
--
-- Additive, like every migration here. One nullable column, no default, and no
-- existing row is read or rewritten.
--
-- `notes.remind_at` is the moment the reminder is due, an ISO timestamp in UTC,
-- the same form every other time in this table takes. Null means no reminder,
-- which is what every note that existed before this migration reads as. It is
-- set from the note page and put back to null the moment an open Rogers window
-- shows the notification, so a reminder fires once and a reload cannot fire it
-- again.

ALTER TABLE notes ADD COLUMN remind_at TEXT;
