BEGIN;
ALTER TABLE users ADD COLUMN name text;
UPDATE users SET name = username WHERE name IS NULL;
COMMIT;
