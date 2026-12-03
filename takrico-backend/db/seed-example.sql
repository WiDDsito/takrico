BEGIN;

INSERT INTO menu_products (id, category, name, description, is_available)
VALUES
  ('chaufa-pollo', 'Extras', 'Chaufa de pollo', NULL, true),
  ('chaufa-carne', 'Extras', 'Chaufa de carne', NULL, true),
  ('pollo-crujiente-papas', 'Filetes y Nuggets', 'Pollo crujiente con papas', NULL, true),
  ('salchipapa-clasica', 'Salchipapas', 'Clásica', 'Hot dog ahumado, papas y cremas', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO menu_presentations (product_id, id, label, price_cents, sort_order)
VALUES
  ('chaufa-pollo', 'personal', 'Personal', 1600, 0),
  ('chaufa-pollo', 'familiar', 'Familiar', 3000, 1),
  ('chaufa-carne', 'personal', 'Personal', 1900, 0),
  ('chaufa-carne', 'familiar', 'Familiar', 3500, 1),
  ('pollo-crujiente-papas', '2-piezas', '2 piezas', 1800, 0),
  ('pollo-crujiente-papas', '4-piezas', '4 piezas', 3400, 1),
  ('pollo-crujiente-papas', '6-piezas', '6 piezas', 4200, 2),
  ('pollo-crujiente-papas', '8-piezas', '8 piezas', 5500, 3),
  ('salchipapa-clasica', 'unica', NULL, 800, 0)
ON CONFLICT (product_id, id) DO NOTHING;

COMMIT;
