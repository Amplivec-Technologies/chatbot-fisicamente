CREATE UNIQUE INDEX messages_by_request_role
  ON messages (request_id, role) WHERE request_id IS NOT NULL;
