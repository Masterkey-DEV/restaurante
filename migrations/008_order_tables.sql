-- ============================================================
-- order_tables: many-to-many junction between orders and tables
-- Allows a single order to span multiple ("united") tables
-- ============================================================

CREATE TABLE order_tables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  table_id UUID NOT NULL REFERENCES tables(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(order_id, table_id)
);

CREATE INDEX idx_order_tables_order ON order_tables(order_id);
CREATE INDEX idx_order_tables_table ON order_tables(table_id);

ALTER TABLE order_tables ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_order_tables" ON order_tables FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_write_order_tables" ON order_tables FOR INSERT TO authenticated WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));
CREATE POLICY "staff_update_order_tables" ON order_tables FOR UPDATE TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));
CREATE POLICY "gerentes_delete_order_tables" ON order_tables FOR DELETE TO authenticated USING (user_has_role('gerente'::user_role));
