-- Restaurant Management System - Complete Schema
-- InsForge / PostgreSQL

-- ============================================================
-- ENUMS
-- ============================================================
CREATE TYPE user_role AS ENUM ('gerente', 'cajero', 'cocinero');
CREATE TYPE table_status AS ENUM ('libre', 'ocupada', 'reservada', 'pendiente_pago', 'en_limpieza', 'fuera_servicio');
CREATE TYPE order_status AS ENUM ('GENERADO', 'PAGADO', 'EN_COLA_COCINA', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'FINALIZADO', 'CANCELADO', 'REEMBOLSADO');
CREATE TYPE payment_type AS ENUM ('efectivo', 'tarjeta_debito', 'tarjeta_credito', 'transferencia', 'qr');
CREATE TYPE movement_type AS ENUM ('compra', 'venta', 'ajuste', 'merma');
CREATE TYPE notification_type AS ENUM ('PLATO_LISTO', 'STOCK_BAJO', 'CAJA_ABIERTA_LARGO_TIEMPO', 'PEDIDO_RETRASADO', 'FACTURA_RECHAZADA', 'CIERRE_PENDIENTE');
CREATE TYPE invoice_status AS ENUM ('pendiente', 'emitida', 'rechazada', 'anulada');
CREATE TYPE audit_action AS ENUM ('crear', 'editar', 'eliminar');

-- ============================================================
-- TABLES
-- ============================================================

-- Categories
CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  description TEXT,
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Products (menu items)
CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  description TEXT,
  price DECIMAL(10,2) NOT NULL CHECK (price >= 0),
  category_id UUID REFERENCES categories(id),
  image_url TEXT,
  iva_percentage DECIMAL(5,2) DEFAULT 19.00 CHECK (iva_percentage >= 0),
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Suppliers
CREATE TABLE suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  contact_name VARCHAR(200),
  phone VARCHAR(50),
  email VARCHAR(200),
  address TEXT,
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Inventory per product
CREATE TABLE inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID UNIQUE NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  stock_current DECIMAL(12,2) DEFAULT 0 CHECK (stock_current >= 0),
  stock_minimum DECIMAL(12,2) DEFAULT 0 CHECK (stock_minimum >= 0),
  cost DECIMAL(10,2) DEFAULT 0 CHECK (cost >= 0),
  unit_of_measure VARCHAR(50) DEFAULT 'unidad',
  supplier_id UUID REFERENCES suppliers(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Inventory movements
CREATE TABLE inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_id UUID NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id),
  type movement_type NOT NULL,
  quantity DECIMAL(12,2) NOT NULL,
  stock_before DECIMAL(12,2) NOT NULL,
  stock_after DECIMAL(12,2) NOT NULL,
  user_id UUID NOT NULL,
  observation TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Purchases (to suppliers)
CREATE TABLE purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID REFERENCES suppliers(id),
  total DECIMAL(12,2) DEFAULT 0,
  user_id UUID NOT NULL,
  observation TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE purchase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id UUID NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id),
  quantity DECIMAL(12,2) NOT NULL CHECK (quantity > 0),
  unit_cost DECIMAL(10,2) NOT NULL CHECK (unit_cost >= 0),
  subtotal DECIMAL(12,2) NOT NULL
);

-- Tables (restaurant tables)
CREATE TABLE tables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_number INTEGER UNIQUE NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  status table_status DEFAULT 'libre',
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Cash registers (apertura/cierre)
CREATE TABLE cash_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  opened_at TIMESTAMPTZ DEFAULT now(),
  closed_at TIMESTAMPTZ,
  initial_amount DECIMAL(12,2) DEFAULT 0 CHECK (initial_amount >= 0),
  total_sales DECIMAL(12,2) DEFAULT 0,
  total_manual_expenses DECIMAL(12,2) DEFAULT 0,
  total_manual_income DECIMAL(12,2) DEFAULT 0,
  expected_cash DECIMAL(12,2) DEFAULT 0,
  counted_cash DECIMAL(12,2),
  difference DECIMAL(12,2),
  observations TEXT,
  status VARCHAR(20) DEFAULT 'abierta' CHECK (status IN ('abierta', 'cerrada')),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE cash_register_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cash_register_id UUID NOT NULL REFERENCES cash_registers(id) ON DELETE CASCADE,
  type VARCHAR(20) NOT NULL CHECK (type IN ('ingreso_manual', 'egreso_manual')),
  amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
  description TEXT,
  user_id UUID NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Orders
CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_id UUID REFERENCES tables(id),
  user_id UUID NOT NULL,
  status order_status DEFAULT 'GENERADO',
  subtotal DECIMAL(12,2) DEFAULT 0,
  discount DECIMAL(12,2) DEFAULT 0,
  iva DECIMAL(12,2) DEFAULT 0,
  total DECIMAL(12,2) DEFAULT 0,
  notes TEXT,
  transferred_from UUID REFERENCES orders(id),
  merged_with UUID REFERENCES orders(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Order items
CREATE TABLE order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price DECIMAL(10,2) NOT NULL CHECK (unit_price >= 0),
  discount DECIMAL(10,2) DEFAULT 0,
  notes TEXT,
  status VARCHAR(20) DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'en_preparacion', 'listo', 'entregado', 'cancelado')),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Payments
CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id),
  type payment_type NOT NULL,
  amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
  reference VARCHAR(100),
  user_id UUID NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Invoices
CREATE TABLE invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id),
  invoice_number VARCHAR(50) UNIQUE NOT NULL,
  customer_name VARCHAR(200),
  customer_document_type VARCHAR(20),
  customer_document_number VARCHAR(50),
  customer_email VARCHAR(200),
  customer_phone VARCHAR(50),
  customer_address TEXT,
  cufe VARCHAR(200),
  qr_code TEXT,
  status invoice_status DEFAULT 'pendiente',
  total DECIMAL(12,2) DEFAULT 0,
  iva_total DECIMAL(12,2) DEFAULT 0,
  email_sent BOOLEAN DEFAULT false,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id),
  description VARCHAR(200),
  quantity INTEGER NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  iva_percentage DECIMAL(5,2) DEFAULT 19.00,
  iva_amount DECIMAL(10,2) DEFAULT 0,
  subtotal DECIMAL(12,2) NOT NULL
);

-- Credit notes
CREATE TABLE credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id),
  credit_note_number VARCHAR(50) UNIQUE NOT NULL,
  reason TEXT NOT NULL,
  total DECIMAL(12,2) NOT NULL,
  user_id UUID NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Notifications / alerts
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type notification_type NOT NULL,
  message TEXT NOT NULL,
  read BOOLEAN DEFAULT false,
  user_id UUID,
  reference_id UUID,
  reference_type VARCHAR(50),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Audit logs
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  action audit_action NOT NULL,
  entity VARCHAR(100) NOT NULL,
  entity_id UUID,
  old_values JSONB,
  new_values JSONB,
  ip_address VARCHAR(50),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_active ON products(active);
CREATE INDEX idx_orders_table ON orders(table_id);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_user ON orders(user_id);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_payments_order ON payments(order_id);
CREATE INDEX idx_invoices_order ON invoices(order_id);
CREATE INDEX idx_inventory_product ON inventory(product_id);
CREATE INDEX idx_inventory_movements_inventory ON inventory_movements(inventory_id);
CREATE INDEX idx_notifications_user ON notifications(user_id);
CREATE INDEX idx_notifications_read ON notifications(read);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity, entity_id);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX idx_cash_registers_user ON cash_registers(user_id);
CREATE INDEX idx_cash_registers_status ON cash_registers(status);
CREATE INDEX idx_tables_status ON tables(status);

-- ============================================================
-- FUNCTIONS (for RLS and helpers)
-- ============================================================

-- Get user role from profile metadata
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS user_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(
    (raw_user_meta_data->>'role')::user_role,
    'cajero'::user_role
  )
  FROM auth.users
  WHERE id = auth.uid();
$$;

