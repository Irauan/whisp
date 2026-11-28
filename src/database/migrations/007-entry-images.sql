-- Aether database, version 7: the images of a user message (story S2 of milestone m1b-next-step).
-- The bytes of a pasted image live here, one row per image, in the order of the thumbnails. The `user`
-- entry names its images by ID (`images` in its JSON). Deleting an entry or a session deletes its
-- images (`entries` already cascades from `sessions`). The table has no file path: the renderer
-- never names a file.
CREATE TABLE entry_images (
  id         TEXT PRIMARY KEY,
  entry_id   TEXT NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  mime_type  TEXT NOT NULL,
  bytes      BLOB NOT NULL,
  UNIQUE (entry_id, position)
) STRICT;
