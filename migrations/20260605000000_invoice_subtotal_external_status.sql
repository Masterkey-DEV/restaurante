ALTER TABLE invoices ADD COLUMN IF NOT EXISTS subtotal numeric NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS external_status varchar(50) NOT NULL DEFAULT 'pendiente';
