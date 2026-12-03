BEGIN;
CREATE TABLE roles (
  name text PRIMARY KEY,
  permissions text[] NOT NULL DEFAULT '{}'
);
INSERT INTO roles VALUES ('ADMIN', ARRAY['orders:read_all','orders:update_status']);
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL REFERENCES roles(name)
);
CREATE TABLE refresh_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON refresh_sessions(expires_at);
CREATE TYPE order_status AS ENUM ('RECIBIDO','EN_PREPARACION','LISTO_PARA_RECOGER','EN_CAMINO','ENTREGADO');
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_hash text NOT NULL UNIQUE,
  payload_hash text NOT NULL,
  tracking_hash text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('pickup','delivery')),
  status order_status NOT NULL DEFAULT 'RECIBIDO',
  customer text NOT NULL,
  details jsonb NOT NULL,
  total_cents bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status <> 'EN_CAMINO' OR mode='delivery') AND (status <> 'LISTO_PARA_RECOGER' OR mode='pickup'))
);
CREATE INDEX ON orders(created_at DESC,id);
CREATE FUNCTION notify_order_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('takrico_orders', NEW.id::text);
  RETURN NEW;
END $$;
CREATE TRIGGER order_changed AFTER INSERT OR UPDATE OF status ON orders
FOR EACH ROW EXECUTE FUNCTION notify_order_change();
COMMIT;
