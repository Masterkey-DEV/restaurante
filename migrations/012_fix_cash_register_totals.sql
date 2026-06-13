-- ============================================================
-- Migration 012: Fix cash register totals (inline calculation approach)
-- ============================================================

-- 1. Link orders to cash register (optional, for future use)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cash_register_id UUID REFERENCES cash_registers(id);
CREATE INDEX IF NOT EXISTS idx_orders_cash_register ON orders(cash_register_id);

-- 2. Simplified PG function (backup; API now calculates inline for reliability)
CREATE OR REPLACE FUNCTION update_cash_register_totals(register_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_opened_at TIMESTAMPTZ;
  v_sales DECIMAL(12,2) := 0;
  v_income DECIMAL(12,2) := 0;
  v_expenses DECIMAL(12,2) := 0;
BEGIN
  SELECT opened_at INTO v_opened_at FROM cash_registers WHERE id = register_id;

  SELECT COALESCE(SUM(total), 0) INTO v_sales
  FROM orders
  WHERE created_at >= v_opened_at
    AND status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO');

  SELECT COALESCE(SUM(amount), 0) INTO v_income
  FROM cash_register_movements
  WHERE cash_register_id = register_id AND type = 'ingreso_manual';

  SELECT COALESCE(SUM(amount), 0) INTO v_expenses
  FROM cash_register_movements
  WHERE cash_register_id = register_id AND type = 'egreso_manual';

  UPDATE cash_registers
  SET total_sales = v_sales,
      total_manual_income = v_income,
      total_manual_expenses = v_expenses
  WHERE id = register_id;
END;
$$;

-- 3. Simplified auto-close function
CREATE OR REPLACE FUNCTION auto_close_stale_registers()
RETURNS TABLE(closed_id UUID, auto_closed BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  r RECORD;
  v_sales DECIMAL(12,2);
  v_income DECIMAL(12,2);
  v_expenses DECIMAL(12,2);
  v_expected DECIMAL(12,2);
BEGIN
  FOR r IN
    SELECT cr.id, cr.initial_amount, cr.opened_at
    FROM cash_registers cr
    WHERE cr.status = 'abierta'
      AND cr.opened_at < (now() - (COALESCE(cr.auto_close_days, 1) || ' days')::INTERVAL)
  LOOP
    SELECT COALESCE(SUM(total), 0) INTO v_sales
    FROM orders
    WHERE created_at >= r.opened_at
      AND status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO');

    SELECT COALESCE(SUM(amount), 0) INTO v_income
    FROM cash_register_movements
    WHERE cash_register_id = r.id AND type = 'ingreso_manual';

    SELECT COALESCE(SUM(amount), 0) INTO v_expenses
    FROM cash_register_movements
    WHERE cash_register_id = r.id AND type = 'egreso_manual';

    v_expected := COALESCE(r.initial_amount, 0) + v_sales + v_income - v_expenses;

    UPDATE cash_registers SET
      closed_at = now(),
      total_sales = v_sales,
      total_manual_income = v_income,
      total_manual_expenses = v_expenses,
      counted_cash = 0,
      expected_cash = v_expected,
      difference = -v_expected,
      status = 'cerrada',
      observations = CASE WHEN observations IS NULL THEN '[CIERRE AUTOMATICO]'
                          ELSE observations || ' [CIERRE AUTOMATICO]' END,
      auto_closed = true
    WHERE id = r.id;

    closed_id := r.id;
    auto_closed := true;
    RETURN NEXT;
  END LOOP;
END;
$$;
