-- Seed data for Restaurante management system

-- Categories
INSERT INTO categories (id, name, description) VALUES
  ('c0000001-0000-0000-0000-000000000001', 'Entradas', 'Aperitivos y entradas'),
  ('c0000001-0000-0000-0000-000000000002', 'Platos Fuertes', 'Platos principales'),
  ('c0000001-0000-0000-0000-000000000003', 'Bebidas', 'Refrescos, jugos y licores'),
  ('c0000001-0000-0000-0000-000000000004', 'Postres', 'Dulces y postres'),
  ('c0000001-0000-0000-0000-000000000005', 'Promociones', 'Combos y ofertas especiales');

-- Products
INSERT INTO products (id, code, name, description, price, category_id, iva_percentage) VALUES
  ('p0000001-0000-0000-0000-000000000001', 'ENT-001', 'Ceviche Clásico', 'Ceviche de pescado con limón y cebolla', 28000, 'c0000001-0000-0000-0000-000000000001', 19.00),
  ('p0000001-0000-0000-0000-000000000002', 'ENT-002', 'Empanadas (x3)', 'Empanadas de carne con chimichurri', 15000, 'c0000001-0000-0000-0000-000000000001', 19.00),
  ('p0000001-0000-0000-0000-000000000003', 'ENT-003', 'Patacones con Hogao', 'Patacones verdes con hogao tradicional', 12000, 'c0000001-0000-0000-0000-000000000001', 19.00),
  ('p0000001-0000-0000-0000-000000000004', 'PF-001', 'Bandeja Paisa', 'Frijoles, arroz, carne molida, chicharrón, huevo, plátano, aguacate', 32000, 'c0000001-0000-0000-0000-000000000002', 19.00),
  ('p0000001-0000-0000-0000-000000000005', 'PF-002', 'Mojarra Frita', 'Mojarra frita con patacones, arroz y ensalada', 29000, 'c0000001-0000-0000-0000-000000000002', 19.00),
  ('p0000001-0000-0000-0000-000000000006', 'PF-003', 'Ajiaco Santafereño', 'Ajiaco con pollo, crema de leche y alcaparras', 26000, 'c0000001-0000-0000-0000-000000000002', 19.00),
  ('p0000001-0000-0000-0000-000000000007', 'PF-004', 'Lomo al Trapo', 'Lomo envuelto en tela cocinado a la parrilla', 45000, 'c0000001-0000-0000-0000-000000000002', 19.00),
  ('p0000001-0000-0000-0000-000000000008', 'PF-005', 'Pasta Alfredo con Camarones', 'Pasta fettuccine con salsa alfredo y camarones salteados', 35000, 'c0000001-0000-0000-0000-000000000002', 19.00),
  ('p0000001-0000-0000-0000-000000000009', 'BEB-001', 'Limonada Natural', 'Limonada natural con hierbabuena', 7000, 'c0000001-0000-0000-0000-000000000003', 19.00),
  ('p0000001-0000-0000-0000-000000000010', 'BEB-002', 'Jugo de Lulo', 'Jugo natural de lulo', 8000, 'c0000001-0000-0000-0000-000000000003', 19.00),
  ('p0000001-0000-0000-0000-000000000011', 'BEB-003', 'Cerveza Club Colombia', 'Cerveza Club Colombia 330ml', 6000, 'c0000001-0000-0000-0000-000000000003', 19.00),
  ('p0000001-0000-0000-0000-000000000012', 'BEB-004', 'Gaseosa Coca-Cola', 'Coca-Cola personal 350ml', 4000, 'c0000001-0000-0000-0000-000000000003', 19.00),
  ('p0000001-0000-0000-0000-000000000013', 'BEB-005', 'Café Colombiano', 'Tinto colombiano recién colado', 4000, 'c0000001-0000-0000-0000-000000000003', 19.00),
  ('p0000001-0000-0000-0000-000000000014', 'POS-001', 'Flan de Caramelo', 'Flan casero con caramelo líquido', 10000, 'c0000001-0000-0000-0000-000000000004', 19.00),
  ('p0000001-0000-0000-0000-000000000015', 'POS-002', 'Tres Leches', 'Pastel de tres leches con crema chantillí', 12000, 'c0000001-0000-0000-0000-000000000004', 19.00),
  ('p0000001-0000-0000-0000-000000000016', 'POS-003', 'Brownie con Helado', 'Brownie de chocolate con helado de vainilla', 14000, 'c0000001-0000-0000-0000-000000000004', 19.00),
  ('p0000001-0000-0000-0000-000000000017', 'PRO-001', 'Combo Familiar', '2 bandejas paisa + 2 limonadas + 1 postre', 75000, 'c0000001-0000-0000-0000-000000000005', 19.00),
  ('p0000001-0000-0000-0000-000000000018', 'PRO-002', 'Combo Ejecutivo', '1 lomo al trap o pasta + 1 bebida + 1 postre', 52000, 'c0000001-0000-0000-0000-000000000005', 19.00);

-- Tables
INSERT INTO tables (id, table_number, capacity) VALUES
  ('t0000001-0000-0000-0000-000000000001', 1, 2),
  ('t0000001-0000-0000-0000-000000000002', 2, 2),
  ('t0000001-0000-0000-0000-000000000003', 3, 4),
  ('t0000001-0000-0000-0000-000000000004', 4, 4),
  ('t0000001-0000-0000-0000-000000000005', 5, 6),
  ('t0000001-0000-0000-0000-000000000006', 6, 6),
  ('t0000001-0000-0000-0000-000000000007', 7, 8),
  ('t0000001-0000-0000-0000-000000000008', 8, 4),
  ('t0000001-0000-0000-0000-000000000009', 9, 4),
  ('t0000001-0000-0000-0000-000000000010', 10, 2),
  ('t0000001-0000-0000-0000-000000000011', 11, 2),
  ('t0000001-0000-0000-0000-000000000012', 12, 4);

-- Inventory records for products with stock tracking
INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES
  ('i0000001-0000-0000-0000-000000000001', 'p0000001-0000-0000-0000-000000000001', 20, 5, 12000, 'unidad'),
  ('i0000001-0000-0000-0000-000000000002', 'p0000001-0000-0000-0000-000000000002', 30, 10, 5000, 'porción'),
  ('i0000001-0000-0000-0000-000000000003', 'p0000001-0000-0000-0000-000000000004', 15, 5, 15000, 'unidad'),
  ('i0000001-0000-0000-0000-000000000004', 'p0000001-0000-0000-0000-000000000005', 10, 3, 12000, 'unidad'),
  ('i0000001-0000-0000-0000-000000000005', 'p0000001-0000-0000-0000-000000000007', 8, 2, 25000, 'unidad'),
  ('i0000001-0000-0000-0000-000000000006', 'p0000001-0000-0000-0000-000000000009', 50, 20, 2000, 'unidad'),
  ('i0000001-0000-0000-0000-000000000007', 'p0000001-0000-0000-0000-000000000011', 100, 30, 3000, 'unidad');
