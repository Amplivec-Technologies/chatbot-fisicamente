ALTER TABLE conversations ADD COLUMN provider_name TEXT;
ALTER TABLE conversations ADD COLUMN provider_model TEXT;

-- Las conversaciones anteriores son de prueba. Las solicitudes y mensajes se borran en cascada.
DELETE FROM conversations;

CREATE TRIGGER conversation_provider_on_insert
BEFORE INSERT ON conversations
WHEN (NEW.provider_name IS NULL) <> (NEW.provider_model IS NULL)
  OR length(trim(NEW.provider_name)) = 0 OR length(trim(NEW.provider_model)) = 0
BEGIN
  SELECT RAISE(ABORT, 'Invalid conversation provider');
END;

-- Conserva la selección de los turnos que termine el Worker anterior durante el despliegue.
CREATE TRIGGER conversation_provider_during_deploy
AFTER UPDATE OF provider_name, provider_model ON requests
WHEN NEW.status = 'completed'
  AND length(trim(NEW.provider_name)) > 0 AND length(trim(NEW.provider_model)) > 0
BEGIN
  UPDATE conversations
  SET provider_name = NEW.provider_name, provider_model = NEW.provider_model
  WHERE id = NEW.conversation_id AND provider_name IS NULL;
END;
CREATE TRIGGER conversation_provider_on_update
BEFORE UPDATE OF provider_name, provider_model ON conversations
WHEN (NEW.provider_name IS NULL) <> (NEW.provider_model IS NULL)
  OR length(trim(NEW.provider_name)) = 0 OR length(trim(NEW.provider_model)) = 0
  OR (OLD.provider_name IS NOT NULL AND (
    NEW.provider_name IS NOT OLD.provider_name OR NEW.provider_model IS NOT OLD.provider_model
  ))
BEGIN
  SELECT RAISE(ABORT, 'Immutable conversation provider');
END;