-- Check if user has a specific role
CREATE OR REPLACE FUNCTION user_has_role(required_role user_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT get_user_role() = required_role;
$$;

-- Check if user has any of the required roles
CREATE OR REPLACE FUNCTION user_has_any_role(required_roles user_role[])
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT get_user_role() = ANY(required_roles);
$$;

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION auto_update_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Audit trigger function
CREATE OR REPLACE FUNCTION audit_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  audit_action audit_action;
  old_data JSONB;
  new_data JSONB;
BEGIN
  IF TG_OP = 'INSERT' THEN
    audit_action := 'crear';
    old_data := NULL;
    new_data := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    audit_action := 'editar';
    old_data := to_jsonb(OLD);
    new_data := to_jsonb(NEW);
  ELSIF TG_OP = 'DELETE' THEN
    audit_action := 'eliminar';
    old_data := to_jsonb(OLD);
    new_data := NULL;
  END IF;

  INSERT INTO audit_logs (user_id, action, entity, entity_id, old_values, new_values)
  VALUES (
    COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::UUID),
    audit_action,
    TG_TABLE_NAME,
    COALESCE(NEW.id, OLD.id),
    old_data,
    new_data
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Check if cash register is open
CREATE OR REPLACE FUNCTION is_cash_register_open()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM cash_registers
    WHERE status = 'abierta'
    LIMIT 1
  );
$$;

-- ============================================================
-- TRIGGERS
-- ============================================================

CREATE TRIGGER update_categories_timestamp
  BEFORE UPDATE ON categories
  FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();

CREATE TRIGGER update_products_timestamp
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();

CREATE TRIGGER update_inventory_timestamp
  BEFORE UPDATE ON inventory
  FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();

CREATE TRIGGER update_tables_timestamp
  BEFORE UPDATE ON tables
  FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();

CREATE TRIGGER update_cash_registers_timestamp
  BEFORE UPDATE ON cash_registers
  FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();

CREATE TRIGGER update_orders_timestamp
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();

CREATE TRIGGER update_order_items_timestamp
  BEFORE UPDATE ON order_items
  FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();

CREATE TRIGGER update_invoices_timestamp
  BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();

-- Audit triggers
CREATE TRIGGER audit_products
  AFTER INSERT OR UPDATE OR DELETE ON products
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

CREATE TRIGGER audit_categories
  AFTER INSERT OR UPDATE OR DELETE ON categories
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

CREATE TRIGGER audit_orders
  AFTER INSERT OR UPDATE OR DELETE ON orders
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

CREATE TRIGGER audit_cash_registers
  AFTER INSERT OR UPDATE OR DELETE ON cash_registers
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

CREATE TRIGGER audit_invoices
  AFTER INSERT OR UPDATE OR DELETE ON invoices
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- ============================================================
-- RLS POLICIES
-- ============================================================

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

-- All authenticated users can read
CREATE POLICY "authenticated_read_categories" ON categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_categories" ON categories FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_products" ON products FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_products" ON products FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_inventory" ON inventory FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_inventory" ON inventory FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_inventory_movements" ON inventory_movements FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_inventory_movements" ON inventory_movements FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_suppliers" ON suppliers FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_suppliers" ON suppliers FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_purchases" ON purchases FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_purchases" ON purchases FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_purchase_items" ON purchase_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_purchase_items" ON purchase_items FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_tables" ON tables FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_tables" ON tables FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_cash_registers" ON cash_registers FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_cash_registers" ON cash_registers FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

CREATE POLICY "authenticated_read_cash_register_movements" ON cash_register_movements FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_cash_register_movements" ON cash_register_movements FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

CREATE POLICY "authenticated_read_orders" ON orders FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_write_orders" ON orders FOR INSERT TO authenticated WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role']));
CREATE POLICY "staff_update_orders" ON orders FOR UPDATE TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));
CREATE POLICY "gerentes_delete_orders" ON orders FOR DELETE TO authenticated USING (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_order_items" ON order_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_write_order_items" ON order_items FOR INSERT TO authenticated WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));
CREATE POLICY "staff_update_order_items" ON order_items FOR UPDATE TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]) OR user_has_role('cocinero'::user_role));
CREATE POLICY "gerentes_delete_order_items" ON order_items FOR DELETE TO authenticated USING (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_payments" ON payments FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_payments" ON payments FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

CREATE POLICY "authenticated_read_invoices" ON invoices FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_invoices" ON invoices FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

CREATE POLICY "authenticated_read_invoice_items" ON invoice_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_invoice_items" ON invoice_items FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

CREATE POLICY "authenticated_read_credit_notes" ON credit_notes FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_manage_credit_notes" ON credit_notes FOR ALL TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role])) WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));

CREATE POLICY "authenticated_read_notifications" ON notifications FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated_update_notifications" ON notifications FOR UPDATE TO authenticated USING (true);

CREATE POLICY "gerentes_read_audit_logs" ON audit_logs FOR SELECT TO authenticated USING (user_has_role('gerente'::user_role));
