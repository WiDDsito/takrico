BEGIN;
ALTER TABLE orders ADD COLUMN short_code text;

CREATE UNIQUE INDEX orders_short_code_idx ON orders (short_code) WHERE short_code IS NOT NULL;
COMMIT;
