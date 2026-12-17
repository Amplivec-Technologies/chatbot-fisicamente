CREATE INDEX conversations_by_session_creation
  ON conversations (session_id, created_at DESC, id DESC);
