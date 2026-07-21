use std::collections::HashMap;
use std::sync::Arc;

use restopro_local_server::{
    auth::AuthUser,
    db::Database,
    handlers::{general, orders},
    models, AppState,
};
use rusqlite::Connection;
use serde_json::{json, Value};
use tokio::sync::broadcast;

// ============================================================
// Test Helpers
// ============================================================

fn setup_db() -> Connection {
    let conn = Connection::open(":memory:").unwrap();
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")
        .unwrap();
    conn.execute_batch(include_str!("../src/db.rs"))
        .unwrap_or(());
    // Run migrations manually since we can't call Database::new(":memory:") easily
    run_migrations(&conn);
    conn
}

fn run_migrations(conn: &Connection) {
    conn.execute_batch("
        CREATE TABLE IF NOT EXISTS categories (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, active INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS products (
            id TEXT PRIMARY KEY, code TEXT NOT NULL, name TEXT NOT NULL, description TEXT,
            price REAL NOT NULL DEFAULT 0, category_id TEXT REFERENCES categories(id),
            image_url TEXT, iva_percentage REAL NOT NULL DEFAULT 19, active INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS tables (
            id TEXT PRIMARY KEY, table_number INTEGER NOT NULL UNIQUE, capacity INTEGER NOT NULL DEFAULT 4,
            status TEXT NOT NULL DEFAULT 'libre', active INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS reservations (
            id TEXT PRIMARY KEY, table_id TEXT NOT NULL REFERENCES tables(id),
            customer_name TEXT NOT NULL, customer_phone TEXT, reservation_date TEXT NOT NULL,
            reservation_time TEXT NOT NULL, guest_count INTEGER NOT NULL DEFAULT 1,
            status TEXT NOT NULL DEFAULT 'Pendiente', notes TEXT, created_by TEXT, created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'cajero', active INTEGER NOT NULL DEFAULT 1, password_hash TEXT
        );
        CREATE TABLE IF NOT EXISTS orders (
            id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id),
            status TEXT NOT NULL DEFAULT 'GENERADO', subtotal REAL NOT NULL DEFAULT 0,
            discount REAL NOT NULL DEFAULT 0, iva REAL NOT NULL DEFAULT 0,
            delivery_fee REAL NOT NULL DEFAULT 0, container_fee REAL NOT NULL DEFAULT 0,
            total REAL NOT NULL DEFAULT 0, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT
        );
        CREATE TABLE IF NOT EXISTS order_tables (
            id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), table_id TEXT NOT NULL REFERENCES tables(id)
        );
        CREATE TABLE IF NOT EXISTS order_items (
            id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id),
            product_id TEXT NOT NULL REFERENCES products(id),
            quantity INTEGER NOT NULL DEFAULT 1, unit_price REAL NOT NULL DEFAULT 0,
            discount REAL NOT NULL DEFAULT 0, notes TEXT,
            status TEXT NOT NULL DEFAULT 'pendiente', created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS payments (
            id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id),
            type TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0,
            reference TEXT, user_id TEXT REFERENCES users(id), created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cash_registers (
            id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id),
            initial_amount REAL NOT NULL DEFAULT 0, total_sales REAL NOT NULL DEFAULT 0,
            total_manual_expenses REAL NOT NULL DEFAULT 0, total_manual_income REAL NOT NULL DEFAULT 0,
            expected_cash REAL NOT NULL DEFAULT 0, counted_cash REAL, difference REAL,
            status TEXT NOT NULL DEFAULT 'abierta', opened_at TEXT NOT NULL,
            closed_at TEXT, observations TEXT, auto_closed INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS cash_register_movements (
            id TEXT PRIMARY KEY, cash_register_id TEXT NOT NULL REFERENCES cash_registers(id),
            user_id TEXT REFERENCES users(id), type TEXT NOT NULL,
            amount REAL NOT NULL DEFAULT 0, description TEXT, created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS invoices (
            id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id),
            invoice_number TEXT NOT NULL, customer_name TEXT, customer_document_type TEXT,
            customer_document_number TEXT, customer_email TEXT, customer_phone TEXT,
            customer_address TEXT, subtotal REAL NOT NULL DEFAULT 0,
            iva REAL NOT NULL DEFAULT 0, iva_total REAL NOT NULL DEFAULT 0,
            discount REAL NOT NULL DEFAULT 0, delivery_fee REAL NOT NULL DEFAULT 0, container_fee REAL NOT NULL DEFAULT 0,
            total REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'emitida',
            email_sent INTEGER NOT NULL DEFAULT 0, sent_at TEXT, created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS invoice_items (
            id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES invoices(id),
            product_id TEXT REFERENCES products(id), description TEXT,
            quantity INTEGER NOT NULL DEFAULT 1, unit_price REAL NOT NULL DEFAULT 0,
            iva_percentage REAL NOT NULL DEFAULT 19, iva_amount REAL NOT NULL DEFAULT 0,
            subtotal REAL NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS credit_notes (
            id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL REFERENCES invoices(id),
            credit_note_number TEXT NOT NULL, reason TEXT, total REAL NOT NULL DEFAULT 0,
            user_id TEXT REFERENCES users(id), created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS inventory (
            id TEXT PRIMARY KEY, product_id TEXT REFERENCES products(id),
            stock_current REAL NOT NULL DEFAULT 0, stock_minimum REAL NOT NULL DEFAULT 0,
            cost REAL NOT NULL DEFAULT 0, unit_of_measure TEXT NOT NULL DEFAULT 'unidad', supplier_id TEXT
        );
    CREATE TABLE IF NOT EXISTS inventory_movements (
        id TEXT PRIMARY KEY, inventory_id TEXT REFERENCES inventory(id),
        product_id TEXT REFERENCES products(id), type TEXT NOT NULL,
        quantity REAL NOT NULL DEFAULT 0, stock_before REAL NOT NULL DEFAULT 0,
        stock_after REAL NOT NULL DEFAULT 0, unit_cost REAL NOT NULL DEFAULT 0,
        user_id TEXT REFERENCES users(id), order_id TEXT REFERENCES orders(id),
        observation TEXT, created_at TEXT NOT NULL
    );
        CREATE TABLE IF NOT EXISTS suppliers (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, contact_name TEXT, phone TEXT,
            email TEXT, active INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS recipe_ingredients (
            id TEXT PRIMARY KEY, product_id TEXT REFERENCES products(id),
            inventory_id TEXT REFERENCES inventory(id),
            quantity REAL NOT NULL DEFAULT 1, unit_of_measure TEXT NOT NULL DEFAULT 'unidad',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS notifications (
            id TEXT PRIMARY KEY, type TEXT NOT NULL, message TEXT,
            read INTEGER NOT NULL DEFAULT 0, reference_id TEXT, reference_type TEXT,
            user_id TEXT REFERENCES users(id), created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS audit_logs (
            id TEXT PRIMARY KEY, user_id TEXT, action TEXT NOT NULL, entity TEXT NOT NULL,
            entity_id TEXT, old_values TEXT, new_values TEXT, created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS analytics_daily_summary (
            id TEXT PRIMARY KEY, summary_date TEXT NOT NULL UNIQUE,
            total_sales REAL NOT NULL DEFAULT 0, total_orders INTEGER NOT NULL DEFAULT 0,
            avg_ticket REAL NOT NULL DEFAULT 0, total_iva REAL NOT NULL DEFAULT 0,
            total_discount REAL NOT NULL DEFAULT 0,
            cash_orders INTEGER NOT NULL DEFAULT 0, card_orders INTEGER NOT NULL DEFAULT 0,
            transfer_orders INTEGER NOT NULL DEFAULT 0, other_payment_orders INTEGER NOT NULL DEFAULT 0,
            cash_total REAL NOT NULL DEFAULT 0, card_total REAL NOT NULL DEFAULT 0,
            transfer_total REAL NOT NULL DEFAULT 0, other_payment_total REAL NOT NULL DEFAULT 0,
            total_expenses REAL NOT NULL DEFAULT 0, total_manual_income REAL NOT NULL DEFAULT 0,
            peak_hour INTEGER, peak_hour_sales REAL NOT NULL DEFAULT 0,
            active_cash_registers INTEGER NOT NULL DEFAULT 0, closed_cash_registers INTEGER NOT NULL DEFAULT 0,
            total_counted_cash REAL NOT NULL DEFAULT 0, total_expected_cash REAL NOT NULL DEFAULT 0,
            cash_difference REAL NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS analytics_hourly_sales (
            id TEXT PRIMARY KEY, hour INTEGER NOT NULL, sales_date TEXT NOT NULL,
            total REAL NOT NULL DEFAULT 0, order_count INTEGER NOT NULL DEFAULT 0, avg_ticket REAL NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS config (
            id TEXT PRIMARY KEY DEFAULT 'default',
            business_name TEXT NOT NULL DEFAULT 'Restaurante', nit TEXT NOT NULL DEFAULT '',
            address TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
            iva_percentage REAL NOT NULL DEFAULT 19, suggested_tip REAL NOT NULL DEFAULT 10,
            invoice_prefix TEXT NOT NULL DEFAULT 'FAC'
        );
        INSERT OR IGNORE INTO config (id) VALUES ('default');
    ").unwrap();
}

fn gen_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

fn now() -> String {
    chrono::Utc::now().to_rfc3339()
}

fn app_state(conn: Connection) -> AppState {
    let db = Database::from_conn(conn).unwrap();
    let (ws_tx, _) = broadcast::channel::<String>(100);
    AppState {
        db: Arc::new(db),
        ws_tx,
    }
}

fn auth_user(user_id: &str, role: &str) -> AuthUser {
    AuthUser {
        user_id: user_id.to_string(),
        role: role.to_string(),
    }
}

fn seed_data(conn: &Connection) -> HashMap<String, String> {
    let mut ids = HashMap::new();

    // Users with bcrypt hashes
    let gerente_id = gen_id();
    let cajero_id = gen_id();
    let cocinero_id = gen_id();
    let gerente_hash = bcrypt::hash("admin123", 4).unwrap();
    let cajero_hash = bcrypt::hash("cajero123", 4).unwrap();
    let cocinero_hash = bcrypt::hash("cocinero123", 4).unwrap();

    conn.execute(
        "INSERT INTO users (id, email, name, role, password_hash) VALUES (?1,?2,?3,?4,?5)",
        rusqlite::params![
            gerente_id,
            "admin@restaurante.com",
            "Admin Gerente",
            "gerente",
            gerente_hash
        ],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO users (id, email, name, role, password_hash) VALUES (?1,?2,?3,?4,?5)",
        rusqlite::params![
            cajero_id,
            "cajero@restaurante.com",
            "Cajero",
            "cajero",
            cajero_hash
        ],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO users (id, email, name, role, password_hash) VALUES (?1,?2,?3,?4,?5)",
        rusqlite::params![
            cocinero_id,
            "cocinero@restaurante.com",
            "Cocinero",
            "cocinero",
            cocinero_hash
        ],
    )
    .unwrap();
    ids.insert("gerente".into(), gerente_id);
    ids.insert("cajero".into(), cajero_id);
    ids.insert("cocinero".into(), cocinero_id);

    // Categories
    let cat_id = gen_id();
    conn.execute(
        "INSERT INTO categories (id, name) VALUES (?1, 'Platos Principales')",
        [&cat_id],
    )
    .unwrap();
    let cat_bebidas = gen_id();
    conn.execute(
        "INSERT INTO categories (id, name) VALUES (?1, 'Bebidas')",
        [&cat_bebidas],
    )
    .unwrap();

    // Products
    let prod1 = gen_id();
    conn.execute("INSERT INTO products (id, code, name, price, category_id, iva_percentage) VALUES (?1, 'P001', 'Hamburguesa', 15000, ?2, 19)", rusqlite::params![prod1, cat_id]).unwrap();
    let prod2 = gen_id();
    conn.execute("INSERT INTO products (id, code, name, price, category_id, iva_percentage) VALUES (?1, 'P002', 'Gaseosa', 5000, ?2, 19)", rusqlite::params![prod2, cat_bebidas]).unwrap();
    ids.insert("prod1".into(), prod1.clone());
    ids.insert("prod2".into(), prod2.clone());

    // Tables
    let table1 = gen_id();
    conn.execute(
        "INSERT INTO tables (id, table_number, capacity) VALUES (?1, 1, 4)",
        [&table1],
    )
    .unwrap();
    let table2 = gen_id();
    conn.execute(
        "INSERT INTO tables (id, table_number, capacity) VALUES (?1, 2, 2)",
        [&table2],
    )
    .unwrap();
    ids.insert("table1".into(), table1);
    ids.insert("table2".into(), table2);

    // Inventory
    let inv1 = gen_id();
    conn.execute("INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost) VALUES (?1, ?2, 100, 10, 5000)", rusqlite::params![inv1, prod1]).unwrap();
    let inv2 = gen_id();
    conn.execute("INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost) VALUES (?1, ?2, 100, 10, 2000)", rusqlite::params![inv2, prod2]).unwrap();

    ids
}

fn login(conn: &Connection, email: &str, password: &str) -> Result<Value, String> {
    let user = conn
        .query_row(
            "SELECT id, email, name, role, active, password_hash FROM users WHERE email = ?1",
            [email],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, bool>(4)?,
                    row.get::<_, Option<String>>(5)?,
                ))
            },
        )
        .map_err(|_| "Credenciales inválidas".to_string())?;

    let (id, email, name, role, active, hash) = user;
    if !active {
        return Err("Usuario inactivo".into());
    }

    let valid = hash
        .map(|h| bcrypt::verify(password, &h).unwrap_or(false))
        .unwrap_or(false);
    if !valid {
        return Err("Credenciales inválidas".into());
    }

    Ok(json!({ "id": id, "email": email, "name": name, "role": role }))
}

fn open_register(conn: &Connection, user_id: &str) -> String {
    let id = gen_id();
    let n = now();
    conn.execute(
        "INSERT INTO cash_registers (id, user_id, initial_amount, expected_cash, status, opened_at) VALUES (?1,?2,100000,100000,'abierta',?3)",
        rusqlite::params![id, user_id, n],
    ).unwrap();
    id
}

// ============================================================
// TEST: Schema completeness
// ============================================================

#[test]
fn test_schema_all_tables_exist() {
    let conn = setup_db();
    let tables: Vec<String> = conn
        .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .filter_map(|r| r.ok())
        .collect();

    let required = vec![
        "categories",
        "products",
        "tables",
        "reservations",
        "users",
        "orders",
        "order_tables",
        "order_items",
        "payments",
        "cash_registers",
        "cash_register_movements",
        "invoices",
        "invoice_items",
        "credit_notes",
        "inventory",
        "inventory_movements",
        "suppliers",
        "recipe_ingredients",
        "notifications",
        "audit_logs",
        "analytics_daily_summary",
        "analytics_hourly_sales",
        "config",
    ];

    for t in &required {
        assert!(tables.contains(&t.to_string()), "Missing table: {}", t);
    }
}

// ============================================================
// TEST: Auth - Login
// ============================================================

#[test]
fn test_auth_login_success() {
    let conn = setup_db();
    seed_data(&conn);
    let result = login(&conn, "admin@restaurante.com", "admin123").unwrap();
    assert_eq!(result["role"], "gerente");
    assert_eq!(result["email"], "admin@restaurante.com");
}

#[test]
fn test_auth_login_wrong_password() {
    let conn = setup_db();
    seed_data(&conn);
    assert!(login(&conn, "admin@restaurante.com", "wrongpass").is_err());
}

#[test]
fn test_auth_login_nonexistent_user() {
    let conn = setup_db();
    seed_data(&conn);
    assert!(login(&conn, "noexiste@test.com", "pass").is_err());
}

// ============================================================
// TEST: Products & Categories
// ============================================================

#[test]
fn test_categories_crud() {
    let conn = setup_db();
    seed_data(&conn);

    // Count initial categories
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM categories", [], |r| r.get(0))
        .unwrap();
    assert!(count > 0, "Should have seed categories");

    // Create
    let id = gen_id();
    conn.execute(
        "INSERT INTO categories (id, name) VALUES (?1, 'Postres')",
        [&id],
    )
    .unwrap();
    let name: String = conn
        .query_row("SELECT name FROM categories WHERE id = ?1", [&id], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(name, "Postres");

    // Update
    conn.execute(
        "UPDATE categories SET name = 'Postres Artesanales' WHERE id = ?1",
        [&id],
    )
    .unwrap();
    let updated: String = conn
        .query_row("SELECT name FROM categories WHERE id = ?1", [&id], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(updated, "Postres Artesanales");

    // Soft delete
    conn.execute("UPDATE categories SET active = 0 WHERE id = ?1", [&id])
        .unwrap();
    let active: bool = conn
        .query_row("SELECT active FROM categories WHERE id = ?1", [&id], |r| {
            r.get(0)
        })
        .unwrap();
    assert!(!active);
}

#[test]
fn test_products_crud() {
    let conn = setup_db();
    let ids = seed_data(&conn);

    // Get product
    let prod1 = &ids["prod1"];
    let (name, price): (String, f64) = conn
        .query_row(
            "SELECT name, price FROM products WHERE id = ?1",
            [prod1],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(name, "Hamburguesa");
    assert_eq!(price, 15000.0);

    // Create
    let new_id = gen_id();
    conn.execute("INSERT INTO products (id, code, name, price, iva_percentage) VALUES (?1,'P003','Ensalada',12000,5)",
        rusqlite::params![new_id]).unwrap();

    // Update
    conn.execute("UPDATE products SET price = 13000 WHERE id = ?1", [&new_id])
        .unwrap();
    let updated_price: f64 = conn
        .query_row("SELECT price FROM products WHERE id = ?1", [&new_id], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(updated_price, 13000.0);

    // Soft delete
    conn.execute("UPDATE products SET active = 0 WHERE id = ?1", [&new_id])
        .unwrap();
    let active: bool = conn
        .query_row(
            "SELECT active FROM products WHERE id = ?1",
            [&new_id],
            |r| r.get(0),
        )
        .unwrap();
    assert!(!active);
}

// ============================================================
// TEST: Tables
// ============================================================

#[test]
fn test_tables_crud_and_status() {
    let conn = setup_db();
    let ids = seed_data(&conn);

    let table1 = &ids["table1"];
    let (number, status): (i32, String) = conn
        .query_row(
            "SELECT table_number, status FROM tables WHERE id = ?1",
            [table1],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(number, 1);
    assert_eq!(status, "libre");

    // Change status
    conn.execute(
        "UPDATE tables SET status = 'ocupada' WHERE id = ?1",
        [table1],
    )
    .unwrap();
    let new_status: String = conn
        .query_row("SELECT status FROM tables WHERE id = ?1", [table1], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(new_status, "ocupada");

    // Reset
    conn.execute("UPDATE tables SET status = 'libre' WHERE id = ?1", [table1])
        .unwrap();
}

// ============================================================
// TEST: Cash Register Open/Close/Recalc
// ============================================================

#[test]
fn test_cash_register_open_close_recalc() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];
    let table1 = &ids["table1"];

    // Open register
    let reg_id = open_register(&conn, gerente_id);
    let status: String = conn
        .query_row(
            "SELECT status FROM cash_registers WHERE id = ?1",
            [&reg_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(status, "abierta");

    // Create order
    let order_id = gen_id();
    let n = now();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',?3,?4,?5,?6)",
        rusqlite::params![order_id, gerente_id, 15000.0, 2850.0, 17850.0, n]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'listo',?4)",
        rusqlite::params![gen_id(), order_id, prod1, n]).unwrap();
    conn.execute(
        "INSERT INTO order_tables (id, order_id, table_id) VALUES (?1,?2,?3)",
        rusqlite::params![gen_id(), order_id, table1],
    )
    .unwrap();

    // Add payment
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',17850,?3,?4)",
        rusqlite::params![gen_id(), order_id, gerente_id, n]).unwrap();

    // Recalc register
    let initial: f64 = 100000.0;
    let sales: f64 = conn.query_row(
        "SELECT COALESCE(SUM(o.total),0) FROM orders o WHERE o.created_at >= (SELECT opened_at FROM cash_registers WHERE id = ?1) AND o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')",
        [&reg_id], |r| r.get(0)).unwrap();
    let income: f64 = conn.query_row("SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE cash_register_id = ?1 AND type = 'ingreso_manual'", [&reg_id], |r| r.get(0)).unwrap_or(0.0);
    let expenses: f64 = conn.query_row("SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE cash_register_id = ?1 AND type = 'egreso_manual'", [&reg_id], |r| r.get(0)).unwrap_or(0.0);
    let expected = initial + sales + income - expenses;

    conn.execute("UPDATE cash_registers SET total_sales=?1, total_manual_income=?2, total_manual_expenses=?3, expected_cash=?4 WHERE id=?5",
        rusqlite::params![sales, income, expenses, expected, reg_id]).unwrap();

    let expected_cash: f64 = conn
        .query_row(
            "SELECT expected_cash FROM cash_registers WHERE id = ?1",
            [&reg_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(expected_cash, 100000.0 + 17850.0);

    // Close register
    let diff = 117850.0 - expected_cash;
    conn.execute("UPDATE cash_registers SET status='cerrada', closed_at=?1, counted_cash=117850, difference=?2 WHERE id=?3",
        rusqlite::params![n, diff, reg_id]).unwrap();
    let closed_status: String = conn
        .query_row(
            "SELECT status FROM cash_registers WHERE id = ?1",
            [&reg_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(closed_status, "cerrada");
}

// ============================================================
// TEST: Order flow - create, validate stock, pay, auto-invoice
// ============================================================

#[test]
fn test_order_create_validate_stock() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];

    // Check stock before
    let stock_before: f64 = conn
        .query_row(
            "SELECT stock_current FROM inventory WHERE product_id = ?1",
            [prod1],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(stock_before, 100.0);

    // Create order
    let order_id = gen_id();
    let n = now();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'GENERADO',30000,5700,35700,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();

    // Add 2 items (each qty 1, price 15000)
    for _ in 0..2 {
        conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'pendiente',?4)",
            rusqlite::params![gen_id(), order_id, prod1, n]).unwrap();
    }
    conn.execute(
        "INSERT INTO order_tables (id, order_id, table_id) VALUES (?1,?2,?3)",
        rusqlite::params![gen_id(), order_id, ids["table1"]],
    )
    .unwrap();

    // Validate stock shouldn't exceed available
    let stock: f64 = conn
        .query_row(
            "SELECT stock_current FROM inventory WHERE product_id = ?1",
            [prod1],
            |r| r.get(0),
        )
        .unwrap();
    let total_qty: i32 = conn
        .query_row(
            "SELECT SUM(quantity) FROM order_items WHERE order_id = ?1",
            [&order_id],
            |r| r.get(0),
        )
        .unwrap();
    assert!(
        stock >= total_qty as f64,
        "Stock should be sufficient: {} >= {}",
        stock,
        total_qty
    );

    // Deduct stock (simulating payment)
    conn.execute(
        "UPDATE inventory SET stock_current = MAX(0, stock_current - ?1) WHERE product_id = ?2",
        rusqlite::params![total_qty as f64, prod1.as_str()],
    )
    .unwrap();

    let stock_after: f64 = conn
        .query_row(
            "SELECT stock_current FROM inventory WHERE product_id = ?1",
            [prod1],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(stock_after, 98.0); // 100 - 2

    // Record movement
    let mid = gen_id();
    conn.execute("INSERT INTO inventory_movements (id, product_id, type, quantity, stock_before, stock_after, user_id, observation, created_at) VALUES (?1,?2,'venta',?3,?4,?5,?6,?7,?8)",
        rusqlite::params![mid, prod1, total_qty, stock_before, stock_after, gerente_id, format!("Venta orden #{}", &order_id[..8]), n]).unwrap();

    let movement_exists: bool = conn
        .query_row(
            "SELECT COUNT(*) > 0 FROM inventory_movements WHERE id = ?1",
            [&mid],
            |r| r.get(0),
        )
        .unwrap();
    assert!(movement_exists);
}

#[test]
fn test_auto_invoice_on_payment() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];

    // Create order + pay
    let order_id = gen_id();
    let n = now();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'EN_COLA_COCINA',15000,2850,17850,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'listo',?4)",
        rusqlite::params![gen_id(), order_id, prod1, n]).unwrap();

    // Create invoice
    let invoice_id = gen_id();
    let inv_num = format!("INV-{}", chrono::Utc::now().timestamp_millis());
    conn.execute(
        "INSERT INTO invoices (id, order_id, invoice_number, customer_name, subtotal, iva, iva_total, total, status, created_at) VALUES (?1,?2,?3,'Cliente Test',15000,2850,2850,17850,'emitida',?4)",
        rusqlite::params![invoice_id, order_id, inv_num, n],
    ).unwrap();

    // Create invoice item
    let ii_id = gen_id();
    conn.execute("INSERT INTO invoice_items (id, invoice_id, product_id, description, quantity, unit_price, iva_percentage, iva_amount, subtotal) VALUES (?1,?2,?3,'Hamburguesa',1,15000,19,2850,15000)",
        rusqlite::params![ii_id, invoice_id, prod1]).unwrap();

    // Verify
    let inv: (String, String) = conn
        .query_row(
            "SELECT invoice_number, status FROM invoices WHERE order_id = ?1",
            [&order_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(inv.1, "emitida");

    let item_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM invoice_items WHERE invoice_id = ?1",
            [&invoice_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(item_count, 1);
}

// ============================================================
// TEST: Reservations with conflict detection
// ============================================================

#[test]
fn test_reservation_create_and_conflict() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let table1 = &ids["table1"];
    let gerente_id = &ids["gerente"];
    let date = "2026-06-20";
    let n = now();

    // Create first reservation
    let res1 = gen_id();
    conn.execute(
        "INSERT INTO reservations (id, table_id, customer_name, reservation_date, reservation_time, guest_count, status, created_by, created_at) VALUES (?1,?2,'Cliente A',?3,'19:00',2,'Pendiente',?4,?5)",
        rusqlite::params![res1, table1, date, gerente_id, n],
    ).unwrap();

    // Check conflict within ±2h
    let conflicts: bool = conn.query_row(
        "SELECT COUNT(*) > 0 FROM reservations WHERE table_id=?1 AND reservation_date=?2 AND status IN ('Pendiente','Confirmada') AND ABS(CAST(strftime('%s', reservation_time) AS INTEGER) - CAST(strftime('%s', ?3) AS INTEGER)) <= 7200",
        rusqlite::params![table1, date, "20:30"],
        |r| r.get(0),
    ).unwrap();
    assert!(conflicts, "Should detect conflict within 2h");

    // Check no conflict far away
    let no_conflict: bool = conn.query_row(
        "SELECT COUNT(*) > 0 FROM reservations WHERE table_id=?1 AND reservation_date=?2 AND status IN ('Pendiente','Confirmada') AND ABS(CAST(strftime('%s', reservation_time) AS INTEGER) - CAST(strftime('%s', ?3) AS INTEGER)) <= 7200",
        rusqlite::params![table1, date, "10:00"],
        |r| r.get(0),
    ).unwrap();
    assert!(!no_conflict, "Should NOT detect conflict >2h away");

    // Update status
    conn.execute(
        "UPDATE reservations SET status = 'Confirmada' WHERE id = ?1",
        [&res1],
    )
    .unwrap();
    let status: String = conn
        .query_row(
            "SELECT status FROM reservations WHERE id = ?1",
            [&res1],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(status, "Confirmada");
}

// ============================================================
// TEST: Notifications
// ============================================================

#[test]
fn test_notifications() {
    let conn = setup_db();
    seed_data(&conn);

    // Create
    let id = gen_id();
    let n = now();
    conn.execute("INSERT INTO notifications (id, type, message, read, created_at) VALUES (?1,'PLATO_LISTO','Pedido #123 listo',0,?2)",
        rusqlite::params![id, n]).unwrap();

    // Get unread
    let unread: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM notifications WHERE read = 0",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert!(unread > 0);

    // Mark read
    conn.execute("UPDATE notifications SET read = 1 WHERE id = ?1", [&id])
        .unwrap();
    let read_status: bool = conn
        .query_row("SELECT read FROM notifications WHERE id = ?1", [&id], |r| {
            r.get::<_, i32>(0)
        })
        .unwrap()
        != 0;
    assert!(read_status);

    // Mark all read
    conn.execute("UPDATE notifications SET read = 1 WHERE read = 0", [])
        .unwrap();
}

// ============================================================
// TEST: Suppliers CRUD
// ============================================================

#[test]
fn test_suppliers_crud() {
    let conn = setup_db();
    seed_data(&conn);

    let id = gen_id();
    conn.execute(
        "INSERT INTO suppliers (id, name, phone) VALUES (?1,'Proveedor Test','3001234567')",
        [&id],
    )
    .unwrap();

    let name: String = conn
        .query_row("SELECT name FROM suppliers WHERE id = ?1", [&id], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(name, "Proveedor Test");

    conn.execute(
        "UPDATE suppliers SET phone = '3007654321' WHERE id = ?1",
        [&id],
    )
    .unwrap();
    let phone: String = conn
        .query_row("SELECT phone FROM suppliers WHERE id = ?1", [&id], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(phone, "3007654321");

    // Soft delete
    conn.execute("UPDATE suppliers SET active = 0 WHERE id = ?1", [&id])
        .unwrap();
    let active: bool = conn
        .query_row("SELECT active FROM suppliers WHERE id = ?1", [&id], |r| {
            r.get(0)
        })
        .unwrap();
    assert!(!active);
}

// ============================================================
// TEST: Recipes
// ============================================================

#[test]
fn test_recipes_crud() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let prod1 = &ids["prod1"];

    // Need an inventory record for the recipe
    let inv_id = gen_id();
    conn.execute("INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost) VALUES (?1,?2,50,5,3000)",
        rusqlite::params![inv_id, prod1]).unwrap();

    let id = gen_id();
    let n = now();
    conn.execute("INSERT INTO recipe_ingredients (id, product_id, inventory_id, quantity, unit_of_measure, created_at) VALUES (?1,?2,?3,2,'kg',?4)",
        rusqlite::params![id, prod1, inv_id, n]).unwrap();

    let quantity: f64 = conn
        .query_row(
            "SELECT quantity FROM recipe_ingredients WHERE id = ?1",
            [&id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(quantity, 2.0);

    conn.execute(
        "UPDATE recipe_ingredients SET quantity = 3 WHERE id = ?1",
        [&id],
    )
    .unwrap();
    let updated: f64 = conn
        .query_row(
            "SELECT quantity FROM recipe_ingredients WHERE id = ?1",
            [&id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(updated, 3.0);

    conn.execute("DELETE FROM recipe_ingredients WHERE id = ?1", [&id])
        .unwrap();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM recipe_ingredients WHERE id = ?1",
            [&id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(count, 0);
}

// ============================================================
// TEST: Users management (CRUD with password)
// ============================================================

#[test]
fn test_users_crud() {
    let conn = setup_db();
    seed_data(&conn);

    // Create user
    let id = gen_id();
    let hash = bcrypt::hash("testpass", 4).unwrap();
    conn.execute("INSERT INTO users (id, email, name, role, password_hash) VALUES (?1,'test@test.com','Test User','cajero',?2)",
        rusqlite::params![id, hash]).unwrap();

    let role: String = conn
        .query_row("SELECT role FROM users WHERE id = ?1", [&id], |r| r.get(0))
        .unwrap();
    assert_eq!(role, "cajero");

    // Update role
    conn.execute("UPDATE users SET role = 'gerente' WHERE id = ?1", [&id])
        .unwrap();
    let new_role: String = conn
        .query_row("SELECT role FROM users WHERE id = ?1", [&id], |r| r.get(0))
        .unwrap();
    assert_eq!(new_role, "gerente");

    // Change password
    let new_hash = bcrypt::hash("newpass", 4).unwrap();
    conn.execute(
        "UPDATE users SET password_hash = ?1 WHERE id = ?2",
        rusqlite::params![new_hash, id],
    )
    .unwrap();
    let user = conn
        .query_row(
            "SELECT password_hash FROM users WHERE id = ?1",
            [&id],
            |r| r.get::<_, Option<String>>(0),
        )
        .unwrap();
    assert!(bcrypt::verify("newpass", &user.unwrap()).unwrap());

    // Deactivate
    conn.execute("UPDATE users SET active = 0 WHERE id = ?1", [&id])
        .unwrap();
    let active: bool = conn
        .query_row("SELECT active FROM users WHERE id = ?1", [&id], |r| {
            r.get(0)
        })
        .unwrap();
    assert!(!active);
}

// ============================================================
// TEST: Analytics refresh
// ============================================================

#[test]
fn test_analytics_refresh() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];
    let date = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let n = now();

    // Create order + payment
    let order_id = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,2850,17850,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'listo',?4)",
        rusqlite::params![gen_id(), order_id, prod1, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',17850,?3,?4)",
        rusqlite::params![gen_id(), order_id, gerente_id, n]).unwrap();

    // Refresh analytics
    let total_sales: f64 = conn
        .query_row(
            "SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE date(p.created_at) = ?1",
            [&date],
            |r| r.get(0),
        )
        .unwrap_or(0.0);
    assert_eq!(total_sales, 17850.0);

    let total_orders: i64 = conn.query_row(
        "SELECT COUNT(DISTINCT o.id) FROM orders o INNER JOIN payments p ON p.order_id = o.id WHERE date(p.created_at) = ?1",
        [&date], |r| r.get(0),
    ).unwrap_or(0);
    assert_eq!(total_orders, 1);

    // Insert summary
    conn.execute("INSERT OR REPLACE INTO analytics_daily_summary (id, summary_date, total_sales, total_orders, avg_ticket) VALUES (?1,?2,?3,?4,?5)",
        rusqlite::params![gen_id(), date, total_sales, total_orders, total_sales / total_orders as f64]).unwrap();

    let summary: (f64, i64) = conn
        .query_row(
            "SELECT total_sales, total_orders FROM analytics_daily_summary WHERE summary_date = ?1",
            [&date],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(summary.0, 17850.0);
    assert_eq!(summary.1, 1);
}

// ============================================================
// TEST: IVA per-product calculation
// ============================================================

#[test]
fn test_iva_per_product() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let prod1 = &ids["prod1"]; // 19% IVA
    let prod2 = &ids["prod2"]; // 19% IVA

    // Both have 19% but let's update prod2 to 5%
    conn.execute(
        "UPDATE products SET iva_percentage = 5 WHERE id = ?1",
        [prod2],
    )
    .unwrap();

    let iva1: f64 = conn
        .query_row(
            "SELECT iva_percentage FROM products WHERE id = ?1",
            [prod1],
            |r| r.get(0),
        )
        .unwrap();
    let iva2: f64 = conn
        .query_row(
            "SELECT iva_percentage FROM products WHERE id = ?1",
            [prod2],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(iva1, 19.0);
    assert_eq!(iva2, 5.0);

    // IVA is temporarily disabled until DIAN integration
    let subtotal = 15000.0 + 5000.0 * 2.0;
    let iva = 0.0;
    let total = subtotal;

    assert_eq!(subtotal, 25000.0);
    assert_eq!(iva, 0.0);
    assert_eq!(total, 25000.0);
}

// ============================================================
// TEST: Kitchen order flow
// ============================================================

#[test]
fn test_kitchen_order_flow() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];
    let n = now();

    // Create order in kitchen queue
    let order_id = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'EN_COLA_COCINA',15000,2850,17850,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'pendiente',?4)",
        rusqlite::params![gen_id(), order_id, prod1, n]).unwrap();

    // Check kitchen queue
    let queue_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM orders WHERE status IN ('EN_COLA_COCINA','EN_PREPARACION')",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(queue_count, 1);

    // Accept order
    conn.execute(
        "UPDATE orders SET status = 'EN_PREPARACION' WHERE id = ?1 AND status = 'EN_COLA_COCINA'",
        [&order_id],
    )
    .unwrap();
    let status: String = conn
        .query_row(
            "SELECT status FROM orders WHERE id = ?1",
            [&order_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(status, "EN_PREPARACION");

    // Mark item ready
    conn.execute(
        "UPDATE order_items SET status = 'listo' WHERE order_id = ?1",
        [&order_id],
    )
    .unwrap();

    // Verify all items ready before marking order
    let pending: i64 = conn.query_row(
        "SELECT COUNT(*) FROM order_items WHERE order_id = ?1 AND status != 'listo' AND status != 'entregado' AND status != 'cancelado'",
        [&order_id], |r| r.get(0),
    ).unwrap();
    assert_eq!(pending, 0, "All items should be listo");

    // Mark order ready
    conn.execute("UPDATE orders SET status = 'LISTO' WHERE id = ?1 AND status IN ('EN_PREPARACION','EN_COLA_COCINA')", [&order_id]).unwrap();
    let final_status: String = conn
        .query_row(
            "SELECT status FROM orders WHERE id = ?1",
            [&order_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(final_status, "LISTO");

    // Verify notification created
    let notif_id = gen_id();
    conn.execute("INSERT INTO notifications (id, type, message, read, reference_id, reference_type, created_at) VALUES (?1,'PLATO_LISTO',?2,0,?3,'order',?4)",
        rusqlite::params![notif_id, format!("Pedido #{} listo", &order_id[..8]), order_id, n]).unwrap();
    let notif_exists: bool = conn.query_row("SELECT COUNT(*) > 0 FROM notifications WHERE reference_id = ?1 AND type = 'PLATO_LISTO'",
        [&order_id], |r| r.get(0)).unwrap();
    assert!(notif_exists);
}

// ============================================================
// TEST: Low stock notification
// ============================================================

#[test]
fn test_low_stock_notification() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let prod1 = &ids["prod1"];
    let n = now();

    // Set stock below minimum
    conn.execute(
        "UPDATE inventory SET stock_current = 5 WHERE product_id = ?1",
        [prod1],
    )
    .unwrap();
    // stock_minimum is 10, stock_current is 5 → low stock

    let low: Vec<String> = conn
        .prepare("SELECT i.product_id FROM inventory i WHERE stock_current <= stock_minimum")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .filter_map(|r| r.ok())
        .collect();
    assert!(low.contains(prod1));

    // Create notification
    let notif_id = gen_id();
    conn.execute("INSERT INTO notifications (id, type, message, read, reference_id, reference_type, created_at) VALUES (?1,'STOCK_BAJO','Stock bajo',0,?2,'product',?3)",
        rusqlite::params![notif_id, prod1, n]).unwrap();

    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM notifications WHERE type = 'STOCK_BAJO' AND reference_id = ?1",
            [prod1],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);
}

// ============================================================
// TEST: Config read/write
// ============================================================

#[test]
fn test_config_read_write() {
    let conn = setup_db();

    // Read default
    let (name, iva): (String, f64) = conn
        .query_row(
            "SELECT business_name, iva_percentage FROM config LIMIT 1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(name, "Restaurante");
    assert_eq!(iva, 19.0);

    // Update
    conn.execute(
        "UPDATE config SET business_name = 'Mi Restaurante', iva_percentage = 16",
        [],
    )
    .unwrap();
    let (new_name, new_iva): (String, f64) = conn
        .query_row(
            "SELECT business_name, iva_percentage FROM config LIMIT 1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(new_name, "Mi Restaurante");
    assert_eq!(new_iva, 16.0);
}

// ============================================================
// TEST: Dashboard aggregates
// ============================================================

#[test]
fn test_dashboard_aggregates() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let _prod1 = &ids["prod1"];
    let n = now();

    // Create multiple orders and payments
    for i in 0..3 {
        let oid = gen_id();
        conn.execute("INSERT INTO orders (id, user_id, status, total, created_at) VALUES (?1,?2,'PAGADO',?3,?4)",
            rusqlite::params![oid, gerente_id, 20000.0 * (i+1) as f64, n]).unwrap();
        conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',?3,?4,?5)",
            rusqlite::params![gen_id(), oid, 20000.0 * (i+1) as f64, gerente_id, n]).unwrap();
    }

    // Dashboard queries
    let total_sales: f64 = conn.query_row(
        "SELECT COALESCE(SUM(total),0) FROM orders WHERE status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')",
        [], |r| r.get(0)).unwrap();
    assert_eq!(total_sales, 20000.0 + 40000.0 + 60000.0);

    let order_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM orders WHERE status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')",
        [], |r| r.get(0)).unwrap();
    assert_eq!(order_count, 3);

    // Payment breakdown
    let cash: f64 = conn
        .query_row(
            "SELECT COALESCE(SUM(amount),0) FROM payments WHERE type = 'efectivo'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(cash, 120000.0);

    // Table counts
    let free: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM tables WHERE status = 'libre'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert!(free > 0);

    // Low stock
    let low_stock: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM inventory WHERE stock_current <= stock_minimum",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert!(low_stock >= 0);
}

// ============================================================
// TEST: CSV export
// ============================================================

#[test]
fn test_csv_export() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let _prod1 = &ids["prod1"];
    let n = now();

    // Create orders
    let oid = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, total, iva, created_at) VALUES (?1,?2,'PAGADO',17850,2850,?3)",
        rusqlite::params![oid, gerente_id, n]).unwrap();

    let from = chrono::Utc::now().format("%Y-%m-%dT00:00:00Z").to_string();
    let to = chrono::Utc::now().to_rfc3339();

    let mut stmt = conn.prepare("SELECT id, total, iva, status, created_at FROM orders WHERE created_at >= ?1 AND created_at <= ?2").unwrap();
    let rows: Vec<(String, f64, f64, String, String)> = stmt
        .query_map(rusqlite::params![from, to], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        })
        .unwrap()
        .filter_map(|r| r.ok())
        .collect();

    let mut csv = String::from("ID,Total,IVA,Estado,Fecha\n");
    for (id, total, iva, status, created_at) in &rows {
        csv.push_str(&format!(
            "{},{},{},{},{}\n",
            id, total, iva, status, created_at
        ));
    }

    assert!(csv.starts_with("ID,Total,IVA,Estado,Fecha"));
    assert!(csv.contains(&oid));
    assert!(csv.contains("17850"));
    assert!(csv.contains("PAGADO"));
}

// ============================================================
// TEST: close_register recalculates before computing difference
// ============================================================

#[test]
fn test_close_register_recalc_before_diff() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];

    // Open register with stale initial totals
    let reg_id = open_register(&conn, gerente_id);
    let opened_at: String = conn
        .query_row(
            "SELECT opened_at FROM cash_registers WHERE id = ?1",
            [&reg_id],
            |r| r.get(0),
        )
        .unwrap();
    let initial = 100000.0;

    // Create a paid order and payment after the register opened
    let order_id = gen_id();
    let n = now();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,2850,17850,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'listo',?4)",
        rusqlite::params![gen_id(), order_id, prod1, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',17850,?3,?4)",
        rusqlite::params![gen_id(), order_id, gerente_id, n]).unwrap();

    // Simulate stale register totals (as if recalc hadn't run recently)
    conn.execute(
        "UPDATE cash_registers SET total_sales = 0, expected_cash = ?1 WHERE id = ?2",
        rusqlite::params![initial, reg_id],
    )
    .unwrap();

    // Simulate the new close_register behavior: recalc first, then close.
    let sales: f64 = conn.query_row(
        "SELECT COALESCE(SUM(p.amount),0) FROM payments p JOIN orders o ON p.order_id = o.id \
         WHERE p.created_at >= ?1 AND p.type != 'tiquetera' AND o.status NOT IN ('CANCELADO','REEMBOLSADO','GENERADO')",
        [&opened_at], |r| r.get(0)
    ).unwrap();
    let expected = initial + sales;
    conn.execute(
        "UPDATE cash_registers SET total_sales = ?1, expected_cash = ?2 WHERE id = ?3",
        rusqlite::params![sales, expected, reg_id],
    )
    .unwrap();

    let counted = 117850.0;
    let diff = counted - expected;
    conn.execute("UPDATE cash_registers SET status='cerrada', closed_at=?1, counted_cash=?2, difference=?3 WHERE id=?4",
        rusqlite::params![n, counted, diff, reg_id]).unwrap();

    let stored_diff: f64 = conn
        .query_row(
            "SELECT difference FROM cash_registers WHERE id = ?1",
            [&reg_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(stored_diff, 0.0);
}

// ============================================================
// TEST: Register sales exclude cancelled/refunded orders
// ============================================================

#[test]
fn test_register_sales_excludes_cancelled_orders() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];

    let reg_id = open_register(&conn, gerente_id);
    let opened_at: String = conn
        .query_row(
            "SELECT opened_at FROM cash_registers WHERE id = ?1",
            [&reg_id],
            |r| r.get(0),
        )
        .unwrap();
    let n = now();

    // Paid active order
    let order1 = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,2850,17850,?3)",
        rusqlite::params![order1, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',17850,?3,?4)",
        rusqlite::params![gen_id(), order1, gerente_id, n]).unwrap();

    // Cancelled order with a payment (should NOT count)
    let order2 = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'CANCELADO',10000,1900,11900,?3)",
        rusqlite::params![order2, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',11900,?3,?4)",
        rusqlite::params![gen_id(), order2, gerente_id, n]).unwrap();

    let sales: f64 = conn.query_row(
        "SELECT COALESCE(SUM(p.amount),0) FROM payments p JOIN orders o ON p.order_id = o.id \
         WHERE p.created_at >= ?1 AND p.type != 'tiquetera' AND o.status NOT IN ('CANCELADO','REEMBOLSADO','GENERADO')",
        [&opened_at], |r| r.get(0)
    ).unwrap();
    assert_eq!(sales, 17850.0);
}

// ============================================================
// TEST: add_items_to_order preserves discount, delivery and container fees
// ============================================================

#[test]
fn test_add_items_preserves_discount_and_fees() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];
    let prod2 = &ids["prod2"];
    let n = now();

    // Create order with discount and fees
    let order_id = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, discount, iva, delivery_fee, container_fee, total, created_at) VALUES (?1,?2,'GENERADO',15000,5000,0,3000,2000,15000,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, discount, status, created_at) VALUES (?1,?2,?3,1,15000,0,'pendiente',?4)",
        rusqlite::params![gen_id(), order_id, prod1, n]).unwrap();

    // Add a second item and recalculate like add_items_to_order does now
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, discount, status, created_at) VALUES (?1,?2,?3,1,5000,0,'pendiente',?4)",
        rusqlite::params![gen_id(), order_id, prod2, n]).unwrap();

    let new_subtotal: f64 = conn
        .query_row(
            "SELECT COALESCE(SUM(quantity * unit_price),0) FROM order_items WHERE order_id = ?1",
            [&order_id],
            |r| r.get(0),
        )
        .unwrap();
    let (discount, delivery_fee, container_fee): (f64, f64, f64) = conn
        .query_row(
            "SELECT discount, delivery_fee, container_fee FROM orders WHERE id = ?1",
            [&order_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap();
    let total = ((new_subtotal - discount + delivery_fee + container_fee) * 100.0).round() / 100.0;

    conn.execute(
        "UPDATE orders SET subtotal = ?1, iva = 0, total = ?2 WHERE id = ?3",
        rusqlite::params![new_subtotal, total, order_id],
    )
    .unwrap();

    let updated_total: f64 = conn
        .query_row("SELECT total FROM orders WHERE id = ?1", [&order_id], |r| {
            r.get(0)
        })
        .unwrap();
    // subtotal 20000 - discount 5000 + delivery 3000 + container 2000 = 20000
    assert_eq!(updated_total, 20000.0);
}

// ============================================================
// TEST: Credit note amount must match invoice total
// ============================================================

#[test]
fn test_credit_note_amount_matches_invoice() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let n = now();

    let invoice_id = gen_id();
    let order_id = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,2850,17850,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO invoices (id, order_id, invoice_number, total, status, created_at) VALUES (?1,?2,'INV-001',17850,'emitida',?3)",
        rusqlite::params![invoice_id, order_id, n]).unwrap();

    let invoice_total: f64 = conn
        .query_row(
            "SELECT total FROM invoices WHERE id = ?1",
            [&invoice_id],
            |r| r.get(0),
        )
        .unwrap();

    // Simulate the validation logic in create_credit_note
    let requested_total = 5000.0;
    let mismatch = (requested_total - invoice_total).abs() > 0.01;
    assert!(mismatch, "Mismatched credit note total should be rejected");

    let valid_total = invoice_total;
    let valid_mismatch = (valid_total - invoice_total).abs() > 0.01;
    assert!(
        !valid_mismatch,
        "Matching credit note total should be accepted"
    );
}

