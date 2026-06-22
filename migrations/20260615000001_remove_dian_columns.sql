-- Remove DIAN electronic invoice columns
-- Keeps local invoice system for printable receipts

ALTER TABLE invoices
  DROP COLUMN IF EXISTS cufe,
  DROP COLUMN IF EXISTS qr_code,
  DROP COLUMN IF EXISTS track_id,
  DROP COLUMN IF EXISTS external_status,
  DROP COLUMN IF EXISTS mensaje_dian,
  DROP COLUMN IF EXISTS resolucion_dian,
  DROP COLUMN IF EXISTS fecha_resolucion,
  DROP COLUMN IF EXISTS rango_desde,
  DROP COLUMN IF EXISTS rango_hasta,
  DROP COLUMN IF EXISTS impoconsumo_total,
  DROP COLUMN IF EXISTS impuesto_bolsas_total,
  DROP COLUMN IF EXISTS total_neto,
  DROP COLUMN IF EXISTS total_lineas;

ALTER TABLE restaurant_config
  DROP COLUMN IF EXISTS resolution_number,
  DROP COLUMN IF EXISTS resolution_start,
  DROP COLUMN IF EXISTS resolution_end,
  DROP COLUMN IF EXISTS resolution_date,
  DROP COLUMN IF EXISTS technical_key,
  DROP COLUMN IF EXISTS cufe_test_mode;
