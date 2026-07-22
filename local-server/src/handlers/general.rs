use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::Deserialize;
use serde_json::json;
use std::sync::OnceLock;
use std::time::Instant;

use crate::auth::{require_role, AuthUser};

use crate::db::Database;
use crate::handlers::audit::log_audit;
use crate::handlers::cash_register::recalc_single;
use crate::models::*;
use crate::ws::{broadcast_event, broadcast_register};
use crate::AppState;

/// Returns the `opened_at` of the current open cash register (session start).
/// Falls back to today midnight if no register is open.
fn get_current_session_start(db: &rusqlite::Connection) -> String {
    let opened: Option<String> = db
        .query_row(
            "SELECT opened_at FROM cash_registers WHERE status = 'abierta' ORDER BY opened_at DESC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .ok();
    opened.unwrap_or_else(|| chrono::Utc::now().format("%Y-%m-%dT00:00:00Z").to_string())
}

static START_TIME: OnceLock<Instant> = OnceLock::new();

pub async fn health_check() -> Json<serde_json::Value> {
    let started = START_TIME.get_or_init(Instant::now);
    Json(json!({
        "status": "ok",
        "uptime_secs": started.elapsed().as_secs(),
        "version": env!("CARGO_PKG_VERSION"),
        "timestamp": chrono::Utc::now().to_rfc3339()
    }))
}

// ── Config ────────────────────────────────────────────

pub async fn get_config(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let config = db.query_row(
        "SELECT id, business_name, nit, address, phone, iva_percentage, include_iva, suggested_tip, invoice_prefix, logo_path, kitchen_printer_ip, kitchen_printer_port, principio_options, sopa_options FROM config LIMIT 1",
        [], |row| Ok(RestaurantConfig {
            id: row.get(0)?, business_name: row.get(1)?, nit: row.get(2)?, address: row.get(3)?,
            phone: row.get(4)?, iva_percentage: row.get(5)?, include_iva: row.get::<_, i32>(6)? != 0, suggested_tip: row.get(7)?, invoice_prefix: row.get(8)?, logo_path: row.get(9)?,
            kitchen_printer_ip: row.get(10)?, kitchen_printer_port: row.get(11)?,
            principio_options: row.get(12)?, sopa_options: row.get(13)?,
        }),
    ).unwrap_or(RestaurantConfig {
        id: "default".into(), business_name: "Restaurante".into(), nit: "".into(),
        address: "".into(), phone: "".into(), iva_percentage: 19.0, include_iva: true, suggested_tip: 10.0, invoice_prefix: "FAC".into(),
        logo_path: None, kitchen_printer_ip: None, kitchen_printer_port: Some(9100),
        principio_options: Some("Carne,Pollo,Pescado,Cerdo".into()), sopa_options: Some("Verduras,Sancocho,Lentejas,Sopa de pollo".into()),
    });
    Ok(Json(json!(config)))
}

pub async fn update_config(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<ConfigUpdateRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    if let Some(ref v) = req.business_name {
        db.execute("UPDATE config SET business_name = ?1", [v.as_str()])
            .ok();
    }
    if let Some(ref v) = req.nit {
        db.execute("UPDATE config SET nit = ?1", [v.as_str()]).ok();
    }
    if let Some(ref v) = req.address {
        db.execute("UPDATE config SET address = ?1", [v.as_str()])
            .ok();
    }
    if let Some(ref v) = req.phone {
        db.execute("UPDATE config SET phone = ?1", [v.as_str()])
            .ok();
    }
    if let Some(v) = req.iva_percentage {
        db.execute("UPDATE config SET iva_percentage = ?1", [v])
            .ok();
    }
    if let Some(v) = req.include_iva {
        db.execute(
            "UPDATE config SET include_iva = ?1",
            [if v { 1 } else { 0 }],
        )
        .ok();
    }
    if let Some(v) = req.suggested_tip {
        db.execute("UPDATE config SET suggested_tip = ?1", [v]).ok();
    }
    if let Some(ref v) = req.invoice_prefix {
        db.execute("UPDATE config SET invoice_prefix = ?1", [v.as_str()])
            .ok();
    }
    if let Some(ref v) = req.logo_path {
        db.execute("UPDATE config SET logo_path = ?1", [v.as_str()])
            .ok();
    }
    if let Some(ref v) = req.kitchen_printer_ip {
        db.execute("UPDATE config SET kitchen_printer_ip = ?1", [v.as_str()])
            .ok();
    }
    if let Some(v) = req.kitchen_printer_port {
        db.execute("UPDATE config SET kitchen_printer_port = ?1", [v])
            .ok();
    }
    if let Some(ref v) = req.principio_options {
        db.execute("UPDATE config SET principio_options = ?1", [v.as_str()])
            .ok();
    }
    if let Some(ref v) = req.sopa_options {
        db.execute("UPDATE config SET sopa_options = ?1", [v.as_str()])
            .ok();
    }

    let config = db.query_row("SELECT id, business_name, nit, address, phone, iva_percentage, include_iva, suggested_tip, invoice_prefix, logo_path, kitchen_printer_ip, kitchen_printer_port, principio_options, sopa_options FROM config LIMIT 1",
        [], |row| Ok(RestaurantConfig { id: row.get(0)?, business_name: row.get(1)?, nit: row.get(2)?, address: row.get(3)?,
            phone: row.get(4)?, iva_percentage: row.get(5)?, include_iva: row.get::<_, i32>(6)? != 0, suggested_tip: row.get(7)?, invoice_prefix: row.get(8)?, logo_path: row.get(9)?,
            kitchen_printer_ip: row.get(10)?, kitchen_printer_port: row.get(11)?,
            principio_options: row.get(12)?, sopa_options: row.get(13)? }),
    ).unwrap_or(RestaurantConfig { id: "default".into(), business_name: "Restaurante".into(), nit: "".into(),
        address: "".into(), phone: "".into(), iva_percentage: 19.0, include_iva: false, suggested_tip: 10.0, invoice_prefix: "FAC".into(),
        logo_path: None, kitchen_printer_ip: None, kitchen_printer_port: Some(9100),
        principio_options: Some("Carne,Pollo,Pescado,Cerdo".into()), sopa_options: Some("Verduras,Sancocho,Lentejas,Sopa de pollo".into()) });
    let new_values = json!({
        "business_name": req.business_name,
        "nit": req.nit,
        "address": req.address,
        "phone": req.phone,
        "iva_percentage": req.iva_percentage,
        "include_iva": req.include_iva,
        "suggested_tip": req.suggested_tip,
        "invoice_prefix": req.invoice_prefix,
        "logo_path": req.logo_path,
        "kitchen_printer_ip": req.kitchen_printer_ip,
        "kitchen_printer_port": req.kitchen_printer_port,
        "principio_options": req.principio_options,
        "sopa_options": req.sopa_options,
    });
    log_audit(
        &db,
        Some(&user.user_id),
        "editar",
        "configuracion",
        Some("default"),
        None,
        Some(&new_values.to_string()),
    );
    broadcast_event(&state, "data_changed", "");
    Ok(Json(json!(config)))
}

// ── Dashboard ─────────────────────────────────────────

pub async fn get_dashboard(
    State(state): State<AppState>,
    _user: AuthUser,
    Query(q): Query<ReportQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let from = q.from.filter(|s| !s.is_empty()).unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());
    let has_range = !from.is_empty() && !to.is_empty();
    const STATUS_FILTER: &str =
        "status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')";

    // Tiquetera orders are prepaid monthly subscriptions; exclude them from normal sales totals.
    const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";
    let (total_sales, order_count, tiquetera_count, tiquetera_total): (f64, i64, i64, f64) =
        if has_range {
            db.query_row(
            &format!("SELECT COALESCE(SUM(CASE WHEN NOT ({TIQ_ONLY}) THEN o.total ELSE 0 END), 0), COUNT(CASE WHEN NOT ({TIQ_ONLY}) THEN 1 ELSE NULL END), COUNT(CASE WHEN {TIQ_ONLY} THEN 1 ELSE NULL END), COALESCE(SUM(CASE WHEN {TIQ_ONLY} THEN o.total ELSE 0 END), 0) FROM orders o WHERE o.{} AND o.created_at >= ?1 AND o.created_at <= ?2", STATUS_FILTER),
            [&from, &to],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        ).unwrap_or((0.0, 0, 0, 0.0))
        } else {
            db.query_row(
            &format!("SELECT COALESCE(SUM(CASE WHEN NOT ({TIQ_ONLY}) THEN o.total ELSE 0 END), 0), COUNT(CASE WHEN NOT ({TIQ_ONLY}) THEN 1 ELSE NULL END), COUNT(CASE WHEN {TIQ_ONLY} THEN 1 ELSE NULL END), COALESCE(SUM(CASE WHEN {TIQ_ONLY} THEN o.total ELSE 0 END), 0) FROM orders o WHERE o.{}", STATUS_FILTER),
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        ).unwrap_or((0.0, 0, 0, 0.0))
        };

    let (total_expenses, total_income): (f64, f64) = if has_range {
        db.query_row(
            "SELECT COALESCE(SUM(CASE WHEN type = 'egreso_manual' THEN amount ELSE 0 END),0), COALESCE(SUM(CASE WHEN type = 'ingreso_manual' THEN amount ELSE 0 END),0) FROM cash_register_movements WHERE created_at >= ?1 AND created_at <= ?2",
            [&from, &to],
            |r| Ok((r.get(0)?, r.get(1)?)),
        ).unwrap_or((0.0, 0.0))
    } else {
        db.query_row(
            "SELECT COALESCE(SUM(CASE WHEN type = 'egreso_manual' THEN amount ELSE 0 END),0), COALESCE(SUM(CASE WHEN type = 'ingreso_manual' THEN amount ELSE 0 END),0) FROM cash_register_movements",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        ).unwrap_or((0.0, 0.0))
    };

    // Cost of sales: inventory consumed by sales. Use the same date/status/tiquetera filters as totalSales.
    let cost_of_sales: f64 = if has_range {
        db.query_row(
            &format!("SELECT COALESCE(SUM(im.quantity * COALESCE(NULLIF(im.unit_cost,0), i.cost)),0) FROM inventory_movements im JOIN inventory i ON im.product_id = i.product_id JOIN orders o ON o.id = im.order_id WHERE im.type = 'venta' AND o.{} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2", STATUS_FILTER, TIQ_ONLY),
            [&from, &to],
            |r| r.get(0),
        ).unwrap_or(0.0)
    } else {
        db.query_row(
            &format!("SELECT COALESCE(SUM(im.quantity * COALESCE(NULLIF(im.unit_cost,0), i.cost)),0) FROM inventory_movements im JOIN inventory i ON im.product_id = i.product_id JOIN orders o ON o.id = im.order_id WHERE im.type = 'venta' AND o.{} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2", STATUS_FILTER, TIQ_ONLY),
            [&from, &to],
            |r| r.get(0),
        ).unwrap_or(0.0)
    };

    let free: i64 = db
        .query_row(
            "SELECT COUNT(*) FROM tables WHERE status = 'libre'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let occupied: i64 = db
        .query_row(
            "SELECT COUNT(*) FROM tables WHERE status IN ('ocupada','pendiente_pago')",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let total_t: i64 = db
        .query_row("SELECT COUNT(*) FROM tables", [], |r| r.get(0))
        .unwrap_or(0);

    let mut ls = db.prepare("SELECT i.id, i.product_id, i.stock_current, i.stock_minimum, i.cost, i.unit_of_measure, i.supplier_id, p.name, p.code, s.name FROM inventory i LEFT JOIN products p ON i.product_id = p.id LEFT JOIN suppliers s ON i.supplier_id = s.id WHERE i.stock_current <= i.stock_minimum LIMIT 10").map_err(|e| err(&e))?;
    let low_stock: Vec<serde_json::Value> = ls.query_map([], |row| {
        let product_name: Option<String> = row.get(7)?;
        let product_code: Option<String> = row.get(8)?;
        let supplier_name: Option<String> = row.get(9)?;
        Ok(json!({
            "id": row.get::<_, String>(0)?,
            "product_id": row.get::<_, String>(1)?,
            "stock_current": row.get::<_, f64>(2)?,
            "stock_minimum": row.get::<_, f64>(3)?,
            "cost": row.get::<_, f64>(4)?,
            "unit_of_measure": row.get::<_, String>(5)?,
            "supplier_id": row.get::<_, Option<String>>(6)?,
            "products": product_name.map(|name| json!({ "name": name, "code": product_code.clone().unwrap_or_default() })),
            "suppliers": supplier_name.map(|name| json!({ "name": name })),
        }))
    }).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();

    let open_regs: i64 = db
        .query_row(
            "SELECT COUNT(*) FROM cash_registers WHERE status = 'abierta'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let day_ago = (chrono::Utc::now() - chrono::Duration::hours(24)).to_rfc3339();
    let stale_regs: i64 = db
        .query_row(
            "SELECT COUNT(*) FROM cash_registers WHERE status = 'abierta' AND opened_at < ?1",
            [&day_ago],
            |r| r.get(0),
        )
        .unwrap_or(0);

    // Payment breakdown: allocate the actual sale amount (order total) to each payment
    // method proportionally. When a customer overpays, the change is distributed across
    // methods so Efectivo/Tarjeta/Transferencia do not exceed the real sale total.
    let payment_breakdown_sql = |range: bool| {
        let order_filter = if range {
            "o.created_at >= ?1 AND o.created_at <= ?2"
        } else {
            "1=1"
        };
        format!(
            "WITH order_payment_totals AS ( \
             SELECT o.id AS order_id, o.total AS order_total, SUM(p.amount) AS paid_total \
             FROM orders o JOIN payments p ON p.order_id = o.id \
             WHERE o.{STATUS_FILTER} AND {order_filter} \
             GROUP BY o.id), \
             effective_payments AS ( \
             SELECT p.type, \
             CASE WHEN opt.paid_total > opt.order_total THEN p.amount * opt.order_total / opt.paid_total ELSE p.amount END AS effective_amount \
             FROM payments p JOIN order_payment_totals opt ON opt.order_id = p.order_id \
             WHERE p.type NOT IN ('tiquetera')) \
             SELECT COALESCE(SUM(CASE WHEN type = 'efectivo' THEN effective_amount ELSE 0 END),0), \
             COALESCE(SUM(CASE WHEN type IN ('tarjeta_debito','tarjeta_credito') THEN effective_amount ELSE 0 END),0), \
             COALESCE(SUM(CASE WHEN type = 'transferencia' THEN effective_amount ELSE 0 END),0), \
             COALESCE(SUM(CASE WHEN type NOT IN ('efectivo','tarjeta_debito','tarjeta_credito','transferencia','tiquetera') THEN effective_amount ELSE 0 END),0) \
             FROM effective_payments"
        )
    };
    let (cash, card, transfer, other): (f64, f64, f64, f64) = if has_range {
        db.query_row(
            &payment_breakdown_sql(true),
            [&from, &to],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        ).unwrap_or((0.0, 0.0, 0.0, 0.0))
    } else {
        db.query_row(
            &payment_breakdown_sql(false),
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        ).unwrap_or((0.0, 0.0, 0.0, 0.0))
    };
    let total_payments = cash + card + transfer + other;

    // Pending invoices: invoices not yet marked as sent and not cancelled.
    // Filter by the same date range so old invoices don't leak into new sessions.
    let mut pending_stmt = db.prepare(
        "SELECT id, invoice_number, customer_name, total, status, created_at FROM invoices WHERE status = 'emitida' AND (email_sent IS NULL OR email_sent = 0) AND created_at >= ?1 AND created_at <= ?2 ORDER BY created_at DESC LIMIT 20"
    ).map_err(|e| err(&e))?;
    let pending_invoices: Vec<serde_json::Value> = pending_stmt
        .query_map(rusqlite::params![&from, &to], |row| {
            Ok(json!({
                "id": row.get::<_, String>(0)?,
                "invoice_number": row.get::<_, String>(1)?,
                "customer_name": row.get::<_, Option<String>>(2)?,
                "total": row.get::<_, f64>(3)?,
                "status": row.get::<_, String>(4)?,
                "created_at": row.get::<_, String>(5)?,
            }))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    // Trends: compare selected range with the previous period of the same length.
    let trends = build_trends(&db, &from, &to, has_range, &STATUS_FILTER, &TIQ_ONLY);

    let now = chrono::Utc::now().to_rfc3339();
    Ok(Json(json!({
        "totalSales": total_sales, "orderCount": order_count, "tiqueteraOrders": tiquetera_count, "tiqueteraTotal": tiquetera_total,
        "costOfSales": cost_of_sales, "totalExpenses": total_expenses, "totalManualIncome": total_income,
        "freeTables": free, "occupiedTables": occupied, "totalTables": total_t, "lowStock": low_stock, "pendingInvoices": pending_invoices,
        "from": if has_range { &from } else { &now }, "to": if has_range { &to } else { &now },
        "paymentBreakdown": { "cash": cash, "card": card, "transfer": transfer, "other": other, "tiquetera": tiquetera_total, "total": total_payments },
        "openRegisters": open_regs, "openRegistersStale": stale_regs,
        "trends": trends
    })))
}

// ── Inventory ─────────────────────────────────────────

pub async fn get_inventory(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare(
        "SELECT i.id, i.product_id, i.stock_current, i.stock_minimum, i.cost, i.unit_of_measure, i.supplier_id, p.name, p.code, s.name, COALESCE(sold.qty,0) \
         FROM inventory i \
         LEFT JOIN products p ON i.product_id = p.id \
         LEFT JOIN suppliers s ON i.supplier_id = s.id \
         LEFT JOIN (SELECT product_id, SUM(quantity) as qty FROM inventory_movements WHERE type='venta' GROUP BY product_id) sold ON sold.product_id = i.product_id \
         ORDER BY p.name"
    ).map_err(|e| err(&e))?;
    let items: Vec<serde_json::Value> = stmt.query_map([], |row| {
        let product_name: Option<String> = row.get(7)?;
        let product_code: Option<String> = row.get(8)?;
        let supplier_name: Option<String> = row.get(9)?;
        Ok(json!({
            "id": row.get::<_, String>(0)?,
            "product_id": row.get::<_, String>(1)?,
            "stock_current": row.get::<_, f64>(2)?,
            "stock_minimum": row.get::<_, f64>(3)?,
            "cost": row.get::<_, f64>(4)?,
            "unit_of_measure": row.get::<_, String>(5)?,
            "supplier_id": row.get::<_, Option<String>>(6)?,
            "consumed": row.get::<_, f64>(10)?,
            "products": product_name.map(|name| json!({ "name": name, "code": product_code.clone().unwrap_or_default() })),
            "suppliers": supplier_name.map(|name| json!({ "name": name })),
        }))
    }).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();
    Ok(Json(json!(items)))
}

pub async fn get_low_stock(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare(
        "SELECT i.id, i.product_id, i.stock_current, i.stock_minimum, i.cost, i.unit_of_measure, i.supplier_id, p.name, p.code, s.name \
         FROM inventory i LEFT JOIN products p ON i.product_id = p.id LEFT JOIN suppliers s ON i.supplier_id = s.id WHERE i.stock_current <= i.stock_minimum"
    ).map_err(|e| err(&e))?;
    let items: Vec<serde_json::Value> = stmt.query_map([], |row| {
        let product_name: Option<String> = row.get(7)?;
        let product_code: Option<String> = row.get(8)?;
        let supplier_name: Option<String> = row.get(9)?;
        Ok(json!({
            "id": row.get::<_, String>(0)?,
            "product_id": row.get::<_, String>(1)?,
            "stock_current": row.get::<_, f64>(2)?,
            "stock_minimum": row.get::<_, f64>(3)?,
            "cost": row.get::<_, f64>(4)?,
            "unit_of_measure": row.get::<_, String>(5)?,
            "supplier_id": row.get::<_, Option<String>>(6)?,
            "products": product_name.map(|name| json!({ "name": name, "code": product_code.clone().unwrap_or_default() })),
            "suppliers": supplier_name.map(|name| json!({ "name": name })),
        }))
    }).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();
    Ok(Json(json!(items)))
}

pub async fn create_inventory(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<InventoryCreateRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();

    let product_exists: bool = db
        .query_row(
            "SELECT 1 FROM products WHERE id = ?1",
            [&req.product_id],
            |_| Ok(true),
        )
        .unwrap_or(false);
    if !product_exists {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Producto no encontrado".into(),
            }),
        ));
    }

    let already_exists: bool = db
        .query_row(
            "SELECT 1 FROM inventory WHERE product_id = ?1",
            [&req.product_id],
            |_| Ok(true),
        )
        .unwrap_or(false);
    if already_exists {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "El producto ya tiene inventario registrado".into(),
            }),
        ));
    }

    if req.cost < 0.0 {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "El costo no puede ser negativo".into(),
            }),
        ));
    }

    let id = Database::generate_id();
    db.execute(
        "INSERT INTO inventory (id, product_id, stock_current, stock_minimum, cost, unit_of_measure, supplier_id) VALUES (?1,?2,?3,?4,?5,?6,?7)",
        rusqlite::params![id, req.product_id, req.stock_current, req.stock_minimum, req.cost, req.unit_of_measure, req.supplier_id],
    ).map_err(|e| err(&e))?;

    log_audit(
        &db,
        Some(&user.user_id),
        "crear",
        "inventario",
        Some(&id),
        None,
        Some(&serde_json::to_string(&req).unwrap_or_default()),
    );

    let item = db.query_row(
        "SELECT i.id, i.product_id, i.stock_current, i.stock_minimum, i.cost, i.unit_of_measure, i.supplier_id, p.name, p.code, s.name FROM inventory i LEFT JOIN products p ON i.product_id = p.id LEFT JOIN suppliers s ON i.supplier_id = s.id WHERE i.id = ?1",
        [&id], |row| {
            let product_name: Option<String> = row.get(7)?;
            let product_code: Option<String> = row.get(8)?;
            let supplier_name: Option<String> = row.get(9)?;
            Ok(json!({
                "id": row.get::<_, String>(0)?,
                "product_id": row.get::<_, String>(1)?,
                "stock_current": row.get::<_, f64>(2)?,
                "stock_minimum": row.get::<_, f64>(3)?,
                "cost": row.get::<_, f64>(4)?,
                "unit_of_measure": row.get::<_, String>(5)?,
                "supplier_id": row.get::<_, Option<String>>(6)?,
                "products": product_name.map(|name| json!({ "name": name, "code": product_code.clone().unwrap_or_default() })),
                "suppliers": supplier_name.map(|name| json!({ "name": name })),
            }))
        },
    ).map_err(|e| err(&e))?;

    Ok(Json(item))
}