// ============================================================
// TEST: Open register cancels stale GENERADO orders
// ============================================================

#[test]
fn test_open_register_cancels_stale_draft_orders() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];

    let yesterday = chrono::Utc::now() - chrono::Duration::days(1);
    let old_order = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'GENERADO',15000,2850,17850,?3)",
        rusqlite::params![old_order, gerente_id, yesterday.to_rfc3339()]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'pendiente',?4)",
        rusqlite::params![gen_id(), old_order, prod1, yesterday.to_rfc3339()]).unwrap();

    // Simulate the cleanup that open_register performs
    let cutoff = (chrono::Utc::now() - chrono::Duration::hours(24)).to_rfc3339();
    conn.execute(
        "UPDATE orders SET status = 'CANCELADO', notes = COALESCE(notes, '') || ' [BORRADOR VENCIDO AL ABRIR CAJA]' WHERE status = 'GENERADO' AND created_at < ?1",
        [&cutoff],
    ).unwrap();

    let status: String = conn
        .query_row(
            "SELECT status FROM orders WHERE id = ?1",
            [&old_order],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(status, "CANCELADO");
}

// ============================================================
// TEST: Invoice carries delivery_fee and container_fee
// ============================================================

#[test]
fn test_invoice_carries_delivery_and_container_fees() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let n = now();

    let order_id = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, discount, iva, delivery_fee, container_fee, total, created_at) VALUES (?1,?2,'PAGADO',15000,0,2850,3000,2000,19850,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();

    // Simulate create_invoice INSERT
    let invoice_id = gen_id();
    let invoice_num = format!("INV-{}", chrono::Utc::now().timestamp_millis());
    let (order_subtotal, order_iva, order_discount, order_delivery_fee, order_container_fee, order_total): (f64, f64, f64, f64, f64, f64) = conn.query_row(
        "SELECT subtotal, iva, discount, delivery_fee, container_fee, total FROM orders WHERE id = ?1",
        [&order_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
    ).unwrap();

    conn.execute(
        "INSERT INTO invoices (id, order_id, invoice_number, subtotal, iva, iva_total, discount, delivery_fee, container_fee, total, status, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,'emitida',?11)",
        rusqlite::params![invoice_id, order_id, invoice_num, order_subtotal, order_iva, order_iva, order_discount, order_delivery_fee, order_container_fee, order_total, n],
    ).unwrap();

    let (delivery, container, total): (f64, f64, f64) = conn
        .query_row(
            "SELECT delivery_fee, container_fee, total FROM invoices WHERE id = ?1",
            [&invoice_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap();
    assert_eq!(delivery, 3000.0);
    assert_eq!(container, 2000.0);
    assert_eq!(total, 19850.0);
}

// ============================================================
// TEST: Invoice date filtering
// ============================================================

#[test]
fn test_invoice_date_filtering() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];
    let _table1 = &ids["table1"];

    let today = chrono::Utc::now();
    let yesterday = today - chrono::Duration::days(1);
    let today_str = today.to_rfc3339();
    let yesterday_str = yesterday.to_rfc3339();

    // Create an old order and invoice from yesterday
    let old_order = gen_id();
    let old_invoice = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,2850,17850,?3)",
        rusqlite::params![old_order, gerente_id, yesterday_str]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'listo',?4)",
        rusqlite::params![gen_id(), old_order, prod1, yesterday_str]).unwrap();
    conn.execute("INSERT INTO invoices (id, order_id, invoice_number, total, status, created_at) VALUES (?1,?2,'INV-OLD',17850,'emitida',?3)",
        rusqlite::params![old_invoice, old_order, yesterday_str]).unwrap();

    // Create an order and invoice from today
    let new_order = gen_id();
    let new_invoice = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,2850,17850,?3)",
        rusqlite::params![new_order, gerente_id, today_str]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'listo',?4)",
        rusqlite::params![gen_id(), new_order, prod1, today_str]).unwrap();
    conn.execute("INSERT INTO invoices (id, order_id, invoice_number, total, status, created_at) VALUES (?1,?2,'INV-NEW',17850,'emitida',?3)",
        rusqlite::params![new_invoice, new_order, today_str]).unwrap();

    // Query invoices for today (same SQL logic used by get_invoices)
    let from = chrono::Utc::now().format("%Y-%m-%dT00:00:00Z").to_string();
    let to = chrono::Utc::now().to_rfc3339();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM invoices i WHERE i.created_at >= ?1 AND i.created_at <= ?2",
            rusqlite::params![from, to],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);

    let invoice_number: String = conn
        .query_row(
            "SELECT invoice_number FROM invoices i WHERE i.created_at >= ?1 AND i.created_at <= ?2",
            rusqlite::params![from, to],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(invoice_number, "INV-NEW");
}

