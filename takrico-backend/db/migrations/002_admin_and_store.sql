BEGIN;

ALTER TABLE store_settings
  ADD COLUMN location_url text NOT NULL DEFAULT 'https://share.google/kPSuuijWTMnOsKsER',
  ADD COLUMN whatsapp_phone text NOT NULL DEFAULT '+51991540729',
  ADD COLUMN menu_text text NOT NULL DEFAULT '',
  ADD COLUMN menu_image_url text,
  ADD CONSTRAINT whatsapp_phone_format CHECK (whatsapp_phone ~ '^\+51[0-9]{9}$');

ALTER TABLE menu_products ADD COLUMN image_url text;

CREATE TABLE admin_sessions (
  token_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);

CREATE INDEX admin_sessions_expiry ON admin_sessions (expires_at);

COMMIT;
