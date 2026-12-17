CREATE INDEX conversations_by_creation
  ON conversations (created_at DESC, id DESC);