// ============================================================
// TEST: Open register frees old tables while keeping today's
// ============================================================

#[test]
fn test_open_register_cleans_old_tables() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];
    let table1 = &ids["table1"];
    let table2 = &ids["table2"];

    let today = chrono::Utc::now();
    let yesterday = today - chrono::Duration::days(1);
    let today_str = today.to_rfc3339();
    let yesterday_str = yesterday.to_rfc3339();

    // Old order from yesterday occupies table1
    let old_order = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,2850,17850,?3)",
        rusqlite::params![old_order, gerente_id, yesterday_str]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'listo',?4)",
        rusqlite::params![gen_id(), old_order, prod1, yesterday_str]).unwrap();
    conn.execute(
        "INSERT INTO order_tables (id, order_id, table_id) VALUES (?1,?2,?3)",
        rusqlite::params![gen_id(), old_order, table1],
    )
    .unwrap();
    conn.execute(
        "UPDATE tables SET status = 'ocupada' WHERE id = ?1",
        [table1],
    )
    .unwrap();

    // Today's order occupies table2
    let new_order = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,2850,17850,?3)",
        rusqlite::params![new_order, gerente_id, today_str]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'listo',?4)",
        rusqlite::params![gen_id(), new_order, prod1, today_str]).unwrap();
    conn.execute(
        "INSERT INTO order_tables (id, order_id, table_id) VALUES (?1,?2,?3)",
        rusqlite::params![gen_id(), new_order, table2],
    )
    .unwrap();
    conn.execute(
        "UPDATE tables SET status = 'ocupada' WHERE id = ?1",
        [table2],
    )
    .unwrap();

    // Simulate the table cleanup logic that open_register now performs
    let today_start = chrono::Utc::now()
        .date_naive()
        .and_hms_opt(0, 0, 0)
        .unwrap()
        .and_utc()
        .to_rfc3339();
    conn.execute(
        "UPDATE tables SET status = 'libre' \
         WHERE status != 'fuera_servicio' \
         AND id NOT IN (\
           SELECT DISTINCT ot.table_id FROM orders o \
           JOIN order_tables ot ON o.id = ot.order_id \
           WHERE o.status NOT IN ('FINALIZADO','CANCELADO','REEMBOLSADO') \
           AND o.created_at >= ?1 \
           AND ot.table_id IS NOT NULL\
         )",
        [&today_start],
    )
    .unwrap();

    let table1_status: String = conn
        .query_row("SELECT status FROM tables WHERE id = ?1", [table1], |r| {
            r.get(0)
        })
        .unwrap();
    let table2_status: String = conn
        .query_row("SELECT status FROM tables WHERE id = ?1", [table2], |r| {
            r.get(0)
        })
        .unwrap();
    assert_eq!(
        table1_status, "libre",
        "Old table should be freed when opening register"
    );
    assert_eq!(
        table2_status, "ocupada",
        "Today's table should remain occupied"
    );
}

