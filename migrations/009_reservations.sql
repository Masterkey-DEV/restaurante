-- ============================================================
-- Reservations table
-- ============================================================
CREATE TYPE reservation_status AS ENUM ('Pendiente', 'Confirmada', 'Cancelada', 'Completada');

CREATE TABLE reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_id UUID NOT NULL REFERENCES tables(id),
  customer_name VARCHAR(200) NOT NULL,
  customer_phone VARCHAR(50),
  reservation_date DATE NOT NULL,
  reservation_time TIME NOT NULL,
  guest_count INTEGER NOT NULL CHECK (guest_count > 0),
  status reservation_status DEFAULT 'Pendiente',
  notes TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_reservations_table_date ON reservations(table_id, reservation_date);
CREATE INDEX idx_reservations_date ON reservations(reservation_date);
CREATE INDEX idx_reservations_status ON reservations(status);

-- ============================================================
-- Trigger: auto-update tables.status to 'reservada'
-- 30 minutes before a 'Confirmada' reservation time
-- ============================================================
CREATE OR REPLACE FUNCTION auto_reserve_table()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  reservation_dt TIMESTAMPTZ;
BEGIN
  reservation_dt := (NEW.reservation_date || ' ' || NEW.reservation_time)::TIMESTAMPTZ;

  IF NEW.status = 'Confirmada' AND reservation_dt - INTERVAL '30 minutes' <= now() AND now() < reservation_dt THEN
    UPDATE tables SET status = 'reservada' WHERE id = NEW.table_id AND status = 'libre';
  END IF;

  IF NEW.status = 'Cancelada' OR NEW.status = 'Completada' THEN
    UPDATE tables SET status = 'libre'
    WHERE id = NEW.table_id AND status = 'reservada'
      AND NOT EXISTS (
        SELECT 1 FROM reservations r
        WHERE r.table_id = NEW.table_id
          AND r.status = 'Confirmada'
          AND r.id != NEW.id
      );
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trigger_auto_reserve_table
  AFTER INSERT OR UPDATE OF status ON reservations
  FOR EACH ROW
  EXECUTE FUNCTION auto_reserve_table();

-- Periodic check: every minute, set tables to 'reservada' for upcoming confirmed reservations
CREATE OR REPLACE FUNCTION refresh_table_reservations()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE tables t
  SET status = 'reservada'
  FROM reservations r
  WHERE r.table_id = t.id
    AND r.status = 'Confirmada'
    AND t.status = 'libre'
    AND (r.reservation_date || ' ' || r.reservation_time)::TIMESTAMPTZ
        BETWEEN now() AND now() + INTERVAL '30 minutes';
END;
$$;

-- ============================================================
-- RLS Policies
-- ============================================================
ALTER TABLE reservations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_reservations" ON reservations FOR SELECT TO authenticated USING (true);
CREATE POLICY "staff_write_reservations" ON reservations FOR INSERT TO authenticated WITH CHECK (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));
CREATE POLICY "staff_update_reservations" ON reservations FOR UPDATE TO authenticated USING (user_has_any_role(ARRAY['gerente'::user_role, 'cajero'::user_role]));
CREATE POLICY "gerentes_delete_reservations" ON reservations FOR DELETE TO authenticated USING (user_has_role('gerente'::user_role));
