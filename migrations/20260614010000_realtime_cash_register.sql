-- ============================================================
-- Migration: Realtime cash register updates
-- Pushes instant updates to frontend on every cash_registers change
-- ============================================================

-- 1. Create channel pattern for cash register events
INSERT INTO realtime.channels (pattern, description, enabled)
VALUES ('cash-register:%', 'Cash register totals updates', true)
ON CONFLICT (pattern) DO UPDATE SET enabled = true;

-- 2. Trigger function: publish update on cash_register totals change
CREATE OR REPLACE FUNCTION notify_cash_register_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  PERFORM realtime.publish(
    'cash-register:' || NEW.id::text,
    'totals_changed',
    jsonb_build_object(
      'id', NEW.id,
      'status', NEW.status,
      'total_sales', NEW.total_sales,
      'total_manual_income', NEW.total_manual_income,
      'total_manual_expenses', NEW.total_manual_expenses,
      'expected_cash', NEW.expected_cash,
      'initial_amount', NEW.initial_amount,
      'counted_cash', NEW.counted_cash,
      'difference', NEW.difference,
      'opened_at', NEW.opened_at,
      'closed_at', NEW.closed_at
    )
  );
  RETURN NEW;
END;
$$;

-- 3. Trigger: fire on any UPDATE of the watched columns
DROP TRIGGER IF EXISTS cash_register_realtime ON cash_registers;

CREATE TRIGGER cash_register_realtime
  AFTER UPDATE OF total_sales, total_manual_income, total_manual_expenses, expected_cash, status, counted_cash, difference, closed_at
  ON cash_registers
  FOR EACH ROW
  EXECUTE FUNCTION notify_cash_register_update();
