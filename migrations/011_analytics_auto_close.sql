-- ============================================================
-- Migration 011: Analytics enhancements & auto-close system
-- ============================================================

-- 1. Auto-close configuration column on cash_registers
ALTER TABLE cash_registers ADD COLUMN IF NOT EXISTS auto_close_days INTEGER DEFAULT 1;
ALTER TABLE cash_registers ADD COLUMN IF NOT EXISTS auto_closed BOOLEAN DEFAULT false;

COMMENT ON COLUMN cash_registers.auto_close_days IS 'Number of days after which the register auto-closes';
COMMENT ON COLUMN cash_registers.auto_closed IS 'Whether the register was closed automatically';

-- 2. Payment method summary for cash register (for analytics)
ALTER TABLE cash_registers ADD COLUMN IF NOT EXISTS sales_by_payment JSONB DEFAULT '{}';

COMMENT ON COLUMN cash_registers.sales_by_payment IS 'JSON breakdown of sales by payment type (efectivo, tarjeta, etc.)';

-- 3. Analytics: sales by hour materialized-like summary table
CREATE TABLE IF NOT EXISTS analytics_hourly_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hour INTEGER NOT NULL CHECK (hour >= 0 AND hour <= 23),
  sales_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total DECIMAL(12,2) DEFAULT 0,
  order_count INTEGER DEFAULT 0,
  avg_ticket DECIMAL(12,2) DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(hour, sales_date)
);