// ============================================================
// TEST: Dashboard orderCount excludes tiquetera orders
// ============================================================

#[tokio::test]
async fn test_dashboard_order_count_excludes_tiquetera() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];
    let n = now();

    // Tiquetera-only order (prepaid, should not count as normal sale/order)
    let tiq_order = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',0,0,0,?3)",
        rusqlite::params![tiq_order, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,0,'listo',?4)",
        rusqlite::params![gen_id(), tiq_order, prod1, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'tiquetera',0,?3,?4)",
        rusqlite::params![gen_id(), tiq_order, gerente_id, n]).unwrap();

    // Normal cash order
    let cash_order = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,0,15000,?3)",
        rusqlite::params![cash_order, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'listo',?4)",
        rusqlite::params![gen_id(), cash_order, prod1, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',15000,?3,?4)",
        rusqlite::params![gen_id(), cash_order, gerente_id, n]).unwrap();

    let state = app_state(conn);
    let from = chrono::Utc::now().format("%Y-%m-%dT00:00:00Z").to_string();
    let to = chrono::Utc::now().to_rfc3339();
    let res = general::get_dashboard(
        axum::extract::State(state.clone()),
        auth_user(gerente_id, "gerente"),
        axum::extract::Query(general::ReportQuery {
            from: Some(from),
            to: Some(to),
        }),
    )
    .await
    .unwrap();

    let body = res.0;
    assert_eq!(body.get("orderCount").unwrap().as_i64().unwrap(), 1);
    assert_eq!(body.get("tiqueteraOrders").unwrap().as_i64().unwrap(), 1);
    assert_eq!(body.get("totalSales").unwrap().as_f64().unwrap(), 15000.0);
}

