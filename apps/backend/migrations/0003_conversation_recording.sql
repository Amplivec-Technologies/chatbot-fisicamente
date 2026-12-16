ALTER TABLE requests ADD COLUMN status TEXT NOT NULL DEFAULT 'completed'
  CHECK (status IN ('processing', 'completed', 'failed'));

ALTER TABLE requests ADD COLUMN error_code TEXT;

ALTER TABLE requests ADD COLUMN error_source TEXT;

ALTER TABLE requests ADD COLUMN error_retryable INTEGER
  CHECK (error_retryable IN (0, 1));

ALTER TABLE requests ADD COLUMN finished_at TEXT;

CREATE UNIQUE INDEX one_processing_request_per_conversation
  ON requests (conversation_id) WHERE status = 'processing';

CREATE INDEX requests_by_status
  ON requests (status, recorded_at);

CREATE TABLE request_knowledge_resources (
  request_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position >= 0),
  resource_id TEXT NOT NULL CHECK (length(trim(resource_id)) > 0),
  metadata_json TEXT CHECK (
    metadata_json IS NULL OR json_valid(metadata_json)
  ),
  PRIMARY KEY (request_id, position),
  FOREIGN KEY (request_id) REFERENCES requests (id) ON DELETE CASCADE
) STRICT;
