CREATE TABLE sessions (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 128),
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
) STRICT;

CREATE TABLE conversations (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 128),
  session_id TEXT NOT NULL,
  last_request_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (id, session_id),
  FOREIGN KEY (session_id) REFERENCES sessions (id) ON DELETE CASCADE,
  FOREIGN KEY (last_request_id, id) REFERENCES requests (id, conversation_id)
) STRICT;

CREATE TABLE requests (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 128),
  conversation_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  instruction_version TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  provider_model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0),
  total_tokens INTEGER NOT NULL CHECK (
    total_tokens >= 0 AND total_tokens = input_tokens + output_tokens
  ),
  recorded_at TEXT NOT NULL,
  UNIQUE (id, conversation_id),
  FOREIGN KEY (conversation_id, session_id)
    REFERENCES conversations (id, session_id) ON DELETE CASCADE
) STRICT;

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL,
  request_id TEXT,
  sequence INTEGER NOT NULL CHECK (sequence >= 0),
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL CHECK (length(trim(content)) > 0),
  recorded_at TEXT NOT NULL,
  UNIQUE (conversation_id, sequence),
  FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
  FOREIGN KEY (request_id, conversation_id)
    REFERENCES requests (id, conversation_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX conversations_by_session
  ON conversations (session_id, updated_at DESC);

CREATE INDEX requests_by_conversation
  ON requests (conversation_id, recorded_at, id);

CREATE INDEX messages_by_request
  ON messages (request_id) WHERE request_id IS NOT NULL;