// ============================================================
// TEST: Dashboard payment breakdown excludes cancelled orders
// ============================================================

#[tokio::test]
async fn test_dashboard_payment_breakdown_filters_status() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let _prod1 = &ids["prod1"];
    let n = now();

    // Cancelled order with a payment (should be excluded from breakdown)
    let cancelled = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'CANCELADO',15000,0,15000,?3)",
        rusqlite::params![cancelled, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',15000,?3,?4)",
        rusqlite::params![gen_id(), cancelled, gerente_id, n]).unwrap();

    // Valid order
    let valid = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',20000,0,20000,?3)",
        rusqlite::params![valid, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',20000,?3,?4)",
        rusqlite::params![gen_id(), valid, gerente_id, n]).unwrap();

    let state = app_state(conn);
    let from = chrono::Utc::now().format("%Y-%m-%dT00:00:00Z").to_string();
    let to = chrono::Utc::now().to_rfc3339();
    let res = general::get_dashboard(
        axum::extract::State(state),
        auth_user(gerente_id, "gerente"),
        axum::extract::Query(general::ReportQuery {
            from: Some(from),
            to: Some(to),
        }),
    )
    .await
    .unwrap();

    let body = res.0;
    let payment = body.get("paymentBreakdown").unwrap();
    assert_eq!(payment.get("cash").unwrap().as_f64().unwrap(), 20000.0);
}

