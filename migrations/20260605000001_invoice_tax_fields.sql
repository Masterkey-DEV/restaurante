ALTER TABLE invoices ADD COLUMN IF NOT EXISTS impoconsumo_total numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS impuesto_bolsas_total numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS total_neto numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS total_lineas integer NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS track_id varchar(100);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS resolucion_dian varchar(50);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fecha_resolucion date;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS rango_desde varchar(50);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS rango_hasta varchar(50);
