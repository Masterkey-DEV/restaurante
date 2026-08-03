use chrono::Utc;
use rusqlite::{Connection, Result as SqlResult};
use std::sync::Mutex;
use uuid::Uuid;

pub struct Database {
    pub conn: Mutex<Connection>,
}

impl Database {
    pub fn new(path: &str) -> SqlResult<Self> {
        let conn = Connection::open(path)?;
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;
        let db = Database {
            conn: Mutex::new(conn),
        };
        db.migrate()?;
        Ok(db)
    }

    pub fn from_conn(conn: Connection) -> SqlResult<Self> {
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;
        let db = Database {
            conn: Mutex::new(conn),
        };
        db.migrate()?;
        Ok(db)
    }

    fn migrate(&self) -> SqlResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch("
            CREATE TABLE IF NOT EXISTS categories (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT,
                active INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS products (
                id TEXT PRIMARY KEY,
                code TEXT NOT NULL,
                name TEXT NOT NULL,
                description TEXT,
                price REAL NOT NULL DEFAULT 0,
                category_id TEXT REFERENCES categories(id),
                image_url TEXT,
                image_path TEXT,
                iva_percentage REAL NOT NULL DEFAULT 19,
                active INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS tables (
                id TEXT PRIMARY KEY,
                table_number INTEGER NOT NULL UNIQUE,
                capacity INTEGER NOT NULL DEFAULT 4,
                status TEXT NOT NULL DEFAULT 'libre',
                active INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS reservations (
                id TEXT PRIMARY KEY,
                table_id TEXT NOT NULL REFERENCES tables(id),
                customer_name TEXT NOT NULL,
                customer_phone TEXT,
                reservation_date TEXT NOT NULL,
                reservation_time TEXT NOT NULL,
                guest_count INTEGER NOT NULL DEFAULT 1,
                status TEXT NOT NULL DEFAULT 'Pendiente',
                notes TEXT,
                created_by TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'cajero',
                active INTEGER NOT NULL DEFAULT 1,
                password_hash TEXT
            );

            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                user_id TEXT REFERENCES users(id),
                status TEXT NOT NULL DEFAULT 'GENERADO',
                subtotal REAL NOT NULL DEFAULT 0,
                discount REAL NOT NULL DEFAULT 0,
                iva REAL NOT NULL DEFAULT 0,
                delivery_fee REAL NOT NULL DEFAULT 0,
                container_fee REAL NOT NULL DEFAULT 0,
                total REAL NOT NULL DEFAULT 0,
                notes TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT
            );

            CREATE TABLE IF NOT EXISTS order_tables (
                id TEXT PRIMARY KEY,
                order_id TEXT NOT NULL REFERENCES orders(id),
                table_id TEXT NOT NULL REFERENCES tables(id)
            );

            CREATE TABLE IF NOT EXISTS order_items (
                id TEXT PRIMARY KEY,
                order_id TEXT NOT NULL REFERENCES orders(id),
                product_id TEXT NOT NULL REFERENCES products(id),
                quantity INTEGER NOT NULL DEFAULT 1,
                unit_price REAL NOT NULL DEFAULT 0,
                discount REAL NOT NULL DEFAULT 0,
                notes TEXT,
                status TEXT NOT NULL DEFAULT 'pendiente',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS payments (
                id TEXT PRIMARY KEY,
                order_id TEXT NOT NULL REFERENCES orders(id),
                type TEXT NOT NULL,
                amount REAL NOT NULL DEFAULT 0,
                reference TEXT,
                user_id TEXT REFERENCES users(id),
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS tiquetera_users (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                document TEXT,
                monthly_fee REAL NOT NULL DEFAULT 0,
                meals_total INTEGER NOT NULL DEFAULT 0,
                meals_used INTEGER NOT NULL DEFAULT 0,
                meal_max_price REAL NOT NULL DEFAULT 0,
                start_date TEXT,
                end_date TEXT,
                active INTEGER NOT NULL DEFAULT 1,
                notes TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS tiquetera_usages (
                id TEXT PRIMARY KEY,
                tiquetera_user_id TEXT NOT NULL REFERENCES tiquetera_users(id),
                order_id TEXT REFERENCES orders(id),
                meal_date TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cash_registers (
                id TEXT PRIMARY KEY,
                user_id TEXT REFERENCES users(id),
                initial_amount REAL NOT NULL DEFAULT 0,
                total_sales REAL NOT NULL DEFAULT 0,
                total_manual_expenses REAL NOT NULL DEFAULT 0,
                total_manual_income REAL NOT NULL DEFAULT 0,
                expected_cash REAL NOT NULL DEFAULT 0,
                counted_cash REAL,
                difference REAL,
                status TEXT NOT NULL DEFAULT 'abierta',
                opened_at TEXT NOT NULL,
                closed_at TEXT,
                observations TEXT,
                auto_closed INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS cash_register_movements (
                id TEXT PRIMARY KEY,
                cash_register_id TEXT NOT NULL REFERENCES cash_registers(id),
                user_id TEXT REFERENCES users(id),
                type TEXT NOT NULL,
                amount REAL NOT NULL DEFAULT 0,
                description TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS invoices (
                id TEXT PRIMARY KEY,
                order_id TEXT NOT NULL REFERENCES orders(id),
                invoice_number TEXT NOT NULL,
                customer_name TEXT,
                customer_document_type TEXT,
                customer_document_number TEXT,
                customer_email TEXT,
                customer_phone TEXT,
                customer_address TEXT,
                subtotal REAL NOT NULL DEFAULT 0,
                iva REAL NOT NULL DEFAULT 0,
                iva_total REAL NOT NULL DEFAULT 0,
                discount REAL NOT NULL DEFAULT 0,
                delivery_fee REAL NOT NULL DEFAULT 0,
                container_fee REAL NOT NULL DEFAULT 0,
                total REAL NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'emitida',
                email_sent INTEGER NOT NULL DEFAULT 0,
                sent_at TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS invoice_items (
                id TEXT PRIMARY KEY,
                invoice_id TEXT NOT NULL REFERENCES invoices(id),
                product_id TEXT REFERENCES products(id),
                description TEXT,
                quantity INTEGER NOT NULL DEFAULT 1,
                unit_price REAL NOT NULL DEFAULT 0,
                iva_percentage REAL NOT NULL DEFAULT 19,
                iva_amount REAL NOT NULL DEFAULT 0,
                subtotal REAL NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS credit_notes (
                id TEXT PRIMARY KEY,
                invoice_id TEXT NOT NULL REFERENCES invoices(id),
                credit_note_number TEXT NOT NULL,
                reason TEXT,
                total REAL NOT NULL DEFAULT 0,
                user_id TEXT REFERENCES users(id),
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS inventory (
                id TEXT PRIMARY KEY,
                product_id TEXT REFERENCES products(id),
                stock_current REAL NOT NULL DEFAULT 0,
                stock_minimum REAL NOT NULL DEFAULT 0,
                cost REAL NOT NULL DEFAULT 0,
                unit_of_measure TEXT NOT NULL DEFAULT 'unidad',
                supplier_id TEXT
            );

            CREATE TABLE IF NOT EXISTS inventory_movements (
                id TEXT PRIMARY KEY,
                inventory_id TEXT REFERENCES inventory(id),
                product_id TEXT REFERENCES products(id),
                type TEXT NOT NULL,
                quantity REAL NOT NULL DEFAULT 0,
                stock_before REAL NOT NULL DEFAULT 0,
                stock_after REAL NOT NULL DEFAULT 0,
                user_id TEXT REFERENCES users(id),
                observation TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS suppliers (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                contact_name TEXT,
                phone TEXT,
                email TEXT,
                active INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS recipe_ingredients (
                id TEXT PRIMARY KEY,
                product_id TEXT REFERENCES products(id),
                inventory_id TEXT REFERENCES inventory(id),
                quantity REAL NOT NULL DEFAULT 1,
                unit_of_measure TEXT NOT NULL DEFAULT 'unidad',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS notifications (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL,
                message TEXT,
                read INTEGER NOT NULL DEFAULT 0,
                reference_id TEXT,
                reference_type TEXT,
                user_id TEXT REFERENCES users(id),
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id TEXT PRIMARY KEY,
                user_id TEXT,
                action TEXT NOT NULL,
                entity TEXT NOT NULL,
                entity_id TEXT,
                old_values TEXT,
                new_values TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS analytics_daily_summary (
                id TEXT PRIMARY KEY,
                summary_date TEXT NOT NULL UNIQUE,
                total_sales REAL NOT NULL DEFAULT 0,
                total_orders INTEGER NOT NULL DEFAULT 0,
                avg_ticket REAL NOT NULL DEFAULT 0,
                total_iva REAL NOT NULL DEFAULT 0,
                total_discount REAL NOT NULL DEFAULT 0,
                cash_orders INTEGER NOT NULL DEFAULT 0,
                card_orders INTEGER NOT NULL DEFAULT 0,
                transfer_orders INTEGER NOT NULL DEFAULT 0,
                other_payment_orders INTEGER NOT NULL DEFAULT 0,
                cash_total REAL NOT NULL DEFAULT 0,
                card_total REAL NOT NULL DEFAULT 0,
                transfer_total REAL NOT NULL DEFAULT 0,
                other_payment_total REAL NOT NULL DEFAULT 0,
                total_expenses REAL NOT NULL DEFAULT 0,
                total_manual_income REAL NOT NULL DEFAULT 0,
                peak_hour INTEGER,
                peak_hour_sales REAL NOT NULL DEFAULT 0,
                active_cash_registers INTEGER NOT NULL DEFAULT 0,
                closed_cash_registers INTEGER NOT NULL DEFAULT 0,
                total_counted_cash REAL NOT NULL DEFAULT 0,
                total_expected_cash REAL NOT NULL DEFAULT 0,
                cash_difference REAL NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS analytics_hourly_sales (
                id TEXT PRIMARY KEY,
                hour INTEGER NOT NULL,
                sales_date TEXT NOT NULL,
                total REAL NOT NULL DEFAULT 0,
                order_count INTEGER NOT NULL DEFAULT 0,
                avg_ticket REAL NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS config (
                id TEXT PRIMARY KEY DEFAULT 'default',
                business_name TEXT NOT NULL DEFAULT 'Restaurante',
                nit TEXT NOT NULL DEFAULT '',
                address TEXT NOT NULL DEFAULT '',
                phone TEXT NOT NULL DEFAULT '',
                iva_percentage REAL NOT NULL DEFAULT 19,
                include_iva INTEGER NOT NULL DEFAULT 0,
                suggested_tip REAL NOT NULL DEFAULT 10,
                invoice_prefix TEXT NOT NULL DEFAULT 'FAC',
                logo_path TEXT,
                kitchen_printer_ip TEXT,
                kitchen_printer_port INTEGER DEFAULT 9100,
                principio_options TEXT NOT NULL DEFAULT 'Carne,Pollo,Pescado,Cerdo',
                sopa_options TEXT NOT NULL DEFAULT 'Verduras,Sancocho,Lentejas,Sopa de pollo'
            );

            CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
            CREATE INDEX IF NOT EXISTS idx_products_active ON products(active);
            CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
            CREATE INDEX IF NOT EXISTS idx_orders_created_status ON orders(created_at, status);
            CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
            CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
            CREATE INDEX IF NOT EXISTS idx_order_items_status ON order_items(status);
            CREATE INDEX IF NOT EXISTS idx_order_items_order_status ON order_items(order_id, status);
            CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
            CREATE INDEX IF NOT EXISTS idx_invoices_order ON invoices(order_id);
            CREATE INDEX IF NOT EXISTS idx_inventory_product ON inventory(product_id);
            CREATE INDEX IF NOT EXISTS idx_order_tables_order ON order_tables(order_id);
            CREATE INDEX IF NOT EXISTS idx_tiquetera_users_active ON tiquetera_users(active);
            CREATE INDEX IF NOT EXISTS idx_tiquetera_usages_user ON tiquetera_usages(tiquetera_user_id);
            CREATE INDEX IF NOT EXISTS idx_tiquetera_usages_order ON tiquetera_usages(order_id);
            CREATE INDEX IF NOT EXISTS idx_cash_registers_status ON cash_registers(status);
            CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
            CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(read);
            CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity, entity_id);
            CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

            INSERT OR IGNORE INTO config (id) VALUES ('default');
        ")?;
        // Migration for existing databases that don't have include_iva yet
        let _ = conn.execute(
            "ALTER TABLE config ADD COLUMN include_iva INTEGER NOT NULL DEFAULT 0",
            [],
        );
        // Temporarily disable IVA for all existing databases
        let _ = conn.execute("UPDATE config SET include_iva = 0", []);
        // Add ready_at to orders for kitchen timer
        let _ = conn.execute("ALTER TABLE orders ADD COLUMN ready_at TEXT", []);
        // Add kitchen printer network config
        let _ = conn.execute("ALTER TABLE config ADD COLUMN kitchen_printer_ip TEXT", []);
        let _ = conn.execute(
            "ALTER TABLE config ADD COLUMN kitchen_printer_port INTEGER DEFAULT 9100",
            [],
        );
        // Add principio/sopa meal options
        let _ = conn.execute("ALTER TABLE config ADD COLUMN principio_options TEXT NOT NULL DEFAULT 'Carne,Pollo,Pescado,Cerdo'", []);
        let _ = conn.execute("ALTER TABLE config ADD COLUMN sopa_options TEXT NOT NULL DEFAULT 'Verduras,Sancocho,Lentejas,Sopa de pollo'", []);
        // Add discount to invoices for receipt display
        let _ = conn.execute(
            "ALTER TABLE invoices ADD COLUMN discount REAL NOT NULL DEFAULT 0",
            [],
        );
        // Add delivery and container fees to orders
        let _ = conn.execute(
            "ALTER TABLE orders ADD COLUMN delivery_fee REAL NOT NULL DEFAULT 0",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE orders ADD COLUMN container_fee REAL NOT NULL DEFAULT 0",
            [],
        );
        // Add delivery and container fees to invoices
        let _ = conn.execute(
            "ALTER TABLE invoices ADD COLUMN delivery_fee REAL NOT NULL DEFAULT 0",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE invoices ADD COLUMN container_fee REAL NOT NULL DEFAULT 0",
            [],
        );
        // Add order_id and unit_cost to inventory_movements to support reversal and double-deduction guards
        let _ = conn.execute(
            "ALTER TABLE inventory_movements ADD COLUMN order_id TEXT REFERENCES orders(id)",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE inventory_movements ADD COLUMN unit_cost REAL NOT NULL DEFAULT 0",
            [],
        );
        let _ = conn.execute("CREATE INDEX IF NOT EXISTS idx_inventory_movements_order ON inventory_movements(order_id)", []);
        // Add tiquetera (meal subscription) tables
        let _ = conn.execute("CREATE TABLE IF NOT EXISTS tiquetera_users (id TEXT PRIMARY KEY, name TEXT NOT NULL, document TEXT, monthly_fee REAL NOT NULL DEFAULT 0, meals_total INTEGER NOT NULL DEFAULT 0, meals_used INTEGER NOT NULL DEFAULT 0, meal_max_price REAL NOT NULL DEFAULT 0, start_date TEXT, end_date TEXT, active INTEGER NOT NULL DEFAULT 1, notes TEXT, created_at TEXT NOT NULL)", []);
        let _ = conn.execute("CREATE TABLE IF NOT EXISTS tiquetera_usages (id TEXT PRIMARY KEY, tiquetera_user_id TEXT NOT NULL REFERENCES tiquetera_users(id), order_id TEXT REFERENCES orders(id), meal_date TEXT NOT NULL, created_at TEXT NOT NULL)", []);
        // Add principle/soup columns to order_items for multiple selections
        let _ = conn.execute("ALTER TABLE order_items ADD COLUMN principle TEXT", []);
        let _ = conn.execute("ALTER TABLE order_items ADD COLUMN soup TEXT", []);
        let _ = conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_tiquetera_users_active ON tiquetera_users(active)",
            [],
        );
        let _ = conn.execute("CREATE INDEX IF NOT EXISTS idx_tiquetera_usages_user ON tiquetera_usages(tiquetera_user_id)", []);
        let _ = conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_tiquetera_usages_order ON tiquetera_usages(order_id)",
            [],
        );
        drop(conn);
        self.seed_if_empty()?;
        Ok(())
    }

    fn seed_if_empty(&self) -> SqlResult<()> {
        let conn = self.conn.lock().unwrap();
        let user_count: i64 = conn.query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0))?;
        if user_count > 0 {
            return Ok(());
        }

        let _now = Utc::now().to_rfc3339();
        let gerente_hash = bcrypt::hash("admin123", 4).unwrap();
        let cajero_hash = bcrypt::hash("cajero123", 4).unwrap();
        let cocinero_hash = bcrypt::hash("cocinero123", 4).unwrap();

        conn.execute_batch(&format!("
            INSERT INTO users (id, email, name, role, active, password_hash) VALUES ('seed-gerente', 'admin@restaurante.com', 'Admin Gerente', 'gerente', 1, '{gerente_hash}');
            INSERT INTO users (id, email, name, role, active, password_hash) VALUES ('seed-cajero', 'cajero@restaurante.com', 'Cajero Principal', 'cajero', 1, '{cajero_hash}');
            INSERT INTO users (id, email, name, role, active, password_hash) VALUES ('seed-cocinero', 'cocinero@restaurante.com', 'Cocinero Jefe', 'cocinero', 1, '{cocinero_hash}');

            INSERT INTO categories (id, name, description) VALUES ('seed-cat-1', 'Entradas', 'Platos de entrada y aperitivos');
            INSERT INTO categories (id, name, description) VALUES ('seed-cat-2', 'Platos Principales', 'Platos fuertes y especialidades');
            INSERT INTO categories (id, name, description) VALUES ('seed-cat-3', 'Bebidas', 'Bebidas frias y calientes');
            INSERT INTO categories (id, name, description) VALUES ('seed-cat-4', 'Postres', 'Postres y dulces');
            INSERT INTO categories (id, name, description) VALUES ('seed-cat-5', 'Acompanantes', 'Guarniciones y extras');

            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-1', 'P001', 'Hamburguesa Clasica', 'Carne 150g, queso, lechuga, tomate', 15000, 'seed-cat-2', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-2', 'P002', 'Pizza Personal', 'Pizza 8 porciones, pepperoni', 18000, 'seed-cat-2', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-3', 'P003', 'Pasta Alfredo', 'Pasta con salsa cremosa Alfredo', 16000, 'seed-cat-2', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-4', 'P004', 'Nachos Supreme', 'Nachos con guacamole, queso y pico de gallo', 12000, 'seed-cat-1', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-5', 'P005', 'Alitas BBQ', '6 alitas de pollo con salsa BBQ', 14000, 'seed-cat-1', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-6', 'P006', 'Coca-Cola 500ml', 'Botella 500ml', 5000, 'seed-cat-3', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-7', 'P007', 'Jugo Natural', 'Jugo de fruta natural 400ml', 7000, 'seed-cat-3', '/uploads/placeholder-product.jpg', 5);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-8', 'P008', 'Cerveza Nacional', 'Botella 330ml', 6000, 'seed-cat-3', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-9', 'P009', 'Limonada', 'Limonada natural 400ml', 5000, 'seed-cat-3', '/uploads/placeholder-product.jpg', 5);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-10', 'P010', 'Tiramisu', 'Postre italiano clasico', 10000, 'seed-cat-4', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-11', 'P011', 'Helado Sundae', 'Helado con chocolate y crema', 8000, 'seed-cat-4', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-12', 'P012', 'Papas Fritas', 'Porcion de papas fritas 200g', 7000, 'seed-cat-5', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-13', 'P013', 'Yuca Frita', 'Porcion de yuca frita 200g', 6000, 'seed-cat-5', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-14', 'P014', 'Arroz Mixto', 'Arroz con verduras y pollo', 9000, 'seed-cat-5', '/uploads/placeholder-product.jpg', 19);
            INSERT INTO products (id, code, name, description, price, category_id, image_url, iva_percentage) VALUES ('seed-prod-15', 'P015', 'Cafe Americano', 'Cafe negro 300ml', 4000, 'seed-cat-3', '/uploads/placeholder-product.jpg', 5);

            INSERT INTO tables (id, table_number, capacity) VALUES ('seed-table-1', 1, 4);
            INSERT INTO tables (id, table_number, capacity) VALUES ('seed-table-2', 2, 4);
            INSERT INTO tables (id, table_number, capacity) VALUES ('seed-table-3', 3, 4);
            INSERT INTO tables (id, table_number, capacity) VALUES ('seed-table-4', 4, 2);
            INSERT INTO tables (id, table_number, capacity) VALUES ('seed-table-5', 5, 2);
            INSERT INTO tables (id, table_number, capacity) VALUES ('seed-table-6', 6, 6);
            INSERT INTO tables (id, table_number, capacity) VALUES ('seed-table-7', 7, 6);
            INSERT INTO tables (id, table_number, capacity) VALUES ('seed-table-8', 8, 8);
            INSERT INTO tables (id, table_number, capacity) VALUES ('seed-table-9', 9, 4);
            INSERT INTO tables (id, table_number, capacity) VALUES ('seed-table-10', 10, 10);

            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-1', 'seed-prod-1', 200, 10, 5000, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-2', 'seed-prod-2', 150, 8, 6000, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-3', 'seed-prod-3', 120, 8, 5500, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-4', 'seed-prod-4', 80, 5, 4000, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-5', 'seed-prod-5', 90, 5, 4500, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-6', 'seed-prod-6', 500, 20, 2500, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-7', 'seed-prod-7', 300, 15, 2000, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-8', 'seed-prod-8', 400, 20, 3000, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-9', 'seed-prod-9', 300, 15, 1000, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-10', 'seed-prod-10', 60, 5, 3500, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-11', 'seed-prod-11', 70, 5, 2500, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-12', 'seed-prod-12', 400, 20, 2000, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-13', 'seed-prod-13', 350, 20, 1500, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-14', 'seed-prod-14', 200, 15, 3000, 'unidad');
            INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure) VALUES ('seed-inv-15', 'seed-prod-15', 500, 25, 1000, 'unidad');
        "))?;
        Ok(())
    }

    pub fn generate_id() -> String {
        Uuid::new_v4().to_string()
    }

    pub fn now() -> String {
        Utc::now().to_rfc3339()
    }
}