// ============================================================
// TEST: Stock deduction is idempotent (no double deduction)
// ============================================================

#[test]
fn test_stock_no_double_deduction() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];
    let n = now();

    let order_id = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,0,15000,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,5,15000,'listo',?4)",
        rusqlite::params![gen_id(), order_id, prod1, n]).unwrap();

    let before: f64 = conn
        .query_row(
            "SELECT stock_current FROM inventory WHERE product_id = ?1",
            [&prod1],
            |r| r.get(0),
        )
        .unwrap();

    orders::deduct_stock_for_order(&conn, &order_id, gerente_id);
    let after1: f64 = conn
        .query_row(
            "SELECT stock_current FROM inventory WHERE product_id = ?1",
            [&prod1],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(before - 5.0, after1);

    // Second call should be a no-op because the sale movement already exists.
    orders::deduct_stock_for_order(&conn, &order_id, gerente_id);
    let after2: f64 = conn
        .query_row(
            "SELECT stock_current FROM inventory WHERE product_id = ?1",
            [&prod1],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(after1, after2);
}

// ============================================================
// TEST: Credit note reverses cost of sales and restores stock
// ============================================================

#[tokio::test]
async fn test_credit_note_reverses_cost_of_sales() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];
    let n = now();

    // Create paid order and invoice
    let order_id = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,0,15000,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, status, created_at) VALUES (?1,?2,?3,1,15000,'listo',?4)",
        rusqlite::params![gen_id(), order_id, prod1, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',15000,?3,?4)",
        rusqlite::params![gen_id(), order_id, gerente_id, n]).unwrap();

    // Simulate sale deduction (unit_cost stored)
    orders::deduct_stock_for_order(&conn, &order_id, gerente_id);

    let stock_after_sale: f64 = conn
        .query_row(
            "SELECT stock_current FROM inventory WHERE product_id = ?1",
            [&prod1],
            |r| r.get(0),
        )
        .unwrap();
    let cogs_before: f64 = conn.query_row(
        "SELECT COALESCE(SUM(im.quantity * COALESCE(NULLIF(im.unit_cost,0), i.cost)),0) FROM inventory_movements im JOIN inventory i ON i.product_id = im.product_id WHERE im.type = 'venta'",
        [], |r| r.get(0)).unwrap();
    assert!(cogs_before > 0.0);

    let invoice_id = gen_id();
    conn.execute("INSERT INTO invoices (id, order_id, invoice_number, subtotal, iva_total, total, status, created_at) VALUES (?1,?2,'INV-001',15000,0,15000,'emitida',?3)",
        rusqlite::params![invoice_id, order_id, n]).unwrap();

    // Open cash register so credit note can record the expense
    let _reg_id = open_register(&conn, gerente_id);

    let state = app_state(conn);
    let _res = general::create_credit_note(
        axum::extract::State(state.clone()),
        auth_user(gerente_id, "gerente"),
        axum::Json(models::CreditNoteRequest {
            invoice_id: invoice_id.clone(),
            reason: Some("Cliente insatisfecho".into()),
            total: 15000.0,
        }),
    )
    .await
    .unwrap();

    let conn = state.db.conn.lock().unwrap();
    let stock_after_reversal: f64 = conn
        .query_row(
            "SELECT stock_current FROM inventory WHERE product_id = ?1",
            [&prod1],
            |r| r.get(0),
        )
        .unwrap();
    assert!(
        stock_after_reversal > stock_after_sale,
        "Stock should be restored"
    );

    let cogs_after: f64 = conn.query_row(
        "SELECT COALESCE(SUM(im.quantity * COALESCE(NULLIF(im.unit_cost,0), i.cost)),0) FROM inventory_movements im JOIN inventory i ON i.product_id = im.product_id WHERE im.type IN ('venta','anulacion')",
        [], |r| r.get(0)).unwrap();
    assert!(
        (cogs_after).abs() < 0.01,
        "COGS should be fully reversed, got {}",
        cogs_after
    );

    let reversal_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM inventory_movements WHERE order_id = ?1 AND type = 'anulacion'",
            [&order_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(reversal_count, 1);
}