pub async fn update_inventory(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<InventoryUpdateRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    if let Some(v) = req.cost {
        if v < 0.0 {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "El costo no puede ser negativo".into(),
                }),
            ));
        }
    }
    if let Some(v) = req.stock_current {
        db.execute(
            "UPDATE inventory SET stock_current = ?1 WHERE id = ?2",
            rusqlite::params![v, id.as_str()],
        )
        .ok();
    }
    if let Some(v) = req.stock_minimum {
        db.execute(
            "UPDATE inventory SET stock_minimum = ?1 WHERE id = ?2",
            rusqlite::params![v, id.as_str()],
        )
        .ok();
    }
    if let Some(v) = req.cost {
        db.execute(
            "UPDATE inventory SET cost = ?1 WHERE id = ?2",
            rusqlite::params![v, id.as_str()],
        )
        .ok();
    }
    if let Some(ref v) = req.unit_of_measure {
        db.execute(
            "UPDATE inventory SET unit_of_measure = ?1 WHERE id = ?2",
            [v.as_str(), &id],
        )
        .ok();
    }
    if let Some(ref v) = req.supplier_id {
        db.execute(
            "UPDATE inventory SET supplier_id = ?1 WHERE id = ?2",
            [v.as_str(), &id],
        )
        .ok();
    }

    let item = db.query_row("SELECT i.id, i.product_id, i.stock_current, i.stock_minimum, i.cost, i.unit_of_measure, i.supplier_id, p.name, p.code, s.name FROM inventory i LEFT JOIN products p ON i.product_id = p.id LEFT JOIN suppliers s ON i.supplier_id = s.id WHERE i.id = ?1",
        [&id], |row| {
            let product_name: Option<String> = row.get(7)?;
            let product_code: Option<String> = row.get(8)?;
            let supplier_name: Option<String> = row.get(9)?;
            Ok(json!({
                "id": row.get::<_, String>(0)?,
                "product_id": row.get::<_, String>(1)?,
                "stock_current": row.get::<_, f64>(2)?,
                "stock_minimum": row.get::<_, f64>(3)?,
                "cost": row.get::<_, f64>(4)?,
                "unit_of_measure": row.get::<_, String>(5)?,
                "supplier_id": row.get::<_, Option<String>>(6)?,
                "products": product_name.map(|name| json!({ "name": name, "code": product_code.clone().unwrap_or_default() })),
                "suppliers": supplier_name.map(|name| json!({ "name": name })),
            }))
        },
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Inventario no encontrado".into() })))?;

    let new_values = json!({
        "stock_current": req.stock_current,
        "stock_minimum": req.stock_minimum,
        "cost": req.cost,
        "unit_of_measure": req.unit_of_measure,
        "supplier_id": req.supplier_id,
    });
    log_audit(
        &db,
        Some(&user.user_id),
        "editar",
        "inventario",
        Some(&id),
        None,
        Some(&new_values.to_string()),
    );

    Ok(Json(json!(item)))
}

