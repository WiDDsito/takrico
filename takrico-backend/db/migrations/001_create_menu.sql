BEGIN;

CREATE TABLE store_settings (
  id smallint PRIMARY KEY CHECK (id = 1),
  is_open boolean NOT NULL DEFAULT false
);

INSERT INTO store_settings (id) VALUES (1);

CREATE TABLE menu_products (
  id text PRIMARY KEY,
  category text NOT NULL CHECK (btrim(category) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  description text,
  is_available boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE menu_presentations (
  product_id text NOT NULL REFERENCES menu_products (id) ON DELETE CASCADE,
  id text NOT NULL,
  label text CHECK (btrim(label) <> ''),
  price_cents integer NOT NULL CHECK (price_cents > 0),
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, id)
);

CREATE TABLE menu_sauces (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (btrim(name) <> '')
);

CREATE TABLE menu_product_sauces (
  product_id text NOT NULL REFERENCES menu_products (id) ON DELETE CASCADE,
  sauce_id text NOT NULL REFERENCES menu_sauces (id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, sauce_id)
);

COMMIT;