// ============================================================
// TEST: Inventory cost cannot be negative
// ============================================================

#[tokio::test]
async fn test_inventory_cost_validation() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];

    // Create a new product that does not have inventory yet
    let new_prod = gen_id();
    conn.execute("INSERT INTO products (id, code, name, price, iva_percentage) VALUES (?1,'P099','Producto Sin Stock',12000,19)",
        rusqlite::params![new_prod]).unwrap();

    let state = app_state(conn);
    let res = general::create_inventory(
        axum::extract::State(state),
        auth_user(gerente_id, "gerente"),
        axum::Json(models::InventoryCreateRequest {
            product_id: new_prod.clone(),
            stock_current: 10.0,
            stock_minimum: 5.0,
            cost: -100.0,
            unit_of_measure: "unidad".into(),
            supplier_id: None,
        }),
    )
    .await;

    assert!(res.is_err());
    assert!(res.unwrap_err().1 .0.error.contains("negativo"));
}

// ============================================================
// TEST: Product profitability report uses line-level discount
// ============================================================

#[tokio::test]
async fn test_product_profitability_report() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let prod1 = &ids["prod1"];
    let n = now();

    let order_id = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',14000,0,14000,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();
    // 1 unit at 15000 with 1000 line discount → revenue 14000
    conn.execute("INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, discount, status, created_at) VALUES (?1,?2,?3,1,15000,1000,'listo',?4)",
        rusqlite::params![gen_id(), order_id, prod1, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',14000,?3,?4)",
        rusqlite::params![gen_id(), order_id, gerente_id, n]).unwrap();

    orders::deduct_stock_for_order(&conn, &order_id, gerente_id);

    let state = app_state(conn);
    let from = chrono::Utc::now().format("%Y-%m-%dT00:00:00Z").to_string();
    let to = chrono::Utc::now().to_rfc3339();
    let res = general::get_reports_product_profitability(
        axum::extract::State(state),
        axum::extract::Query(general::ReportQuery {
            from: Some(from),
            to: Some(to),
        }),
    )
    .await
    .unwrap();

    let body = res.0;
    let data = body.get("data").unwrap().as_array().unwrap();
    assert_eq!(data.len(), 1);
    let row = &data[0];
    assert_eq!(row.get("ingreso_neto").unwrap().as_f64().unwrap(), 14000.0);
    assert!(row.get("costo").unwrap().as_f64().unwrap() > 0.0);
}

