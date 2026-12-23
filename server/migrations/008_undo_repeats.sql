-- Completing a repeating to-do creates its next occurrence. Remember which one,
-- so unchecking it can take that occurrence back and carry on repeating.
ALTER TABLE tasks ADD COLUMN next_task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL;