pub async fn get_inventory_movements(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare(
        "SELECT im.id, im.inventory_id, im.product_id, im.type, im.quantity, im.stock_before, im.stock_after, im.user_id, im.observation, im.created_at, p.name \
         FROM inventory_movements im LEFT JOIN products p ON im.product_id = p.id ORDER BY im.created_at DESC LIMIT 100"
    ).map_err(|e| err(&e))?;
    let movements: Vec<InventoryMovement> = stmt
        .query_map([], |row| {
            Ok(InventoryMovement {
                id: row.get(0)?,
                inventory_id: row.get(1)?,
                product_id: row.get(2)?,
                movement_type: row.get(3)?,
                quantity: row.get(4)?,
                stock_before: row.get(5)?,
                stock_after: row.get(6)?,
                user_id: row.get(7)?,
                observation: row.get(8)?,
                created_at: row.get(9)?,
                product_name: row.get(10)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let count = movements.len();
    Ok(Json(
        json!({ "data": movements, "count": count, "page": 1, "pageSize": count }),
    ))
}

pub async fn create_inventory_movement(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<InventoryMovementRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let now = Database::now();

    let inv = db
        .query_row(
            "SELECT id, stock_current FROM inventory WHERE product_id = ?1",
            [&req.product_id],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, f64>(1)?)),
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Producto sin inventario registrado".into(),
                }),
            )
        })?;

    let (inv_id, before) = inv;
    let after = if req.movement_type == "compra" || req.movement_type == "ajuste" {
        before + req.quantity
    } else {
        (before - req.quantity).max(0.0)
    };

    db.execute(
        "UPDATE inventory SET stock_current = ?1 WHERE id = ?2",
        rusqlite::params![after, inv_id.as_str()],
    )
    .map_err(|e| err(&e))?;
    db.execute(
        "INSERT INTO inventory_movements (id, inventory_id, product_id, type, quantity, stock_before, stock_after, user_id, observation, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
        rusqlite::params![id, inv_id, req.product_id, req.movement_type, req.quantity, before, after, user.user_id, req.observation, now],
    ).map_err(|e| err(&e))?;

    let new_values = json!({ "product_id": req.product_id, "type": req.movement_type, "quantity": req.quantity, "stock_before": before, "stock_after": after, "observation": req.observation });
    log_audit(
        &db,
        Some(&user.user_id),
        "movimiento",
        "inventario",
        Some(&inv_id),
        None,
        Some(&new_values.to_string()),
    );

    Ok(Json(
        json!({ "id": id, "product_id": req.product_id, "type": req.movement_type, "quantity": req.quantity }),
    ))
}

// ── Suppliers ─────────────────────────────────────────

pub async fn get_suppliers(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db
        .prepare("SELECT id, name, contact_name, phone, email, active FROM suppliers ORDER BY name")
        .map_err(|e| err(&e))?;
    let suppliers: Vec<Supplier> = stmt
        .query_map([], |row| {
            Ok(Supplier {
                id: row.get(0)?,
                name: row.get(1)?,
                contact_name: row.get(2)?,
                phone: row.get(3)?,
                email: row.get(4)?,
                active: row.get(5)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    Ok(Json(json!(suppliers)))
}

pub async fn get_supplier(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let supplier = db
        .query_row(
            "SELECT id, name, contact_name, phone, email, active FROM suppliers WHERE id = ?1",
            [&id],
            |row| {
                Ok(Supplier {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    contact_name: row.get(2)?,
                    phone: row.get(3)?,
                    email: row.get(4)?,
                    active: row.get(5)?,
                })
            },
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Proveedor no encontrado".into(),
                }),
            )
        })?;
    Ok(Json(json!(supplier)))
}

pub async fn create_supplier(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let name = body["name"].as_str().ok_or((
        axum::http::StatusCode::BAD_REQUEST,
        Json(ErrorResponse {
            error: "El nombre del proveedor es requerido".into(),
        }),
    ))?;
    let contact = body["contact_name"].as_str();
    let phone = body["phone"].as_str();
    let email = body["email"].as_str();

    db.execute(
        "INSERT INTO suppliers (id, name, contact_name, phone, email) VALUES (?1,?2,?3,?4,?5)",
        rusqlite::params![id, name, contact, phone, email],
    )
    .map_err(|e| err(&e))?;
    let supplier = db
        .query_row(
            "SELECT id, name, contact_name, phone, email, active FROM suppliers WHERE id = ?1",
            [&id],
            |row| {
                Ok(Supplier {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    contact_name: row.get(2)?,
                    phone: row.get(3)?,
                    email: row.get(4)?,
                    active: row.get(5)?,
                })
            },
        )
        .map_err(|e| err(&e))?;
    Ok(Json(json!(supplier)))
}