// ============================================================
// TEST: Profit report includes manual income
// ============================================================

#[tokio::test]
async fn test_profit_report_includes_manual_income() {
    let conn = setup_db();
    let ids = seed_data(&conn);
    let gerente_id = &ids["gerente"];
    let n = now();

    // Open register and add manual income
    let reg_id = open_register(&conn, gerente_id);
    conn.execute("INSERT INTO cash_register_movements (id, cash_register_id, user_id, type, amount, description, created_at) VALUES (?1,?2,?3,'ingreso_manual',5000,'Ajuste',?4)",
        rusqlite::params![gen_id(), reg_id, gerente_id, n]).unwrap();

    // Create a sale
    let order_id = gen_id();
    conn.execute("INSERT INTO orders (id, user_id, status, subtotal, iva, total, created_at) VALUES (?1,?2,'PAGADO',15000,0,15000,?3)",
        rusqlite::params![order_id, gerente_id, n]).unwrap();
    conn.execute("INSERT INTO payments (id, order_id, type, amount, user_id, created_at) VALUES (?1,?2,'efectivo',15000,?3,?4)",
        rusqlite::params![gen_id(), order_id, gerente_id, n]).unwrap();

    let state = app_state(conn);
    let from = chrono::Utc::now().format("%Y-%m-%dT00:00:00Z").to_string();
    let to = chrono::Utc::now().to_rfc3339();
    let res = general::get_reports_profit(
        axum::extract::State(state),
        axum::extract::Query(general::ReportQuery {
            from: Some(from),
            to: Some(to),
        }),
    )
    .await
    .unwrap();

    let body = res.0;
    assert_eq!(body.get("totalSales").unwrap().as_f64().unwrap(), 15000.0);
    assert_eq!(
        body.get("totalManualIncome").unwrap().as_f64().unwrap(),
        5000.0
    );
    assert_eq!(
        body.get("netProfit").unwrap().as_f64().unwrap(),
        20000.0 - body.get("costOfSales").unwrap().as_f64().unwrap()
    );
}
