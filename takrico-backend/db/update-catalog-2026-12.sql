-- Carta de diciembre de 2026 y Menú Oriental.
-- Aplica primero en una rama de pruebas. Conserva las fotos y los productos ajenos a esta carta.
BEGIN;

CREATE TEMP TABLE catalog_update (
  id text PRIMARY KEY,
  category text NOT NULL,
  name text NOT NULL,
  description text,
  sort_order integer NOT NULL,
  offers_sauces boolean NOT NULL,
  base_price_cents integer,
  presentations jsonb,
  CHECK ((base_price_cents IS NULL) <> (presentations IS NULL))
) ON COMMIT DROP;

-- Las presentaciones explícitas tienen el formato [id, etiqueta, precio en céntimos].
-- Una hamburguesa con precio base recibe una segunda presentación con un sol de recargo.
INSERT INTO catalog_update
  (id, category, name, description, sort_order, offers_sauces, base_price_cents, presentations)
VALUES
  -- Salchipapas
  ('salchipapa-clasica', 'Salchipapas', 'Clásica', 'Hot dog ahumado, papas y cremas.', 0, true, 1200, NULL),
  ('salchi-huevo', 'Salchipapas', 'Salchi con huevo', 'Hot dog ahumado, huevo, papas y cremas.', 1, true, 1300, NULL),
  ('salchi-chorizo', 'Salchipapas', 'Salchi chorizo', 'Hot dog ahumado, chorizo, papas y cremas.', 2, true, 1500, NULL),
  ('salchi-burguer', 'Salchipapas', 'Salchi burguer', 'Hot dog ahumado, carne, papas y cremas.', 3, true, 1500, NULL),
  ('salchi-royal', 'Salchipapas', 'Salchi royal', 'Hot dog ahumado, queso, huevo, jamón, papas y cremas.', 4, true, 1700, NULL),
  ('salchi-a-lo-pobre', 'Salchipapas', 'Salchi a lo pobre', 'Hot dog ahumado, plátano, huevo, papas y cremas.', 5, true, 1800, NULL),
  ('salchi-pollo', 'Salchipapas', 'Salchi pollo', 'Hot dog ahumado, pollo, papas y cremas.', 6, true, NULL, '[["en-trozos", "En trozos", 1800], ["deshilachado", "Deshilachado", 1800]]'),
  ('salchi-mix', 'Salchipapas', 'Salchi mix', 'Hot dog ahumado, chorizo, huevo, queso, papas y cremas.', 7, true, 1800, NULL),
  ('ta-k-salchi', 'Salchipapas', 'Ta K Salchi', 'Hot dog ahumado, jamón, pollo en trozos, carne, chorizo, queso, huevo, tocino y papas.', 8, true, 3200, NULL),
  -- Hamburguesas
  ('pan-pollo', 'Hamburguesas', 'Pan con pollo', 'Pollo deshilachado.', 0, true, 900, NULL),
  ('royal-pollo', 'Hamburguesas', 'Royal de pollo', 'Pollo deshilachado, queso, jamón y huevo.', 1, true, 1400, NULL),
  ('hamburguesa-chorizo', 'Hamburguesas', 'Clásica de chorizo', 'Chorizo.', 2, true, 1200, NULL),
  ('hamburguesa-carne', 'Hamburguesas', 'Clásica de carne', 'Carne.', 3, true, 1200, NULL),
  ('hamburguesa-filete', 'Hamburguesas', 'Filete de pollo', 'Filete de pollo.', 4, true, 1200, NULL),
  ('royal-chorizo', 'Hamburguesas', 'Royal de chorizo', 'Chorizo, queso, jamón y huevo.', 5, true, 1600, NULL),
  ('royal-carne', 'Hamburguesas', 'Royal de carne', 'Carne, queso, jamón y huevo.', 6, true, 1600, NULL),
  ('royal-filete', 'Hamburguesas', 'Royal de filete', 'Filete, jamón, queso y huevo.', 7, true, 1600, NULL),
  ('cheese', 'Hamburguesas', 'Cheese', 'Carne y queso.', 8, true, 1400, NULL),
  ('bacon-cheese', 'Hamburguesas', 'Bacon cheese', 'Carne, tocino y queso.', 9, true, 1600, NULL),
  ('hawaiana', 'Hamburguesas', 'Hawaiana', 'Carne, piña y queso.', 10, true, 1600, NULL),
  ('hamburguesa-a-lo-pobre', 'Hamburguesas', 'A lo pobre', 'Carne, huevo y plátano.', 11, true, 1600, NULL),
  ('chori-burguer', 'Hamburguesas', 'Chori burguer', 'Carne, chorizo, jamón, queso y huevo.', 12, true, 1900, NULL),
  ('doble-burguer', 'Hamburguesas', 'Doble burguer', 'Dos carnes, jamón, queso y huevo.', 13, true, 1900, NULL),
  ('ta-k-burguer', 'Hamburguesas', 'Ta K Burguer', 'Carne, chorizo, jamón, queso, huevo y tocino.', 14, true, 2100, NULL),
  -- Broster
  ('broster-huesito', 'Broster', 'Huesito', NULL, 0, true, 1100, NULL),
  ('broster-alita', 'Broster', 'Alita', NULL, 1, true, 1200, NULL),
  ('broster-pierna', 'Broster', 'Pierna', NULL, 2, true, 1300, NULL),
  ('broster-muslo', 'Broster', 'Muslo', NULL, 3, true, 1600, NULL),
  ('broster-pecho', 'Broster', 'Pecho', NULL, 4, true, 1600, NULL),
  -- Salchi-Broster
  ('salchi-hueso', 'Salchi-Broster', 'Salchi hueso', NULL, 0, true, 1400, NULL),
  ('salchi-ala', 'Salchi-Broster', 'Salchi ala', NULL, 1, true, 1500, NULL),
  ('salchi-pierna', 'Salchi-Broster', 'Salchi pierna', NULL, 2, true, 1600, NULL),
  ('salchi-muslo', 'Salchi-Broster', 'Salchi muslo', NULL, 3, true, 1900, NULL),
  ('salchi-pecho', 'Salchi-Broster', 'Salchi pecho', NULL, 4, true, 1900, NULL),
  -- Mostrazos
  ('salchi-chaufa', 'Mostrazos', 'Salchi con chaufa', NULL, 0, true, 1500, NULL),
  ('huesito-chaufa', 'Mostrazos', 'Huesito con chaufa', NULL, 1, true, 1500, NULL),
  ('alita-chaufa', 'Mostrazos', 'Alita con chaufa', NULL, 2, true, 1700, NULL),
  ('pierna-chaufa', 'Mostrazos', 'Pierna con chaufa', NULL, 3, true, 1700, NULL),
  ('muslo-chaufa', 'Mostrazos', 'Muslo con chaufa', NULL, 4, true, 1900, NULL),
  ('pecho-chaufa', 'Mostrazos', 'Pecho con chaufa', NULL, 5, true, 1900, NULL),
  -- Alitas
  ('alitas-bbq', 'Alitas', 'Alitas BBQ', NULL, 0, false, NULL, '[["6-und", "6 UND", 1900], ["12-und", "12 UND", 3600]]'),
  ('alitas-bufalo', 'Alitas', 'Alitas Búfalo', NULL, 1, false, NULL, '[["6-und", "6 UND", 1900], ["12-und", "12 UND", 3600]]'),
  ('alitas-honey-mustard', 'Alitas', 'Alitas Honey Mustard', NULL, 2, false, NULL, '[["6-und", "6 UND", 1900], ["12-und", "12 UND", 3600]]'),
  ('alitas-acevichadas', 'Alitas', 'Alitas Acevichadas', NULL, 3, false, NULL, '[["6-und", "6 UND", 2000], ["12-und", "12 UND", 3800]]'),
  -- Enchiladas
  ('enchilada-hot-dog', 'Enchiladas', 'Hot dog ahumado', NULL, 0, true, 1400, NULL),
  ('enchilada-chorizo', 'Enchiladas', 'Chorizo', NULL, 1, true, 1500, NULL),
  ('enchilada-carne', 'Enchiladas', 'Carne', NULL, 2, true, 1500, NULL),
  ('enchilada-pollo', 'Enchiladas', 'Pollo', NULL, 3, true, NULL, '[["en-trozos", "En trozos", 1700], ["deshilachado", "Deshilachado", 1700]]'),
  ('enchilada-especial-hot-dog', 'Enchiladas', 'Enchilada especial de hot dog', NULL, 4, true, NULL, '[["hawaiana", "Hawaiana", 1600], ["a-lo-pobre", "A lo pobre", 1600]]'),
  ('enchilada-especial-chorizo', 'Enchiladas', 'Enchilada especial de chorizo', NULL, 5, true, NULL, '[["hawaiana", "Hawaiana", 1700], ["a-lo-pobre", "A lo pobre", 1700]]'),
  ('enchilada-especial-carne', 'Enchiladas', 'Enchilada especial de carne', NULL, 6, true, NULL, '[["hawaiana", "Hawaiana", 1700], ["a-lo-pobre", "A lo pobre", 1700]]'),
  ('enchilada-especial-pollo', 'Enchiladas', 'Enchilada especial de pollo', NULL, 7, true, NULL, '[["hawaiana", "Hawaiana", 1900], ["a-lo-pobre", "A lo pobre", 1900]]'),
  ('enchilada-mixta', 'Enchiladas', 'Enchilada Mixta', '2 complementos a tu elección. Indícalos en la nota de esta unidad.', 8, true, 2200, NULL),
  ('enchilada-especial', 'Enchiladas', 'Especial Ta K Rico', 'Carne, chorizo, jamón, hot dog, tocino, queso, huevo, papas y cremas.', 9, true, 2700, NULL),
  -- Filetes y Nuggets
  ('filete-plancha', 'Filetes y Nuggets', 'Filete a la plancha', NULL, 0, true, 1800, NULL),
  ('filete-a-lo-pobre', 'Filetes y Nuggets', 'Filete a lo pobre', NULL, 1, true, 2200, NULL),
  ('mostrito-filete', 'Filetes y Nuggets', 'Mostrito de filete', NULL, 2, true, 2200, NULL),
  ('nuggets', 'Filetes y Nuggets', 'Nuggets', NULL, 3, true, 1500, NULL),
  ('salchi-nuggets', 'Filetes y Nuggets', 'Salchi nuggets', NULL, 4, true, 1700, NULL),
  ('royal-nuggets', 'Filetes y Nuggets', 'Royal nuggets', NULL, 5, true, 2000, NULL),
  ('pollo-crujiente-papas', 'Filetes y Nuggets', 'Pollo crujiente con papas', NULL, 6, true, NULL, '[["2-piezas", "2 piezas", 1800], ["4-piezas", "4 piezas", 3400], ["6-piezas", "6 piezas", 4200], ["8-piezas", "8 piezas", 5500]]'),
  -- Menú Oriental
  ('chaufa-pollo', 'Menú Oriental', 'Chaufa de pollo', 'Arroz chaufa con pollo, tortilla de huevo, cebolla china y salsa de soya.', 0, false, NULL, '[["personal", "Personal", 1800], ["familiar", "Familiar", 3200]]'),
  ('chaufa-carne', 'Menú Oriental', 'Chaufa de carne', 'Arroz chaufa con carne de res, huevo, cebolla china y un toque ahumado.', 1, false, NULL, '[["personal", "Personal", 2200], ["familiar", "Familiar", 3500]]'),
  ('tallarin-chifa', 'Menú Oriental', 'Tallarín chifa', 'Fideos orientales salteados al wok con pollo, verduras frescas y salsa oriental.', 2, false, 2200, NULL),
  ('tallarin-criollo-pollo', 'Menú Oriental', 'Tallarín criollo de pollo', 'Tallarines salteados con pollo, cebolla roja, tomate y un toque de sillao.', 3, false, 2200, NULL),
  ('tallarin-criollo-carne', 'Menú Oriental', 'Tallarín criollo de carne', 'Tallarines salteados con carne, cebolla roja, tomate y un toque de sillao.', 4, false, 2500, NULL),
  ('saltado-pollo', 'Menú Oriental', 'Saltado de pollo', 'Pechuga de pollo salteada al wok con cebolla, tomate y sillao, con papas fritas y arroz blanco.', 5, false, 2200, NULL),
  ('lomo-carne', 'Menú Oriental', 'Lomo de carne', 'Carne de res salteada con cebolla, tomate y especias, con papas fritas y arroz blanco.', 6, false, 2500, NULL),
  -- Extras
  ('caldo-con-presa', 'Extras', 'Caldo de gallina con presa', NULL, 0, false, 1400, NULL),
  ('caldo-sin-presa', 'Extras', 'Caldo de gallina sin presa', NULL, 1, false, 1100, NULL),
  ('papa-rellena', 'Extras', 'Papa rellena', NULL, 2, true, 650, NULL),
  ('papa-rellena-chaufa', 'Extras', 'Papa rellena con chaufa', NULL, 3, true, 1000, NULL),
  ('tequenos-queso', 'Extras', 'Tequeños', 'Rellenos con hot dog y queso.', 4, true, NULL, '[["media-docena", "1/2 Docena", 500], ["docena", "Docena", 1000]]'),
  -- Bebidas
  ('cafe-altomayo', 'Bebidas', 'Café instantáneo (Altomayo)', NULL, 0, false, 350, NULL),
  ('filtrante', 'Bebidas', 'Té, anís, manzanilla (Filtrante)', NULL, 1, false, 250, NULL),
  ('chicha', 'Bebidas', 'Chicha', NULL, 2, false, NULL, '[["personal", "Personal", 300], ["1-l", "1 L", 800]]'),
  ('agua-cielo', 'Bebidas', 'Agua Mineral Cielo', NULL, 3, false, 200, NULL),
  ('gaseosa-600', 'Bebidas', 'Gaseosa personal 500 ml', 'Botella de 500 ml.', 4, false, NULL, '[["inca-kola", "Inca Kola", 400], ["coca-cola", "Coca-Cola", 400]]'),
  ('gordita-inka-cola', 'Bebidas', 'Gaseosa Gordita Inka Cola', NULL, 5, false, 550, NULL),
  ('gaseosa-1-l', 'Bebidas', 'Gaseosa 1 L', NULL, 6, false, NULL, '[["inca-kola", "Inca Kola", 700], ["coca-cola", "Coca-Cola", 700]]'),
  ('gaseosa-1-5-l', 'Bebidas', 'Gaseosa 1.5 L', NULL, 7, false, NULL, '[["inca-kola", "Inca Kola", 1100], ["coca-cola", "Coca-Cola", 1100]]'),
  -- Adicionales
  ('adicional-queso', 'Adicionales', 'Queso', NULL, 0, false, 150, NULL),
  ('adicional-jamon', 'Adicionales', 'Jamón', NULL, 1, false, 150, NULL),
  ('adicional-huevo', 'Adicionales', 'Huevo', NULL, 2, false, 250, NULL),
  ('adicional-tocino', 'Adicionales', 'Tocino', NULL, 3, false, 300, NULL),
  ('adicional-platano', 'Adicionales', 'Plátano', NULL, 4, false, 400, NULL),
  ('adicional-pina', 'Adicionales', 'Piña', NULL, 5, false, 400, NULL),
  ('adicional-hot-dog', 'Adicionales', 'Hot dog ahumado', NULL, 6, false, 500, NULL),
  ('adicional-chorizo', 'Adicionales', 'Chorizo', NULL, 7, false, 600, NULL),
  ('adicional-carne', 'Adicionales', 'Carne', NULL, 8, false, 600, NULL),
  ('adicional-pollo', 'Adicionales', 'Pollo deshilachado', NULL, 9, false, 600, NULL),
  ('adicional-filete', 'Adicionales', 'Filete de pollo', NULL, 10, false, 700, NULL),
  ('adicional-arroz-chaufa', 'Adicionales', 'Porción arroz chaufa', NULL, 11, false, 500, NULL);