pub async fn update_supplier(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    if let Some(v) = body.get("name").and_then(|s| s.as_str()) {
        db.execute("UPDATE suppliers SET name = ?1 WHERE id = ?2", [v, &id])
            .ok();
    }
    if let Some(v) = body.get("contact_name").and_then(|s| s.as_str()) {
        db.execute(
            "UPDATE suppliers SET contact_name = ?1 WHERE id = ?2",
            [v, &id],
        )
        .ok();
    }
    if let Some(v) = body.get("phone").and_then(|s| s.as_str()) {
        db.execute("UPDATE suppliers SET phone = ?1 WHERE id = ?2", [v, &id])
            .ok();
    }
    if let Some(v) = body.get("email").and_then(|s| s.as_str()) {
        db.execute("UPDATE suppliers SET email = ?1 WHERE id = ?2", [v, &id])
            .ok();
    }

    let supplier = db
        .query_row(
            "SELECT id, name, contact_name, phone, email, active FROM suppliers WHERE id = ?1",
            [&id],
            |row| {
                Ok(Supplier {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    contact_name: row.get(2)?,
                    phone: row.get(3)?,
                    email: row.get(4)?,
                    active: row.get(5)?,
                })
            },
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Proveedor no encontrado".into(),
                }),
            )
        })?;
    Ok(Json(json!(supplier)))
}

pub async fn delete_supplier(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    db.execute("UPDATE suppliers SET active = 0 WHERE id = ?1", [&id])
        .map_err(|e| err(&e))?;
    Ok(Json(json!({ "success": true })))
}

// ── Recipes ───────────────────────────────────────────

