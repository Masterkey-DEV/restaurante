-- Restaurant configuration (single row)
CREATE TABLE IF NOT EXISTS restaurant_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name VARCHAR(200) NOT NULL DEFAULT 'Mi Restaurante',
  nit VARCHAR(50) NOT NULL DEFAULT '',
  address TEXT DEFAULT '',
  phone VARCHAR(50) DEFAULT '',
  iva_percentage DECIMAL(5,2) DEFAULT 19.00,
  suggested_tip DECIMAL(5,2) DEFAULT 10.00,
  invoice_prefix VARCHAR(10) DEFAULT 'INV',
  resolution_number VARCHAR(50) DEFAULT '',
  resolution_start VARCHAR(50) DEFAULT '',
  resolution_end VARCHAR(50) DEFAULT '',
  resolution_date DATE,
  technical_key TEXT DEFAULT '',
  cufe_test_mode BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Recipe ingredients (links products to inventory items)
CREATE TABLE IF NOT EXISTS recipe_ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  inventory_id UUID NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  quantity DECIMAL(12,2) NOT NULL CHECK (quantity > 0),
  unit_of_measure VARCHAR(50) DEFAULT 'unidad',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(product_id, inventory_id)
);

-- Insert default config
INSERT INTO restaurant_config (business_name, nit) VALUES ('Mi Restaurante', '')
ON CONFLICT DO NOTHING;

-- RLS
ALTER TABLE restaurant_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipe_ingredients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_config" ON restaurant_config FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_config" ON restaurant_config FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));
CREATE POLICY "authenticated_read_recipes" ON recipe_ingredients FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_recipes" ON recipe_ingredients FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

-- Timestamp triggers
CREATE TRIGGER update_restaurant_config_timestamp BEFORE UPDATE ON restaurant_config FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();
CREATE TRIGGER update_recipe_ingredients_timestamp BEFORE UPDATE ON recipe_ingredients FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();

-- Auth users view for user management
CREATE OR REPLACE VIEW auth_users AS
SELECT id, email, profile, created_at FROM auth.users;

CREATE OR REPLACE FUNCTION get_auth_users()
RETURNS TABLE(id uuid, email text, profile jsonb, created_at timestamptz)
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT u.id, u.email, u.profile, u.created_at FROM auth.users u;
$$;

-- ============================================================
-- Realtime: Admin dashboard live updates
-- ============================================================
INSERT INTO realtime.channels (pattern, description, enabled)
VALUES ('admin:%', 'Admin dashboard realtime updates', true)
ON CONFLICT (pattern) DO UPDATE
SET description = EXCLUDED.description, enabled = EXCLUDED.enabled;

CREATE OR REPLACE FUNCTION public.notify_admin_dashboard()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM realtime.publish(
    'admin:dashboard',
    'data_changed',
    jsonb_build_object('table', TG_TABLE_NAME, 'action', TG_OP, 'time', now())
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'admin_notify_orders') THEN
    CREATE TRIGGER admin_notify_orders AFTER INSERT OR UPDATE OR DELETE ON public.orders
    FOR EACH STATEMENT EXECUTE FUNCTION public.notify_admin_dashboard();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'admin_notify_payments') THEN
    CREATE TRIGGER admin_notify_payments AFTER INSERT ON public.payments
    FOR EACH STATEMENT EXECUTE FUNCTION public.notify_admin_dashboard();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'admin_notify_tables') THEN
    CREATE TRIGGER admin_notify_tables AFTER UPDATE OF status ON public.tables
    FOR EACH STATEMENT EXECUTE FUNCTION public.notify_admin_dashboard();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'admin_notify_inventory') THEN
    CREATE TRIGGER admin_notify_inventory AFTER UPDATE OF stock_current ON public.inventory
    FOR EACH STATEMENT EXECUTE FUNCTION public.notify_admin_dashboard();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'admin_notify_cash') THEN
    CREATE TRIGGER admin_notify_cash AFTER INSERT ON public.cash_register_movements
    FOR EACH STATEMENT EXECUTE FUNCTION public.notify_admin_dashboard();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'admin_notify_invoices') THEN
    CREATE TRIGGER admin_notify_invoices AFTER INSERT OR UPDATE OF status ON public.invoices
    FOR EACH STATEMENT EXECUTE FUNCTION public.notify_admin_dashboard();
  END IF;
END;
$$;