INSERT INTO menu_products (id, category, name, description, sort_order, is_available)
SELECT id, category, name, description, sort_order, true
FROM catalog_update
ON CONFLICT (id) DO UPDATE SET
  category = EXCLUDED.category,
  name = EXCLUDED.name,
  description = COALESCE(EXCLUDED.description, menu_products.description),
  sort_order = EXCLUDED.sort_order,
  is_available = EXCLUDED.is_available;

UPDATE menu_products SET is_available = false
WHERE id IN ('hamburguesa-pollo-crujiente', 'royal-crujiente', 'pepsi-jumbo', 'pepsi-1-l');

CREATE TEMP TABLE catalog_options ON COMMIT DROP AS
SELECT product.id AS product_id, item.option->>0 AS id, item.option->>1 AS label,
  (item.option->>2)::integer AS price_cents, (item.position - 1)::integer AS sort_order
FROM catalog_update AS product
CROSS JOIN LATERAL jsonb_array_elements(
  COALESCE(product.presentations, CASE
    WHEN product.category = 'Hamburguesas' THEN jsonb_build_array(
      jsonb_build_array('unica', 'Sin papas', product.base_price_cents),
      jsonb_build_array('con-papas', 'Con papas fritas', product.base_price_cents + 100))
    ELSE jsonb_build_array(jsonb_build_array('unica', NULL, product.base_price_cents))
  END)
) WITH ORDINALITY AS item(option, position);

