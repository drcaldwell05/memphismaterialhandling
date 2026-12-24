CREATE TABLE IF NOT EXISTS mmh_signature_versions (
  draft_id TEXT NOT NULL REFERENCES mmh_signature_drafts(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  profile TEXT NOT NULL CHECK (json_valid(profile)),
  updated_at TEXT NOT NULL,
  prepared_at TEXT,
  PRIMARY KEY (draft_id, version)
);

CREATE TRIGGER IF NOT EXISTS mmh_signature_version_created
AFTER INSERT ON mmh_signature_drafts
BEGIN
  INSERT INTO mmh_signature_versions (draft_id, version, profile, updated_at)
  VALUES (NEW.id, NEW.version, NEW.profile, NEW.updated_at);
END;

CREATE TRIGGER IF NOT EXISTS mmh_signature_version_saved
AFTER UPDATE OF version ON mmh_signature_drafts
WHEN NEW.version <> OLD.version
BEGIN
  INSERT INTO mmh_signature_versions (draft_id, version, profile, updated_at)
  VALUES (NEW.id, NEW.version, NEW.profile, NEW.updated_at);
END;

INSERT INTO mmh_signature_versions (draft_id, version, profile, updated_at)
SELECT id, version, profile, updated_at FROM mmh_signature_drafts WHERE true
ON CONFLICT (draft_id, version) DO NOTHING;
