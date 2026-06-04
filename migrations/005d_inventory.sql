-- product_ids: 
-- ENT-001 = 7d0bb548-b17f-48f7-98d5-bc5b0038de8c
-- ENT-002 = 74e42847-2a35-4d45-ae69-bc372d3f6425
-- PF-001 = a07f9240-f925-49fd-93cd-42b4f908a8f1
-- PF-002 = a454d342-efcc-4545-bbdc-dc1113efd5d5
-- PF-004 = c4196858-5529-4d7b-a20b-bd06cc07fefc
-- BEB-001 = 7cd3019b-6d45-43cb-b3d0-90f2d7aeb6b9
-- BEB-003 = c2f69d0b-4a6d-4bcf-8c73-2f19f48d77d4

INSERT INTO inventory (product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES
  ('7d0bb548-b17f-48f7-98d5-bc5b0038de8c', 20, 5, 12000, 'unidad'),
  ('74e42847-2a35-4d45-ae69-bc372d3f6425', 30, 10, 5000, 'porcion'),
  ('a07f9240-f925-49fd-93cd-42b4f908a8f1', 15, 5, 15000, 'unidad'),
  ('a454d342-efcc-4545-bbdc-dc1113efd5d5', 10, 3, 12000, 'unidad'),
  ('c4196858-5529-4d7b-a20b-bd06cc07fefc', 8, 2, 25000, 'unidad'),
  ('7cd3019b-6d45-43cb-b3d0-90f2d7aeb6b9', 50, 20, 2000, 'unidad'),
  ('c2f69d0b-4a6d-4bcf-8c73-2f19f48d77d4', 100, 30, 3000, 'unidad');
