CREATE OR REPLACE FUNCTION update_cash_register_totals(register_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE cash_registers cr
  SET
    total_sales = COALESCE((SELECT SUM(total) FROM orders WHERE user_id = cr.user_id AND status IN ('PAGADO', 'EN_COLA_COCINA', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'FINALIZADO') AND created_at >= cr.opened_at AND (cr.closed_at IS NULL OR created_at <= cr.closed_at)), 0),
    total_manual_income = COALESCE((SELECT SUM(amount) FROM cash_register_movements WHERE cash_register_id = cr.id AND type = 'ingreso_manual'), 0),
    total_manual_expenses = COALESCE((SELECT SUM(amount) FROM cash_register_movements WHERE cash_register_id = cr.id AND type = 'egreso_manual'), 0)
  WHERE cr.id = register_id;
END;
$$;
