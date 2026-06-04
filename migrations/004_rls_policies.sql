ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_register_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Categories
CREATE POLICY "authenticated_read_categories" ON categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_categories" ON categories FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

-- Products
CREATE POLICY "authenticated_read_products" ON products FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_products" ON products FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

-- Inventory
CREATE POLICY "authenticated_read_inventory" ON inventory FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_inventory" ON inventory FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

-- Inventory movements
CREATE POLICY "authenticated_read_inventory_movements" ON inventory_movements FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_inventory_movements" ON inventory_movements FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

-- Suppliers
CREATE POLICY "authenticated_read_suppliers" ON suppliers FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_suppliers" ON suppliers FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

-- Purchases
CREATE POLICY "authenticated_read_purchases" ON purchases FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_purchases" ON purchases FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

-- Purchase items
CREATE POLICY "authenticated_read_purchase_items" ON purchase_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_purchase_items" ON purchase_items FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

-- Tables
CREATE POLICY "authenticated_read_tables" ON tables FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_tables" ON tables FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

-- Cash registers
CREATE POLICY "authenticated_read_cash_registers" ON cash_registers FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_cash_registers" ON cash_registers FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

-- Cash register movements
CREATE POLICY "authenticated_read_cash_register_movements" ON cash_register_movements FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_cash_register_movements" ON cash_register_movements FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

-- Orders
CREATE POLICY "authenticated_read_orders" ON orders FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_write_orders" ON orders FOR INSERT TO authenticated WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));
CREATE POLICY "staff_update_orders" ON orders FOR UPDATE TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role, 'cocinero'::user_role]));
CREATE POLICY "gerentes_delete_orders" ON orders FOR DELETE TO authenticated USING (user_has_role('gerente'::user_role));

-- Order items
CREATE POLICY "authenticated_read_order_items" ON order_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_write_order_items" ON order_items FOR INSERT TO authenticated WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));
CREATE POLICY "staff_update_order_items" ON order_items FOR UPDATE TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]) OR user_has_role('cocinero'::user_role));
CREATE POLICY "gerentes_delete_order_items" ON order_items FOR DELETE TO authenticated USING (user_has_role('gerente'::user_role));

-- Payments
CREATE POLICY "authenticated_read_payments" ON payments FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_payments" ON payments FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

-- Invoices
CREATE POLICY "authenticated_read_invoices" ON invoices FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_invoices" ON invoices FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

-- Invoice items
CREATE POLICY "authenticated_read_invoice_items" ON invoice_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_invoice_items" ON invoice_items FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

-- Credit notes
CREATE POLICY "authenticated_read_credit_notes" ON credit_notes FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_credit_notes" ON credit_notes FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

-- Notifications
CREATE POLICY "authenticated_read_notifications" ON notifications FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated_update_notifications" ON notifications FOR UPDATE TO authenticated USING (true);

-- Audit logs
CREATE POLICY "gerentes_read_audit_logs" ON audit_logs FOR SELECT TO authenticated USING (user_has_role('gerente'::user_role));
