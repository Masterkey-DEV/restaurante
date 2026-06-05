-- ============================================================
-- SaaS Subscription Module
-- Single-tenant: each instance has one subscription
-- ============================================================

CREATE TABLE plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  max_tables INTEGER DEFAULT 99,
  max_users INTEGER DEFAULT 5,
  includes_invoice BOOLEAN DEFAULT false,
  includes_reports BOOLEAN DEFAULT false,
  price_monthly DECIMAL(10,2) DEFAULT 0,
  max_branches INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT now()
);

INSERT INTO plans (name, description, max_tables, max_users, includes_invoice, includes_reports, price_monthly) VALUES
  ('Básico', 'Gestión de mesas, pedidos y cocina. Hasta 12 mesas y 3 usuarios.', 12, 3, false, false, 49000),
  ('Profesional', 'Todo lo de Básico + facturación electrónica DIAN, reportes avanzados e inventario. Hasta 30 mesas y 10 usuarios.', 30, 10, true, true, 99000);

CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES plans(id),
  fecha_inicio DATE NOT NULL DEFAULT CURRENT_DATE,
  fecha_vencimiento DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '30 days'),
  estado VARCHAR(20) NOT NULL DEFAULT 'Activo' CHECK (estado IN ('Activo', 'Suspendido')),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Auto-create one subscription on first access (seeded)
INSERT INTO subscriptions (tenant_id, plan_id, fecha_inicio, fecha_vencimiento, estado)
SELECT
  gen_random_uuid(),
  (SELECT id FROM plans WHERE name = 'Básico'),
  CURRENT_DATE,
  CURRENT_DATE + INTERVAL '30 days',
  'Activo'
WHERE NOT EXISTS (SELECT 1 FROM subscriptions);

CREATE INDEX idx_subscriptions_tenant ON subscriptions(tenant_id);
CREATE INDEX idx_subscriptions_estado ON subscriptions(estado);

CREATE TRIGGER update_subscriptions_timestamp
  BEFORE UPDATE ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION auto_update_timestamp();

-- RLS
ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_plans" ON plans FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_plans" ON plans FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_subscriptions" ON subscriptions FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerentes_manage_subscriptions" ON subscriptions FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));
