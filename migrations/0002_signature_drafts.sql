CREATE TABLE IF NOT EXISTS mmh_signature_drafts (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  profile TEXT NOT NULL CHECK (json_valid(profile)),
  original TEXT NOT NULL CHECK (json_valid(original)),
  version INTEGER NOT NULL CHECK (version > 0),
  updated_at TEXT NOT NULL
);
