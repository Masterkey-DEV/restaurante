-- ============================================================
-- Migration: fn_recalc_register_totals
-- Atomic, SECURITY DEFINER recalculation of all 4 register fields
-- ============================================================

-- 1. Consolidate get_user_role to use profile column (canonical in this InsForge instance)
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS user_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(
    (profile->>'role')::user_role,
    'cajero'::user_role
  )
  FROM auth.users
  WHERE id = auth.uid();
$$;

-- 2. The main recalculation function
CREATE OR REPLACE FUNCTION fn_recalc_register_totals(p_register_id UUID)
RETURNS TABLE(
  total_sales numeric,
  total_manual_income numeric,
  total_manual_expenses numeric,
  expected_cash numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_opened_at TIMESTAMPTZ;
  v_closed_at TIMESTAMPTZ;
  v_initial_amount DECIMAL(12,2);
  v_total_sales DECIMAL(12,2) := 0;
  v_income DECIMAL(12,2) := 0;
  v_expenses DECIMAL(12,2) := 0;
  v_expected DECIMAL(12,2) := 0;
BEGIN
  SELECT opened_at, closed_at, initial_amount
  INTO v_opened_at, v_closed_at, v_initial_amount
  FROM cash_registers WHERE id = p_register_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Sum paid orders created during the register window
  SELECT COALESCE(SUM(o.total), 0) INTO v_total_sales
  FROM orders o
  WHERE o.created_at >= v_opened_at
    AND (v_closed_at IS NULL OR o.created_at <= v_closed_at)
    AND o.status IN (
      'PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO'
    );

  -- Sum manual income
  SELECT COALESCE(SUM(m.amount), 0) INTO v_income
  FROM cash_register_movements m
  WHERE m.cash_register_id = p_register_id
    AND m.type = 'ingreso_manual';

  -- Sum manual expenses
  SELECT COALESCE(SUM(m.amount), 0) INTO v_expenses
  FROM cash_register_movements m
  WHERE m.cash_register_id = p_register_id
    AND m.type = 'egreso_manual';

  -- Calculate expected cash
  v_expected := COALESCE(v_initial_amount, 0) + v_total_sales + v_income - v_expenses;

  -- Atomic update of all 4 fields
  UPDATE cash_registers SET
    total_sales = v_total_sales,
    total_manual_income = v_income,
    total_manual_expenses = v_expenses,
    expected_cash = v_expected
  WHERE id = p_register_id;

  RETURN QUERY SELECT v_total_sales, v_income, v_expenses, v_expected;
END;
$$;
