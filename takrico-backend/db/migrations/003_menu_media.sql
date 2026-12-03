BEGIN;
CREATE TABLE menu_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  checksum text NOT NULL UNIQUE,
  image_bytes bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