pub async fn get_recipes(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare("SELECT id, product_id, inventory_id, quantity, unit_of_measure FROM recipe_ingredients").map_err(|e| err(&e))?;
    let recipes: Vec<RecipeIngredient> = stmt
        .query_map([], |row| {
            Ok(RecipeIngredient {
                id: row.get(0)?,
                product_id: row.get(1)?,
                inventory_id: row.get(2)?,
                quantity: row.get(3)?,
                unit_of_measure: row.get(4)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    Ok(Json(json!(recipes)))
}

pub async fn get_recipes_by_product(
    State(state): State<AppState>,
    Path(product_id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare("SELECT id, product_id, inventory_id, quantity, unit_of_measure FROM recipe_ingredients WHERE product_id = ?1").map_err(|e| err(&e))?;
    let recipes: Vec<RecipeIngredient> = stmt
        .query_map([&product_id], |row| {
            Ok(RecipeIngredient {
                id: row.get(0)?,
                product_id: row.get(1)?,
                inventory_id: row.get(2)?,
                quantity: row.get(3)?,
                unit_of_measure: row.get(4)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    Ok(Json(json!(recipes)))
}

pub async fn create_recipe(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let now = Database::now();
    let product_id = body["product_id"].as_str().unwrap_or("");
    let inventory_id = body["inventory_id"].as_str().unwrap_or("");
    let quantity = body["quantity"].as_f64().unwrap_or(1.0);
    let uom = body["unit_of_measure"].as_str().unwrap_or("unidad");

    db.execute("INSERT INTO recipe_ingredients (id, product_id, inventory_id, quantity, unit_of_measure, created_at) VALUES (?1,?2,?3,?4,?5,?6)",
        rusqlite::params![id, product_id, inventory_id, quantity, uom, now]).map_err(|e| err(&e))?;

    let recipe = db.query_row("SELECT id, product_id, inventory_id, quantity, unit_of_measure FROM recipe_ingredients WHERE id = ?1", [&id], |row| Ok(RecipeIngredient {
        id: row.get(0)?, product_id: row.get(1)?, inventory_id: row.get(2)?, quantity: row.get(3)?, unit_of_measure: row.get(4)?,
    })).map_err(|e| err(&e))?;
    Ok(Json(json!(recipe)))
}

pub async fn update_recipe(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    if let Some(v) = body.get("quantity").and_then(|s| s.as_f64()) {
        db.execute(
            "UPDATE recipe_ingredients SET quantity = ?1 WHERE id = ?2",
            rusqlite::params![v, id.as_str()],
        )
        .ok();
    }
    if let Some(v) = body.get("unit_of_measure").and_then(|s| s.as_str()) {
        db.execute(
            "UPDATE recipe_ingredients SET unit_of_measure = ?1 WHERE id = ?2",
            [v, &id],
        )
        .ok();
    }

    let recipe = db.query_row("SELECT id, product_id, inventory_id, quantity, unit_of_measure FROM recipe_ingredients WHERE id = ?1", [&id], |row| Ok(RecipeIngredient {
        id: row.get(0)?, product_id: row.get(1)?, inventory_id: row.get(2)?, quantity: row.get(3)?, unit_of_measure: row.get(4)?,
    })).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Receta no encontrada".into() })))?;
    Ok(Json(json!(recipe)))
}

pub async fn delete_recipe(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    db.execute("DELETE FROM recipe_ingredients WHERE id = ?1", [&id])
        .map_err(|e| err(&e))?;
    Ok(Json(json!({ "success": true })))
}

// ── Reports ───────────────────────────────────────────

#[derive(Deserialize)]
pub struct ReportQuery {
    pub from: Option<String>,
    pub to: Option<String>,
}

pub async fn get_reports_sales(
    State(state): State<AppState>,
    Query(q): Query<ReportQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let from = q
        .from
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());

    // Tiquetera orders are prepaid monthly subscriptions; show them separately from real sales.
    const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";
    let mut stmt = db.prepare(
        &format!("SELECT id, user_id, status, subtotal, discount, iva, delivery_fee, container_fee, total, notes, created_at, CASE WHEN {TIQ_ONLY} THEN 1 ELSE 0 END AS is_tiquetera FROM orders o WHERE status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO') AND created_at >= ?1 AND created_at <= ?2 ORDER BY created_at DESC")
    ).map_err(|e| err(&e))?;
    let rows: Vec<(Order, i32)> = stmt
        .query_map(rusqlite::params![from, to], |row| {
            Ok((
                Order {
                    id: row.get(0)?,
                    user_id: row.get(1)?,
                    status: row.get(2)?,
                    subtotal: row.get(3)?,
                    discount: row.get(4)?,
                    iva: row.get(5)?,
                    delivery_fee: row.get(6)?,
                    container_fee: row.get(7)?,
                    total: row.get(8)?,
                    notes: row.get(9)?,
                    created_at: row.get(10)?,
                    table_id: None,
                    table_ids: None,
                    waiter_name: None,
                    table_number: None,
                    items: None,
                },
                row.get(11)?,
            ))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    let orders: Vec<Order> = rows.iter().map(|(o, _)| o.clone()).collect();

    let total: f64 = rows
        .iter()
        .filter(|(_, t)| *t == 0)
        .map(|(o, _)| o.total)
        .sum();
    let tiquetera_total: f64 = rows
        .iter()
        .filter(|(_, t)| *t == 1)
        .map(|(o, _)| o.total)
        .sum();
    let count = rows.iter().filter(|(_, t)| *t == 0).count() as i64;
    let tiquetera_count = rows.iter().filter(|(_, t)| *t == 1).count() as i64;
    Ok(Json(
        json!({ "orders": orders, "total": total, "count": count, "tiqueteraCount": tiquetera_count, "tiqueteraTotal": tiquetera_total, "from": from, "to": to }),
    ))
}

pub async fn get_reports_by_cashier(
    State(state): State<AppState>,
    Query(q): Query<ReportQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let from = q
        .from
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());

    // Exclude orders that were paid entirely with tiquetera (prepaid subscriptions).
    const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";
    let mut stmt = db.prepare(
        &format!("SELECT o.user_id, COALESCE(u.name, o.user_id), \
         SUM(CASE WHEN NOT ({TIQ_ONLY}) THEN o.total ELSE 0 END), COUNT(CASE WHEN NOT ({TIQ_ONLY}) THEN 1 ELSE NULL END), \
         (SELECT cr.initial_amount FROM cash_registers cr \
          WHERE cr.user_id = o.user_id AND cr.opened_at >= ?1 AND cr.opened_at <= ?2 \
          ORDER BY cr.opened_at DESC LIMIT 1) \
         FROM orders o LEFT JOIN users u ON o.user_id = u.id \
         WHERE o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO') \
         AND o.created_at >= ?1 AND o.created_at <= ?2 GROUP BY o.user_id")
    ).map_err(|e| err(&e))?;
    let rows: Vec<(String, String, f64, i64, Option<f64>)> = stmt
        .query_map(rusqlite::params![from, to], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let cashiers: Vec<serde_json::Value> = rows.iter().map(|(user_id, name, total, count, initial_amount)| {
        json!({ "user_id": user_id, "name": name, "total": total, "count": count, "opening_amount": initial_amount.unwrap_or(0.0) })
    }).collect();
    Ok(Json(
        json!({ "cashiers": cashiers, "from": from, "to": to }),
    ))
}

pub async fn get_reports_top_products(
    State(state): State<AppState>,
    Query(q): Query<ReportQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let from = q
        .from
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());

    const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";
    let mut stmt = db.prepare(
        &format!("SELECT oi.product_id, p.name, SUM(oi.quantity) FROM order_items oi \
         JOIN products p ON oi.product_id = p.id \
         JOIN orders o ON o.id = oi.order_id \
         WHERE o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO') \
         AND NOT ({TIQ_ONLY}) \
         AND o.created_at >= ?1 AND o.created_at <= ?2 \
         GROUP BY oi.product_id ORDER BY SUM(oi.quantity) DESC LIMIT 20")
    ).map_err(|e| err(&e))?;
    let rows: Vec<(String, String, i64)> = stmt
        .query_map(rusqlite::params![from, to], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let all: Vec<(&str, &str, i64)> = rows
        .iter()
        .map(|(id, name, qty)| (id.as_str(), name.as_str(), *qty))
        .collect();
    let top: Vec<(String, TopProduct)> = all
        .iter()
        .take(10)
        .map(|(id, name, qty)| {
            (
                id.to_string(),
                TopProduct {
                    name: name.to_string(),
                    quantity: *qty,
                },
            )
        })
        .collect();
    let mut rev: Vec<_> = all.iter().collect();
    rev.reverse();
    let bottom: Vec<(String, TopProduct)> = rev
        .iter()
        .take(10)
        .map(|(id, name, qty)| {
            (
                id.to_string(),
                TopProduct {
                    name: name.to_string(),
                    quantity: *qty,
                },
            )
        })
        .collect();

    Ok(Json(json!({ "top": top, "bottom": bottom })))
}

pub async fn get_reports_profit(
    State(state): State<AppState>,
    Query(q): Query<ReportQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let from = q
        .from
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());

    // Exclude orders that were paid entirely with tiquetera (prepaid subscriptions) from profit.
    const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";
    let total_sales: f64 = db.query_row(
        &format!("SELECT COALESCE(SUM(CASE WHEN NOT ({TIQ_ONLY}) THEN o.total ELSE 0 END), 0) \
         FROM orders o WHERE o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO') \
         AND o.created_at >= ?1 AND o.created_at <= ?2"),
        rusqlite::params![from, to], |r| r.get(0)
    ).unwrap_or(0.0);
    let cost_of_sales: f64 = db.query_row(
        &format!("SELECT COALESCE(SUM(im.quantity * COALESCE(NULLIF(im.unit_cost,0), i.cost)),0) FROM inventory_movements im JOIN inventory i ON im.product_id = i.product_id JOIN orders o ON o.id = im.order_id WHERE im.type = 'venta' AND o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO') AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2", TIQ_ONLY),
        rusqlite::params![from, to], |r| r.get(0)
    ).unwrap_or(0.0);
    let total_expenses: f64 = db.query_row("SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE type = 'egreso_manual' AND created_at >= ?1 AND created_at <= ?2", rusqlite::params![from, to], |r| r.get(0)).unwrap_or(0.0);
    let total_manual_income: f64 = db.query_row("SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE type = 'ingreso_manual' AND created_at >= ?1 AND created_at <= ?2", rusqlite::params![from, to], |r| r.get(0)).unwrap_or(0.0);
    let gross = total_sales - cost_of_sales;
    let net = gross - total_expenses + total_manual_income;

    Ok(Json(
        json!({ "totalSales": total_sales, "costOfSales": cost_of_sales, "grossProfit": gross, "totalExpenses": total_expenses, "totalManualIncome": total_manual_income, "netProfit": net }),
    ))
}

pub async fn get_reports_csv(
    State(state): State<AppState>,
    Query(q): Query<ReportQuery>,
) -> Result<
    (axum::http::StatusCode, axum::http::HeaderMap, String),
    (axum::http::StatusCode, Json<ErrorResponse>),
> {
    let db = state.db.conn.lock().unwrap();
    let from = q
        .from
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());

    // Exclude tiquetera-only and non-valid order statuses from CSV export.
    const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";
    let mut stmt = db.prepare(
        &format!("SELECT id, total, iva, status, created_at FROM orders o WHERE o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO') AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2", TIQ_ONLY)
    ).map_err(|e| err(&e))?;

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
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let mut csv = String::from("ID,Total,IVA,Estado,Fecha\n");
    for (id, total, iva, status, created_at) in &rows {
        csv.push_str(&format!(
            "{},{},{},{},{}\n",
            id, total, iva, status, created_at
        ));
    }

    let mut headers = axum::http::HeaderMap::new();
    headers.insert("Content-Type", "text/csv".parse().unwrap());
    headers.insert(
        "Content-Disposition",
        "attachment; filename=reporte.csv".parse().unwrap(),
    );
    Ok((axum::http::StatusCode::OK, headers, csv))
}

// ── New matrix reports ────────────────────────────────

pub async fn get_reports_product_profitability(
    State(state): State<AppState>,
    Query(q): Query<ReportQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let from = q
        .from
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());
    const STATUS_FILTER: &str =
        "o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')";
    const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";

    let mut stmt = db.prepare(&format!(
        "SELECT p.id, p.name, COALESCE(c.name,'General'), \
         COALESCE(rev.qty,0), COALESCE(rev.gross_revenue,0), COALESCE(rev.item_discount,0), COALESCE(rev.revenue,0), \
         COALESCE(rev.order_discount,0), COALESCE(rev.delivery_fee,0), COALESCE(rev.container_fee,0), COALESCE(cst.cost,0) \
         FROM products p \
         LEFT JOIN categories c ON c.id = p.category_id \
         LEFT JOIN ( \
             SELECT oi.product_id, \
                 SUM(oi.quantity) as qty, \
                 SUM(oi.quantity * oi.unit_price) as gross_revenue, \
                 SUM(oi.discount) as item_discount, \
                 SUM(oi.quantity * oi.unit_price - oi.discount) as revenue, \
                 SUM(COALESCE(o.discount,0) * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)) as order_discount, \
                 SUM(COALESCE(o.delivery_fee,0) * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)) as delivery_fee, \
                 SUM(COALESCE(o.container_fee,0) * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)) as container_fee \
             FROM order_items oi JOIN orders o ON o.id = oi.order_id \
             WHERE {} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2 \
             GROUP BY oi.product_id \
         ) rev ON rev.product_id = p.id \
         LEFT JOIN ( \
             SELECT im.product_id, SUM(im.quantity * COALESCE(NULLIF(im.unit_cost,0), i.cost)) as cost \
             FROM inventory_movements im JOIN orders o ON o.id = im.order_id JOIN inventory i ON i.product_id = im.product_id \
             WHERE im.type='venta' AND {} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2 \
             GROUP BY im.product_id \
         ) cst ON cst.product_id = p.id \
         WHERE rev.revenue > 0 ORDER BY rev.revenue DESC",
        STATUS_FILTER, TIQ_ONLY, STATUS_FILTER, TIQ_ONLY
    )).map_err(|e| err(&e))?;

    let rows: Vec<(String, String, String, f64, f64, f64, f64, f64, f64, f64, f64)> = stmt
        .query_map(rusqlite::params![&from, &to], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
                row.get(6)?,
                row.get(7)?,
                row.get(8)?,
                row.get(9)?,
                row.get(10)?,
            ))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let data: Vec<serde_json::Value> = rows.into_iter().map(|(_id, name, category, qty, gross_revenue, item_discount, revenue, order_discount, delivery_fee, container_fee, cost)| {
        let margin = revenue + delivery_fee + container_fee - order_discount - cost;
        json!({
            "producto": name, "categoria": category, "cantidad_vendida": qty,
            "ingreso_bruto": gross_revenue, "desc_item": item_discount, "ingreso_neto": revenue,
            "desc_orden": order_discount, "domicilio": delivery_fee, "recipiente": container_fee,
            "costo": cost, "margen_bruto": margin,
            "margen_pct": if revenue > 0.0 { (margin / revenue * 100.0).round() } else { 0.0 }
        })
    }).collect();
    Ok(Json(json!({ "data": data, "from": from, "to": to })))
}

pub async fn get_reports_product_hour(
    State(state): State<AppState>,
    Query(q): Query<ReportQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let from = q
        .from
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());
    const STATUS_FILTER: &str =
        "o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')";
    const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";

    let mut stmt = db.prepare(&format!(
        "SELECT p.name, CAST(strftime('%H', o.created_at) AS INTEGER), SUM(oi.quantity), \
         SUM(oi.quantity * oi.unit_price - oi.discount), \
         SUM(COALESCE(o.discount,0) * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)), \
         SUM(COALESCE(o.delivery_fee,0) * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)), \
         SUM(COALESCE(o.container_fee,0) * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)) \
         FROM order_items oi \
         JOIN products p ON p.id = oi.product_id \
         JOIN orders o ON o.id = oi.order_id \
         WHERE {} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2 \
         GROUP BY p.name, strftime('%H', o.created_at) ORDER BY p.name, hour",
        STATUS_FILTER, TIQ_ONLY
    )).map_err(|e| err(&e))?;

    let rows: Vec<(String, i32, f64, f64, f64, f64, f64)> = stmt
        .query_map(rusqlite::params![&from, &to], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let data: Vec<serde_json::Value> = rows.into_iter().map(|(name, hour, qty, revenue, order_discount, delivery_fee, container_fee)| {
        json!({ "product": name, "hour": hour, "quantity": qty, "revenue": revenue, "order_discount": order_discount, "delivery_fee": delivery_fee, "container_fee": container_fee })
    }).collect();
    Ok(Json(json!({ "data": data, "from": from, "to": to })))
}

pub async fn get_reports_category_payment(
    State(state): State<AppState>,
    Query(q): Query<ReportQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let from = q
        .from
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());
    const STATUS_FILTER: &str =
        "o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')";

    let mut stmt = db.prepare(&format!(
        "SELECT COALESCE(c.name,'General') as category, p.type, \
         COALESCE(SUM(p.amount * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)),0), \
         COALESCE(SUM(o.discount * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)),0), \
         COALESCE(SUM(o.delivery_fee * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)),0), \
         COALESCE(SUM(o.container_fee * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)),0) \
         FROM payments p \
         JOIN orders o ON o.id = p.order_id \
         JOIN order_items oi ON oi.order_id = o.id \
         JOIN products pr ON pr.id = oi.product_id \
         LEFT JOIN categories c ON c.id = pr.category_id \
         WHERE {} AND NOT (EXISTS (SELECT 1 FROM payments p2 WHERE p2.order_id = o.id AND p2.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p2 WHERE p2.order_id = o.id AND p2.type != 'tiquetera')) AND o.created_at >= ?1 AND o.created_at <= ?2 \
         GROUP BY category, p.type ORDER BY category, p.type",
        STATUS_FILTER
    )).map_err(|e| err(&e))?;

    let rows: Vec<(String, String, f64, f64, f64, f64)> = stmt
        .query_map(rusqlite::params![&from, &to], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let data: Vec<serde_json::Value> = rows.into_iter().map(|(category, payment_type, amount, order_discount, delivery_fee, container_fee)| {
        json!({ "category": category, "payment_type": payment_type, "amount": amount, "order_discount": order_discount, "delivery_fee": delivery_fee, "container_fee": container_fee })
    }).collect();
    Ok(Json(json!({ "data": data, "from": from, "to": to })))
}

pub async fn get_reports_recipe_variance(
    State(state): State<AppState>,
    Query(q): Query<ReportQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let from = q
        .from
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());
    const STATUS_FILTER: &str =
        "o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')";
    const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";

    let mut stmt = db.prepare(&format!(
        "SELECT p.id, p.name, COALESCE(rev.qty,0), COALESCE(rev.gross_revenue,0), COALESCE(rev.item_discount,0), COALESCE(rev.revenue,0), \
         COALESCE(rev.order_discount,0), COALESCE(rev.delivery_fee,0), COALESCE(rev.container_fee,0), \
         COALESCE(tc.theoretical_cost_per_unit,0), COALESCE(ac.actual_cost,0) \
         FROM products p \
         LEFT JOIN ( \
             SELECT oi.product_id, \
                 SUM(oi.quantity) as qty, \
                 SUM(oi.quantity * oi.unit_price) as gross_revenue, \
                 SUM(oi.discount) as item_discount, \
                 SUM(oi.quantity * oi.unit_price - oi.discount) as revenue, \
                 SUM(COALESCE(o.discount,0) * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)) as order_discount, \
                 SUM(COALESCE(o.delivery_fee,0) * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)) as delivery_fee, \
                 SUM(COALESCE(o.container_fee,0) * (oi.quantity * oi.unit_price - oi.discount) / NULLIF(o.subtotal,0)) as container_fee \
             FROM order_items oi JOIN orders o ON o.id = oi.order_id \
             WHERE {} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2 \
             GROUP BY oi.product_id \
         ) rev ON rev.product_id = p.id \
         LEFT JOIN ( \
             SELECT r.product_id, SUM(r.quantity * i.cost) as theoretical_cost_per_unit \
             FROM recipe_ingredients r JOIN inventory i ON i.id = r.inventory_id \
             GROUP BY r.product_id \
         ) tc ON tc.product_id = p.id \
         LEFT JOIN ( \
             SELECT im.product_id, SUM(im.quantity * COALESCE(NULLIF(im.unit_cost,0), i.cost)) as actual_cost \
             FROM inventory_movements im JOIN orders o ON o.id = im.order_id JOIN inventory i ON i.product_id = im.product_id \
             WHERE im.type='venta' AND {} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2 \
             GROUP BY im.product_id \
         ) ac ON ac.product_id = p.id \
         WHERE rev.revenue > 0 ORDER BY rev.revenue DESC",
        STATUS_FILTER, TIQ_ONLY, STATUS_FILTER, TIQ_ONLY
    )).map_err(|e| err(&e))?;

    let rows: Vec<(String, String, f64, f64, f64, f64, f64, f64, f64, f64, f64)> = stmt
        .query_map(rusqlite::params![&from, &to], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
                row.get(6)?,
                row.get(7)?,
                row.get(8)?,
                row.get(9)?,
                row.get(10)?,
            ))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let data: Vec<serde_json::Value> = rows.into_iter().map(|(_id, name, qty, gross_revenue, item_discount, revenue, order_discount, delivery_fee, container_fee, tc_unit, actual)| {
        let theoretical = qty * tc_unit;
        let variance = actual - theoretical;
        let net_contribution = revenue + delivery_fee + container_fee - order_discount - actual;
        json!({ "product": name, "quantity_sold": qty, "gross_revenue": gross_revenue, "item_discount": item_discount, "revenue": revenue, "order_discount": order_discount, "delivery_fee": delivery_fee, "container_fee": container_fee, "theoretical_cost": theoretical, "actual_cost": actual, "variance": variance, "variance_pct": if theoretical > 0.0 { (variance / theoretical * 100.0).round() } else { 0.0 }, "net_contribution": net_contribution })
    }).collect();
    Ok(Json(json!({ "data": data, "from": from, "to": to })))
}

// ── Invoices ──────────────────────────────────────────

#[derive(Deserialize)]
pub struct InvoiceQuery {
    pub page: Option<i64>,
    #[serde(rename = "pageSize")]
    pub page_size: Option<i64>,
    pub status: Option<String>,
    pub search: Option<String>,
    pub order_id: Option<String>,
    #[serde(rename = "sort_by")]
    pub sort_by: Option<String>,
    #[serde(rename = "sort_order")]
    pub sort_order: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
}

pub async fn get_invoices(
    State(state): State<AppState>,
    Query(q): Query<InvoiceQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();

    // Single invoice by order_id
    if let Some(ref order_id) = q.order_id {
        let inv = db.query_row(
            "SELECT id, order_id, invoice_number, customer_name, customer_document_type, customer_document_number, customer_email, customer_phone, customer_address, subtotal, iva, iva_total, discount, delivery_fee, container_fee, total, status, created_at FROM invoices WHERE order_id = ?1",
            [order_id.as_str()], |row| Ok(Invoice {
                id: row.get(0)?, order_id: row.get(1)?, invoice_number: row.get(2)?, customer_name: row.get(3)?,
                customer_document_type: row.get(4)?, customer_document_number: row.get(5)?, customer_email: row.get(6)?,
                customer_phone: row.get(7)?, customer_address: row.get(8)?, subtotal: row.get(9)?,
                iva: row.get(10)?, iva_total: row.get(11)?, discount: row.get(12)?, delivery_fee: row.get(13)?, container_fee: row.get(14)?, total: row.get(15)?, status: row.get(16)?, created_at: row.get(17)?,
                invoice_items: None,
            }),
        ).ok();
        return Ok(Json(json!(inv)));
    }

    let page = q.page.unwrap_or(1).max(1);
    let page_size = q.page_size.unwrap_or(50).min(200);
    let offset = (page - 1) * page_size;

    let mut conditions: Vec<String> = Vec::new();
    let mut params: Vec<Box<dyn rusqlite::types::ToSql>> = Vec::new();

    if let Some(ref status) = q.status {
        conditions.push("i.status = ?".into());
        params.push(Box::new(status.clone()));
    }
    if let Some(ref search) = q.search {
        if !search.trim().is_empty() {
            conditions.push("(i.invoice_number LIKE ? OR i.customer_name LIKE ? OR i.customer_document_number LIKE ?)".into());
            let pattern = format!("%{}%", search.trim());
            params.push(Box::new(pattern.clone()));
            params.push(Box::new(pattern.clone()));
            params.push(Box::new(pattern));
        }
    }
    if let Some(ref from) = q.from {
        if !from.is_empty() {
            conditions.push("i.created_at >= ?".into());
            params.push(Box::new(from.clone()));
        }
    }
    if let Some(ref to) = q.to {
        if !to.is_empty() {
            conditions.push("i.created_at <= ?".into());
            params.push(Box::new(to.clone()));
        }
    }

    let where_clause = if conditions.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", conditions.join(" AND "))
    };

    let sort_col = match q.sort_by.as_deref().unwrap_or("created_at") {
        "invoice_number" => "i.invoice_number",
        "total" => "i.total",
        "customer_name" => "i.customer_name",
        "created_at" | _ => "i.created_at",
    };
    let sort_dir = if q.sort_order.as_deref() == Some("asc") {
        "ASC"
    } else {
        "DESC"
    };

    let count_sql = format!("SELECT COUNT(*) FROM invoices i {}", where_clause);
    let data_sql = format!(
        "SELECT i.id, i.order_id, i.invoice_number, i.customer_name, i.customer_document_type, \
         i.customer_document_number, i.customer_email, i.customer_phone, i.customer_address, \
         i.subtotal, i.iva, i.iva_total, i.discount, i.delivery_fee, i.container_fee, i.total, i.status, i.created_at, \
         ot.table_id, t.table_number \
         FROM invoices i \
         LEFT JOIN order_tables ot ON ot.order_id = i.order_id \
         LEFT JOIN tables t ON t.id = ot.table_id \
         {} ORDER BY {} {} LIMIT ? OFFSET ?",
        where_clause, sort_col, sort_dir
    );

    let total_count: i64 = {
        let mut count_stmt = db.prepare(&count_sql).map_err(|e| err(&e))?;
        let param_refs: Vec<&dyn rusqlite::types::ToSql> =
            params.iter().map(|p| p.as_ref()).collect();
        count_stmt
            .query_row(param_refs.as_slice(), |row| row.get(0))
            .unwrap_or(0)
    };

    let mut stmt = db.prepare(&data_sql).map_err(|e| err(&e))?;
    let mut all_params: Vec<Box<dyn rusqlite::types::ToSql>> = params;
    all_params.push(Box::new(page_size));
    all_params.push(Box::new(offset));
    let param_refs: Vec<&dyn rusqlite::types::ToSql> =
        all_params.iter().map(|p| p.as_ref()).collect();

    #[derive(Debug)]
    struct InvoiceRow {
        id: String,
        order_id: String,
        invoice_number: String,
        customer_name: Option<String>,
        customer_document_type: Option<String>,
        customer_document_number: Option<String>,
        customer_email: Option<String>,
        customer_phone: Option<String>,
        customer_address: Option<String>,
        subtotal: f64,
        iva: f64,
        iva_total: f64,
        discount: f64,
        delivery_fee: f64,
        container_fee: f64,
        total: f64,
        status: String,
        created_at: String,
        _table_id: Option<String>,
        table_number: Option<i64>,
    }

    let rows: Vec<InvoiceRow> = stmt
        .query_map(param_refs.as_slice(), |row| {
            Ok(InvoiceRow {
                id: row.get(0)?,
                order_id: row.get(1)?,
                invoice_number: row.get(2)?,
                customer_name: row.get(3)?,
                customer_document_type: row.get(4)?,
                customer_document_number: row.get(5)?,
                customer_email: row.get(6)?,
                customer_phone: row.get(7)?,
                customer_address: row.get(8)?,
                subtotal: row.get(9)?,
                iva: row.get(10)?,
                iva_total: row.get(11)?,
                discount: row.get(12)?,
                delivery_fee: row.get(13)?,
                container_fee: row.get(14)?,
                total: row.get(15)?,
                status: row.get(16)?,
                created_at: row.get(17)?,
                _table_id: row.get::<_, Option<String>>(18)?,
                table_number: row.get(19)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let invoices: Vec<serde_json::Value> = rows.into_iter().map(|r| {
        json!({
            "id": r.id, "order_id": r.order_id, "invoice_number": r.invoice_number,
            "customer_name": r.customer_name, "customer_document_type": r.customer_document_type,
            "customer_document_number": r.customer_document_number, "customer_email": r.customer_email,
            "customer_phone": r.customer_phone, "customer_address": r.customer_address,
            "subtotal": r.subtotal, "iva": r.iva, "iva_total": r.iva_total, "discount": r.discount,
            "delivery_fee": r.delivery_fee, "container_fee": r.container_fee, "total": r.total,
            "status": r.status, "created_at": r.created_at,
            "table_number": r.table_number,
        })
    }).collect();

    Ok(Json(json!({ "data": invoices, "count": total_count })))
}

pub async fn get_invoice_by_id(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut inv = db.query_row(
        "SELECT id, order_id, invoice_number, customer_name, customer_document_type, customer_document_number, customer_email, customer_phone, customer_address, subtotal, iva, iva_total, discount, delivery_fee, container_fee, total, status, created_at FROM invoices WHERE id = ?1",
        [&id], |row| Ok(Invoice {
            id: row.get(0)?, order_id: row.get(1)?, invoice_number: row.get(2)?, customer_name: row.get(3)?,
            customer_document_type: row.get(4)?, customer_document_number: row.get(5)?, customer_email: row.get(6)?,
            customer_phone: row.get(7)?, customer_address: row.get(8)?, subtotal: row.get(9)?,
            iva: row.get(10)?, iva_total: row.get(11)?, discount: row.get(12)?, delivery_fee: row.get(13)?, container_fee: row.get(14)?, total: row.get(15)?, status: row.get(16)?, created_at: row.get(17)?,
            invoice_items: None,
        }),
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Factura no encontrada".into() })))?;

    let mut iis = db.prepare("SELECT id, invoice_id, product_id, description, quantity, unit_price, iva_percentage, iva_amount, subtotal FROM invoice_items WHERE invoice_id = ?1").map_err(|e| err(&e))?;
    let items: Vec<InvoiceItem> = iis
        .query_map([&id], |row| {
            Ok(InvoiceItem {
                id: row.get(0)?,
                invoice_id: row.get(1)?,
                product_id: row.get(2)?,
                description: row.get(3)?,
                quantity: row.get(4)?,
                unit_price: row.get(5)?,
                iva_percentage: row.get(6)?,
                iva_amount: row.get(7)?,
                subtotal: row.get(8)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    inv.invoice_items = Some(items);

    Ok(Json(json!(inv)))
}

pub async fn create_invoice(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<CreateInvoiceRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let now = Database::now();
    let invoice_id = Database::generate_id();
    let invoice_num = format!("INV-{}", chrono::Utc::now().timestamp_millis());

    let (order_subtotal, order_iva, order_discount, order_delivery_fee, order_container_fee, order_total): (f64, f64, f64, f64, f64, f64) = db.query_row(
        "SELECT subtotal, iva, discount, delivery_fee, container_fee, total FROM orders WHERE id = ?1",
        [&req.order_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Pedido no encontrado".into() })))?;

    db.execute(
        "INSERT INTO invoices (id, order_id, invoice_number, customer_name, customer_document_type, customer_document_number, customer_email, customer_phone, customer_address, subtotal, iva, iva_total, discount, delivery_fee, container_fee, total, status, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,'emitida',?17)",
        rusqlite::params![invoice_id, req.order_id, invoice_num, req.customer_name, req.customer_document_type, req.customer_document_number, req.customer_email, req.customer_phone, req.customer_address, order_subtotal, order_iva, order_iva, order_discount, order_delivery_fee, order_container_fee, order_total, now],
    ).map_err(|e| err(&e))?;

    // Create invoice items (IVA temporarily disabled until DIAN integration)
    let mut is = db.prepare("SELECT oi.product_id, oi.quantity, oi.unit_price, p.name FROM order_items oi LEFT JOIN products p ON oi.product_id = p.id WHERE oi.order_id = ?1").map_err(|e| err(&e))?;
    let items: Vec<(String, i32, f64, Option<String>)> = is
        .query_map([&req.order_id], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    for (pid, qty, price, pname) in &items {
        let ii_id = Database::generate_id();
        let amt = *qty as f64 * price;
        db.execute("INSERT INTO invoice_items (id, invoice_id, product_id, description, quantity, unit_price, iva_percentage, iva_amount, subtotal) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            rusqlite::params![ii_id, invoice_id, pid, pname.as_deref().unwrap_or("Producto"), qty, price, 0.0, 0.0, amt]).map_err(|e| err(&e))?;
    }

    db.execute(
        "UPDATE invoices SET email_sent = 1, sent_at = ?1 WHERE id = ?2",
        [&now, &invoice_id],
    )
    .ok();

    let inv = db.query_row("SELECT id, order_id, invoice_number, customer_name, customer_document_type, customer_document_number, customer_email, customer_phone, customer_address, subtotal, iva, iva_total, discount, delivery_fee, container_fee, total, status, created_at FROM invoices WHERE id = ?1",
        [&invoice_id], |row| Ok(Invoice {
            id: row.get(0)?, order_id: row.get(1)?, invoice_number: row.get(2)?, customer_name: row.get(3)?,
            customer_document_type: row.get(4)?, customer_document_number: row.get(5)?, customer_email: row.get(6)?,
            customer_phone: row.get(7)?, customer_address: row.get(8)?, subtotal: row.get(9)?,
            iva: row.get(10)?, iva_total: row.get(11)?, discount: row.get(12)?, delivery_fee: row.get(13)?, container_fee: row.get(14)?, total: row.get(15)?, status: row.get(16)?, created_at: row.get(17)?,
            invoice_items: None,
        }),
    ).map_err(|e| err(&e))?;
    Ok(Json(json!(inv)))
}

pub async fn create_credit_note(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<CreditNoteRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let now = Database::now();
    let note_num = format!("NC-{}", chrono::Utc::now().timestamp_millis());

    // Require an open cash register so the expense can be reflected.
    let reg_id: String = db.query_row(
        "SELECT id FROM cash_registers WHERE status = 'abierta' ORDER BY opened_at DESC LIMIT 1",
        [],
        |r| r.get(0),
    ).unwrap_or_default();
    if reg_id.is_empty() {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "No hay caja abierta para registrar el egreso de la anulación".into(),
            }),
        ));
    }

    // Fetch invoice details and validate the credit note amount.
    let (invoice_number, invoice_total): (String, f64) = db
        .query_row(
            "SELECT invoice_number, total FROM invoices WHERE id = ?1",
            [&req.invoice_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Factura no encontrada".into(),
                }),
            )
        })?;

    if (req.total - invoice_total).abs() > 0.01 {
        return Err((axum::http::StatusCode::BAD_REQUEST, Json(ErrorResponse {
            error: format!("El monto de la nota crédito (${:.2}) no coincide con el total de la factura (${:.2})", req.total, invoice_total)
        })));
    }

    db.execute(
        "INSERT INTO credit_notes (id, invoice_id, credit_note_number, reason, total, user_id, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
        rusqlite::params![id, req.invoice_id, note_num, req.reason, req.total, user.user_id, now],
    ).map_err(|e| err(&e))?;

    db.execute(
        "UPDATE invoices SET status = 'anulada' WHERE id = ?1",
        [&req.invoice_id],
    )
    .map_err(|e| err(&e))?;

    // Reverse cost-of-sales and restore stock for the voided invoice's order.
    if let Ok(order_id) = db.query_row::<String, _, _>(
        "SELECT order_id FROM invoices WHERE id = ?1",
        [&req.invoice_id],
        |r| r.get(0),
    ) {
        let mut stmt = db.prepare("SELECT product_id, quantity, unit_cost FROM inventory_movements WHERE order_id = ?1 AND type = 'venta'").map_err(|e| err(&e))?;
        let movements: Vec<(String, f64, f64)> = stmt
            .query_map([&order_id], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?))
            })
            .map_err(|e| err(&e))?
            .filter_map(|r| r.ok())
            .collect();
        for (product_id, quantity, unit_cost) in movements {
            let current: f64 = db
                .query_row(
                    "SELECT COALESCE(stock_current,0) FROM inventory WHERE product_id = ?1",
                    [&product_id],
                    |r| r.get(0),
                )
                .unwrap_or(0.0);
            let restored = current + quantity;
            db.execute(
                "UPDATE inventory SET stock_current = ?1 WHERE product_id = ?2",
                rusqlite::params![restored, &product_id],
            )
            .ok();
            let mid = Database::generate_id();
            db.execute(
                "INSERT INTO inventory_movements (id, product_id, type, quantity, stock_before, stock_after, unit_cost, user_id, observation, order_id, created_at) VALUES (?1,?2,'anulacion',?3,?4,?5,?6,?7,?8,?9,?10)",
                rusqlite::params![mid, &product_id, -quantity, current, restored, unit_cost, &user.user_id, format!("Anulación factura {}", invoice_number), &order_id, &now],
            ).ok();
        }
    }

    // Reflect the void as an expense in the cash register.
    let movement_id = Database::generate_id();
    let description = format!(
        "Anulación {} ({}): {}",
        note_num,
        invoice_number,
        req.reason.as_deref().unwrap_or("sin motivo")
    );
    db.execute(
        "INSERT INTO cash_register_movements (id, cash_register_id, user_id, type, amount, description, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
        rusqlite::params![movement_id, reg_id, user.user_id, "egreso_manual", req.total, description, now],
    ).map_err(|e| err(&e))?;

    recalc_single(&db, Some(&reg_id));

    // Audit log for administrators.
    let old_values = json!({ "status": "emitida", "invoice_number": invoice_number });
    let new_values = json!({
        "status": "anulada",
        "credit_note_id": id,
        "credit_note_number": note_num,
        "reason": req.reason,
        "total": req.total,
        "cash_register_id": reg_id,
        "cash_movement_id": movement_id
    });
    log_audit(
        &db,
        Some(&user.user_id),
        "anular",
        "factura",
        Some(&req.invoice_id),
        Some(&old_values.to_string()),
        Some(&new_values.to_string()),
    );

    broadcast_register(&state, &reg_id);
    broadcast_event(&state, "data_changed", "");

    let cn = db.query_row("SELECT id, invoice_id, credit_note_number, reason, total, user_id, created_at FROM credit_notes WHERE id = ?1", [&id], |row| Ok(CreditNote {
        id: row.get(0)?, invoice_id: row.get(1)?, credit_note_number: row.get(2)?, reason: row.get(3)?, total: row.get(4)?, user_id: row.get(5)?, created_at: row.get(6)?,
    })).map_err(|e| err(&e))?;
    Ok(Json(json!(cn)))
}

pub async fn get_credit_notes(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<ReportQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let from = q.from.filter(|s| !s.is_empty()).unwrap_or_else(|| get_current_session_start(&db));
    let to = q.to.filter(|s| !s.is_empty()).unwrap_or_else(|| chrono::Utc::now().to_rfc3339());
    let mut stmt = db.prepare(
        "SELECT cn.id, cn.invoice_id, cn.credit_note_number, cn.reason, cn.total, cn.user_id, cn.created_at, u.name as user_name, i.invoice_number \
         FROM credit_notes cn \
         LEFT JOIN users u ON u.id = cn.user_id \
         LEFT JOIN invoices i ON i.id = cn.invoice_id \
         WHERE cn.created_at >= ?1 AND cn.created_at <= ?2 \
         ORDER BY cn.created_at DESC LIMIT 100"
    ).map_err(|e| err(&e))?;
    let notes: Vec<serde_json::Value> = stmt
        .query_map(rusqlite::params![from, to], |row| {
            Ok(json!({
                "id": row.get::<_, String>(0)?,
                "invoice_id": row.get::<_, String>(1)?,
                "credit_note_number": row.get::<_, String>(2)?,
                "reason": row.get::<_, Option<String>>(3)?,
                "total": row.get::<_, f64>(4)?,
                "user_id": row.get::<_, String>(5)?,
                "created_at": row.get::<_, String>(6)?,
                "user_name": row.get::<_, Option<String>>(7)?,
                "invoice_number": row.get::<_, Option<String>>(8)?
            }))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    Ok(Json(json!({ "data": notes })))
}

pub async fn resend_invoice_email(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let exists: bool = db
        .query_row(
            "SELECT COUNT(*) > 0 FROM invoices WHERE id = ?1",
            [&id],
            |r| r.get(0),
        )
        .unwrap_or(false);
    if !exists {
        return Err((
            axum::http::StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "Factura no encontrada".into(),
            }),
        ));
    }
    let now = Database::now();
    db.execute(
        "UPDATE invoices SET email_sent = 1, sent_at = ?1 WHERE id = ?2",
        [&now, &id],
    )
    .map_err(|e| err(&e))?;
    Ok(Json(
        json!({ "success": true, "message": "Factura reenviada" }),
    ))
}

// ── Users ─────────────────────────────────────────────

pub async fn get_users(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db
        .prepare("SELECT id, email, name, role, active FROM users ORDER BY name")
        .map_err(|e| err(&e))?;
    let users: Vec<AppUser> = stmt
        .query_map([], |row| {
            Ok(AppUser {
                id: row.get(0)?,
                email: row.get(1)?,
                name: row.get(2)?,
                role: row.get(3)?,
                active: row.get(4)?,
                password_hash: None,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    Ok(Json(json!(users)))
}

pub async fn create_user(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<CreateUserRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let hash = bcrypt::hash(&req.password, 4).map_err(|_| {
        (
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: "Error al generar hash de contraseña".into(),
            }),
        )
    })?;

    db.execute(
        "INSERT INTO users (id, email, name, role, password_hash) VALUES (?1,?2,?3,?4,?5)",
        rusqlite::params![id, req.email, req.name, req.role, hash],
    )
    .map_err(|e| err(&e))?;
    let new_values = json!({ "email": req.email, "name": req.name, "role": req.role });
    log_audit(
        &db,
        Some(&user.user_id),
        "crear",
        "usuario",
        Some(&id),
        None,
        Some(&new_values.to_string()),
    );
    Ok(Json(
        json!({ "id": id, "email": req.email, "name": req.name, "role": req.role }),
    ))
}

pub async fn update_user(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateUserRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    if let Some(ref v) = req.name {
        db.execute(
            "UPDATE users SET name = ?1 WHERE id = ?2",
            [v.as_str(), &id],
        )
        .ok();
    }
    if let Some(ref v) = req.role {
        db.execute(
            "UPDATE users SET role = ?1 WHERE id = ?2",
            [v.as_str(), &id],
        )
        .ok();
    }
    if let Some(v) = req.active {
        db.execute(
            "UPDATE users SET active = ?1 WHERE id = ?2",
            rusqlite::params![v as i32, id.as_str()],
        )
        .ok();
    }
    if let Some(ref v) = req.password {
        let hash = bcrypt::hash(v, 4).map_err(|_| {
            (
                axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                Json(ErrorResponse {
                    error: "Error al generar hash".into(),
                }),
            )
        })?;
        db.execute(
            "UPDATE users SET password_hash = ?1 WHERE id = ?2",
            rusqlite::params![hash.as_str(), id.as_str()],
        )
        .map_err(|e| err(&e))?;
    }

    let new_values = json!({
        "name": req.name,
        "role": req.role,
        "active": req.active,
        "password_changed": req.password.is_some()
    });
    log_audit(
        &db,
        Some(&user.user_id),
        "editar",
        "usuario",
        Some(&id),
        None,
        Some(&new_values.to_string()),
    );

    let updated = db
        .query_row(
            "SELECT id, email, name, role, active FROM users WHERE id = ?1",
            [&id],
            |row| {
                Ok(AppUser {
                    id: row.get(0)?,
                    email: row.get(1)?,
                    name: row.get(2)?,
                    role: row.get(3)?,
                    active: row.get(4)?,
                    password_hash: None,
                })
            },
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Usuario no encontrado".into(),
                }),
            )
        })?;

    Ok(Json(
        json!({ "id": updated.id, "email": updated.email, "name": updated.name, "role": updated.role, "active": updated.active, "passwordChanged": req.password.is_some(), "success": true }),
    ))
}

pub async fn delete_user(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    db.execute("UPDATE users SET active = 0 WHERE id = ?1", [&id])
        .map_err(|e| err(&e))?;
    log_audit(
        &db,
        Some(&user.user_id),
        "eliminar",
        "usuario",
        Some(&id),
        None,
        None,
    );
    Ok(Json(json!({ "success": true })))
}

// ── Dashboard helpers ─────────────────────────────────

fn build_trends(
    db: &rusqlite::Connection,
    from: &str,
    to: &str,
    has_range: bool,
    status_filter: &str,
    tiq_only: &str,
) -> serde_json::Value {
    let now = chrono::Utc::now();
    let (prev_from, prev_to): (String, String) = if has_range {
        if let (Ok(curr_from), Ok(curr_to)) = (
            chrono::DateTime::parse_from_rfc3339(from),
            chrono::DateTime::parse_from_rfc3339(to),
        ) {
            let duration = curr_to - curr_from;
            let prev_to = curr_from;
            let prev_from = curr_from - duration;
            (prev_from.to_rfc3339(), prev_to.to_rfc3339())
        } else {
            let yesterday = (now - chrono::Duration::days(1))
                .format("%Y-%m-%dT00:00:00Z")
                .to_string();
            let today_start = now.format("%Y-%m-%dT00:00:00Z").to_string();
            (yesterday, today_start)
        }
    } else {
        let yesterday = (now - chrono::Duration::days(1))
            .format("%Y-%m-%dT00:00:00Z")
            .to_string();
        let today_start = now.format("%Y-%m-%dT00:00:00Z").to_string();
        (yesterday, today_start)
    };

    let current_metrics = fetch_period_metrics(db, from, to, status_filter, tiq_only);
    let previous_metrics = fetch_period_metrics(db, &prev_from, &prev_to, status_filter, tiq_only);

    fn make_trend(current: f64, previous: f64) -> serde_json::Value {
        let change = if previous.abs() > 0.001 {
            ((current - previous) / previous) * 100.0
        } else {
            0.0
        };
        let direction = if change > 0.001 {
            "up"
        } else if change < -0.001 {
            "down"
        } else {
            "flat"
        };
        json!({ "current": current, "previous": previous, "change_pct": (change.round() as i64), "direction": direction })
    }

    json!({
        "sales": make_trend(current_metrics.0, previous_metrics.0),
        "orders": make_trend(current_metrics.1 as f64, previous_metrics.1 as f64),
        "avgTicket": make_trend(current_metrics.2, previous_metrics.2),
        "expenses": make_trend(current_metrics.3, previous_metrics.3)
    })
}

fn fetch_period_metrics(
    db: &rusqlite::Connection,
    from: &str,
    to: &str,
    status_filter: &str,
    tiq_only: &str,
) -> (f64, i64, f64, f64) {
    let (sales, orders): (f64, i64) = db
        .query_row(
            &format!(
                "SELECT COALESCE(SUM(CASE WHEN NOT ({}) THEN o.total ELSE 0 END),0), \
             COUNT(CASE WHEN NOT ({}) THEN 1 ELSE NULL END) \
             FROM orders o \
             WHERE o.{} AND o.created_at >= ?1 AND o.created_at <= ?2",
                tiq_only, tiq_only, status_filter
            ),
            [from, to],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap_or((0.0, 0));
    let expenses: f64 = db.query_row(
        "SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE type = 'egreso_manual' AND created_at >= ?1 AND created_at <= ?2",
        [from, to],
        |r| r.get(0),
    ).unwrap_or(0.0);
    let avg_ticket = if orders > 0 {
        sales / orders as f64
    } else {
        0.0
    };
    (sales, orders, avg_ticket, expenses)
}

// ── Misc ──────────────────────────────────────────────

pub fn err(e: &rusqlite::Error) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (
        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
        Json(ErrorResponse {
            error: e.to_string(),
        }),
    )
}