INSERT INTO menu_presentations (product_id, id, label, price_cents, sort_order)
SELECT product_id, id, label, price_cents, sort_order
FROM catalog_options
ON CONFLICT (product_id, id) DO UPDATE SET
  label = EXCLUDED.label, price_cents = EXCLUDED.price_cents, sort_order = EXCLUDED.sort_order;

DELETE FROM menu_presentations AS previous
USING catalog_update AS product
WHERE previous.product_id = product.id
  AND NOT EXISTS (
    SELECT 1 FROM catalog_options AS current
    WHERE current.product_id = previous.product_id AND current.id = previous.id
  );

CREATE TEMP TABLE catalog_sauce_names (name text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO catalog_sauce_names VALUES
  ('Mayonesa'), ('Mostaza'), ('Ketchup'), ('Golf'), ('Ají pollero'),
  ('BBQ'), ('Cabanossi'), ('Tártara'), ('Aceituna');

-- Reutiliza los nombres canónicos aun cuando un local haya generado sus propios IDs.
INSERT INTO menu_sauces (id, name)
SELECT gen_random_uuid()::text, name FROM catalog_sauce_names
ON CONFLICT (name) DO NOTHING;

DELETE FROM menu_product_sauces AS previous
USING catalog_update AS product
WHERE previous.product_id = product.id
  AND (NOT product.offers_sauces OR NOT EXISTS (
    SELECT 1
    FROM menu_sauces AS sauce JOIN catalog_sauce_names AS desired ON desired.name = sauce.name
    WHERE sauce.id = previous.sauce_id
  ));

INSERT INTO menu_product_sauces (product_id, sauce_id)
SELECT product.id, sauce.id
FROM catalog_update AS product
CROSS JOIN (SELECT sauce.id FROM menu_sauces AS sauce JOIN catalog_sauce_names AS desired USING (name)) AS sauce
WHERE product.offers_sauces
ON CONFLICT (product_id, sauce_id) DO NOTHING;

COMMIT;