-- 4. Analytics: daily summary table (updated via trigger or function)
CREATE TABLE IF NOT EXISTS analytics_daily_summary (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  summary_date DATE NOT NULL UNIQUE DEFAULT CURRENT_DATE,
  total_sales DECIMAL(12,2) DEFAULT 0,
  total_orders INTEGER DEFAULT 0,
  avg_ticket DECIMAL(12,2) DEFAULT 0,
  total_iva DECIMAL(12,2) DEFAULT 0,
  total_discount DECIMAL(12,2) DEFAULT 0,
  cash_orders INTEGER DEFAULT 0,
  card_orders INTEGER DEFAULT 0,
  transfer_orders INTEGER DEFAULT 0,
  other_payment_orders INTEGER DEFAULT 0,
  cash_total DECIMAL(12,2) DEFAULT 0,
  card_total DECIMAL(12,2) DEFAULT 0,
  transfer_total DECIMAL(12,2) DEFAULT 0,
  other_payment_total DECIMAL(12,2) DEFAULT 0,
  total_expenses DECIMAL(12,2) DEFAULT 0,
  total_manual_income DECIMAL(12,2) DEFAULT 0,
  peak_hour INTEGER,
  peak_hour_sales DECIMAL(12,2) DEFAULT 0,
  active_cash_registers INTEGER DEFAULT 0,
  closed_cash_registers INTEGER DEFAULT 0,
  total_counted_cash DECIMAL(12,2) DEFAULT 0,
  total_expected_cash DECIMAL(12,2) DEFAULT 0,
  cash_difference DECIMAL(12,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 5. Indexes for analytics performance
CREATE INDEX IF NOT EXISTS idx_analytics_hourly_date ON analytics_hourly_sales(sales_date, hour);
CREATE INDEX IF NOT EXISTS idx_analytics_daily_date ON analytics_daily_summary(summary_date);
CREATE INDEX IF NOT EXISTS idx_cash_registers_status ON cash_registers(status, opened_at);
CREATE INDEX IF NOT EXISTS idx_orders_created_date ON orders(created_at, status);
CREATE INDEX IF NOT EXISTS idx_payments_type_amount ON payments(type, amount);

-- 6. Analytics RLS
ALTER TABLE analytics_hourly_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_daily_summary ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_hourly" ON analytics_hourly_sales FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerente_manage_hourly" ON analytics_hourly_sales FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

CREATE POLICY "authenticated_read_daily" ON analytics_daily_summary FOR SELECT TO authenticated USING (true);
CREATE POLICY "gerente_manage_daily" ON analytics_daily_summary FOR ALL TO authenticated USING (user_has_role('gerente'::user_role)) WITH CHECK (user_has_role('gerente'::user_role));

-- 7. Function: update analytics daily summary
CREATE OR REPLACE FUNCTION refresh_analytics_daily_summary(p_date DATE DEFAULT CURRENT_DATE)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_from TIMESTAMPTZ;
  v_to TIMESTAMPTZ;
  v_sales DECIMAL(12,2);
  v_orders INT;
  v_avg DECIMAL(12,2);
  v_iva DECIMAL(12,2);
  v_discount DECIMAL(12,2);
  v_cash_orders INT;
  v_card_orders INT;
  v_transfer_orders INT;
  v_other_payment INT;
  v_cash_total DECIMAL(12,2);
  v_card_total DECIMAL(12,2);
  v_transfer_total DECIMAL(12,2);
  v_other_total DECIMAL(12,2);
  v_expenses DECIMAL(12,2);
  v_income DECIMAL(12,2);
  v_peak_hour INT;
  v_peak_sales DECIMAL(12,2);
  v_active_reg INT;
  v_closed_reg INT;
  v_counted DECIMAL(12,2);
  v_expected DECIMAL(12,2);
  v_diff DECIMAL(12,2);
BEGIN
  v_from := p_date::timestamptz;
  v_to := (p_date + 1)::timestamptz;

  -- Aggregate orders
  SELECT COALESCE(SUM(total), 0), COUNT(*), AVG(total)
  INTO v_sales, v_orders, v_avg
  FROM orders
  WHERE created_at >= v_from AND created_at < v_to
    AND status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO');

  -- IVA & discount
  SELECT COALESCE(SUM(iva), 0), COALESCE(SUM(discount), 0)
  INTO v_iva, v_discount
  FROM orders
  WHERE created_at >= v_from AND created_at < v_to
    AND status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO');

  -- Payment method breakdown
  WITH order_payments AS (
    SELECT p.type, COUNT(DISTINCT p.order_id) as cnt, SUM(p.amount) as amt
    FROM payments p
    JOIN orders o ON o.id = p.order_id
    WHERE o.created_at >= v_from AND o.created_at < v_to
      AND o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')
    GROUP BY p.type
  )
  SELECT
    COALESCE(SUM(CASE WHEN type = 'efectivo' THEN cnt ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type IN ('tarjeta_debito','tarjeta_credito') THEN cnt ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'transferencia' THEN cnt ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type NOT IN ('efectivo','tarjeta_debito','tarjeta_credito','transferencia') THEN cnt ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'efectivo' THEN amt ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type IN ('tarjeta_debito','tarjeta_credito') THEN amt ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'transferencia' THEN amt ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type NOT IN ('efectivo','tarjeta_debito','tarjeta_credito','transferencia') THEN amt ELSE 0 END), 0)
  INTO v_cash_orders, v_card_orders, v_transfer_orders, v_other_payment,
       v_cash_total, v_card_total, v_transfer_total, v_other_total
  FROM order_payments;

  -- Expenses & income
  SELECT COALESCE(SUM(amount), 0) INTO v_expenses
  FROM cash_register_movements
  WHERE type = 'egreso_manual' AND created_at >= v_from AND created_at < v_to;

  SELECT COALESCE(SUM(amount), 0) INTO v_income
  FROM cash_register_movements
  WHERE type = 'ingreso_manual' AND created_at >= v_from AND created_at < v_to;

  -- Peak hour
  SELECT h, s INTO v_peak_hour, v_peak_sales
  FROM (
    SELECT EXTRACT(HOUR FROM created_at)::int as h, COALESCE(SUM(total),0) as s,
           RANK() OVER (ORDER BY COALESCE(SUM(total),0) DESC) as r
    FROM orders
    WHERE created_at >= v_from AND created_at < v_to
      AND status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')
    GROUP BY EXTRACT(HOUR FROM created_at)
  ) sub WHERE r = 1;

  -- Cash registers
  SELECT COUNT(*) INTO v_active_reg
  FROM cash_registers
  WHERE status = 'abierta' AND opened_at < v_to;

  SELECT COUNT(*), COALESCE(SUM(counted_cash), 0), COALESCE(SUM(expected_cash), 0)
  INTO v_closed_reg, v_counted, v_expected
  FROM cash_registers
  WHERE status = 'cerrada' AND opened_at >= v_from AND opened_at < v_to;

  v_diff := v_counted - v_expected;

  -- Upsert
  INSERT INTO analytics_daily_summary (
    summary_date, total_sales, total_orders, avg_ticket,
    total_iva, total_discount,
    cash_orders, card_orders, transfer_orders, other_payment_orders,
    cash_total, card_total, transfer_total, other_payment_total,
    total_expenses, total_manual_income,
    peak_hour, peak_hour_sales,
    active_cash_registers, closed_cash_registers,
    total_counted_cash, total_expected_cash, cash_difference
  ) VALUES (
    p_date, v_sales, v_orders, COALESCE(v_avg, 0),
    v_iva, v_discount,
    v_cash_orders, v_card_orders, v_transfer_orders, v_other_payment,
    v_cash_total, v_card_total, v_transfer_total, v_other_total,
    v_expenses, v_income,
    v_peak_hour, v_peak_sales,
    v_active_reg, v_closed_reg,
    v_counted, v_expected, v_diff
  )
  ON CONFLICT (summary_date) DO UPDATE SET
    total_sales = EXCLUDED.total_sales,
    total_orders = EXCLUDED.total_orders,
    avg_ticket = EXCLUDED.avg_ticket,
    total_iva = EXCLUDED.total_iva,
    total_discount = EXCLUDED.total_discount,
    cash_orders = EXCLUDED.cash_orders,
    card_orders = EXCLUDED.card_orders,
    transfer_orders = EXCLUDED.transfer_orders,
    other_payment_orders = EXCLUDED.other_payment_orders,
    cash_total = EXCLUDED.cash_total,
    card_total = EXCLUDED.card_total,
    transfer_total = EXCLUDED.transfer_total,
    other_payment_total = EXCLUDED.other_payment_total,
    total_expenses = EXCLUDED.total_expenses,
    total_manual_income = EXCLUDED.total_manual_income,
    peak_hour = EXCLUDED.peak_hour,
    peak_hour_sales = EXCLUDED.peak_hour_sales,
    active_cash_registers = EXCLUDED.active_cash_registers,
    closed_cash_registers = EXCLUDED.closed_cash_registers,
    total_counted_cash = EXCLUDED.total_counted_cash,
    total_expected_cash = EXCLUDED.total_expected_cash,
    cash_difference = EXCLUDED.cash_difference,
    updated_at = now();
END;
$$;

-- 8. Function: auto-close stale cash registers
CREATE OR REPLACE FUNCTION auto_close_stale_registers()
RETURNS TABLE(closed_id UUID, auto_closed BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT cr.id, cr.initial_amount, cr.auto_close_days
    FROM cash_registers cr
    WHERE cr.status = 'abierta'
      AND cr.opened_at < (now() - (COALESCE(cr.auto_close_days, 1) || ' days')::INTERVAL)
  LOOP
    -- Update totals first
    PERFORM update_cash_register_totals(r.id);

    -- Close with zero counted cash (auto-close, admin must reconcile)
    WITH reg AS (
      SELECT * FROM cash_registers WHERE id = r.id
    )
    UPDATE cash_registers SET
      closed_at = now(),
      counted_cash = 0,
      expected_cash = (
        SELECT COALESCE(initial_amount, 0) + COALESCE(total_sales, 0) + COALESCE(total_manual_income, 0) - COALESCE(total_manual_expenses, 0)
        FROM cash_registers WHERE id = r.id
      ),
      difference = -(
        SELECT COALESCE(initial_amount, 0) + COALESCE(total_sales, 0) + COALESCE(total_manual_income, 0) - COALESCE(total_manual_expenses, 0)
        FROM cash_registers WHERE id = r.id
      ),
      status = 'cerrada',
      observations = COALESCE(observations, '') || ' [CIERRE AUTOMÁTICO]',
      auto_closed = true
    WHERE id = r.id;

    closed_id := r.id;
    auto_closed := true;
    RETURN NEXT;
  END LOOP;
END;
$$;

-- 9. Update realtime trigger to include cash_registers table changes
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'admin_notify_cash_status') THEN
    CREATE TRIGGER admin_notify_cash_status AFTER INSERT OR UPDATE OF status ON public.cash_registers
    FOR EACH STATEMENT EXECUTE FUNCTION public.notify_admin_dashboard();
  END IF;
END;
$$;
