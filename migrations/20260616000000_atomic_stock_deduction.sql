-- ============================================================
-- Migration: Atomic stock deduction
-- Replaces the non-atomic check-then-update pattern with a
-- single SECURITY DEFINER function that locks the row and
-- performs check + decrement atomically.
-- Prevents stock TOCTOU race conditions where two concurrent
-- orders could both pass validation and over-deduct stock.
-- ============================================================

CREATE OR REPLACE FUNCTION fn_deduct_stock(
  p_product_id UUID,
  p_quantity NUMERIC
)
RETURNS TABLE(
  success BOOLEAN,
  inventory_id UUID,
  stock_before NUMERIC,
  stock_after NUMERIC,
  min_stock NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_inv RECORD;
BEGIN
  -- Lock the inventory row to prevent concurrent modifications
  SELECT id, stock_current, stock_minimum
  INTO v_inv
  FROM inventory
  WHERE product_id = p_product_id
  FOR UPDATE;

  -- Product has no inventory tracking — allow the sale (no deduction needed)
  IF NOT FOUND THEN
    RETURN QUERY SELECT true, NULL::UUID, 0::NUMERIC, 0::NUMERIC, 0::NUMERIC;
    RETURN;
  END IF;

  -- Stock insufficient — reject
  IF v_inv.stock_current < p_quantity THEN
    RETURN QUERY SELECT false, v_inv.id, v_inv.stock_current, v_inv.stock_current, v_inv.stock_minimum;
    RETURN;
  END IF;

  -- Atomically decrement stock
  UPDATE inventory
  SET stock_current = stock_current - p_quantity,
      updated_at = now()
  WHERE id = v_inv.id;

  RETURN QUERY SELECT true, v_inv.id, v_inv.stock_current, v_inv.stock_current - p_quantity, v_inv.stock_minimum;
END;
$$;
