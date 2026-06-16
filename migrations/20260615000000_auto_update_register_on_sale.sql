-- ============================================================
-- Migration: Auto-update cash_register on order sale
-- Adds order total to open register atomically when an order
-- enters a paid status (EN_COLA_COCINA, etc).
-- This guarantees the register is updated even if the API
-- recalcAndUpdateRegister fails or races with another request.
-- ============================================================

CREATE OR REPLACE FUNCTION fn_add_sale_to_open_register()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_register_id UUID;
BEGIN
  -- Only fire when order enters a paid/counted status from a non-counted one
  IF NEW.status IN ('PAGADO', 'EN_COLA_COCINA', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'FINALIZADO')
     AND (
       TG_OP = 'INSERT'
       OR OLD.status IS NULL
       OR OLD.status NOT IN ('PAGADO', 'EN_COLA_COCINA', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'FINALIZADO')
     )
  THEN
    -- Find the currently open register
    SELECT id INTO v_register_id
    FROM cash_registers
    WHERE status = 'abierta'
    ORDER BY opened_at DESC
    LIMIT 1;

    IF v_register_id IS NOT NULL THEN
      -- Atomically add the order total to both sales and expected cash
      UPDATE cash_registers
      SET total_sales = total_sales + COALESCE(NEW.total, 0),
          expected_cash = expected_cash + COALESCE(NEW.total, 0),
          updated_at = now()
      WHERE id = v_register_id;

      -- Publish realtime event with ALL fields so frontend gets complete data
      PERFORM realtime.publish(
        'cash-register:' || v_register_id::text,
        'totals_changed',
        (SELECT jsonb_build_object(
          'id', cr.id,
          'status', cr.status,
          'total_sales', cr.total_sales,
          'total_manual_income', cr.total_manual_income,
          'total_manual_expenses', cr.total_manual_expenses,
          'expected_cash', cr.expected_cash,
          'initial_amount', cr.initial_amount,
          'counted_cash', cr.counted_cash,
          'difference', cr.difference,
          'opened_at', cr.opened_at,
          'closed_at', cr.closed_at
        ) FROM cash_registers cr WHERE cr.id = v_register_id)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Drop old trigger if exists, then create new one
DROP TRIGGER IF EXISTS trg_order_sale_update_register ON orders;
CREATE TRIGGER trg_order_sale_update_register
  AFTER INSERT OR UPDATE OF status
  ON orders
  FOR EACH ROW
  EXECUTE FUNCTION fn_add_sale_to_open_register();
