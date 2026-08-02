use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::auth::{require_role, AuthUser};
use crate::db::Database;
use crate::handlers::audit::log_audit;
use crate::models::*;
use crate::ws::{broadcast_event, broadcast_register};
use crate::AppState;

#[derive(Deserialize)]
pub struct HistoryQuery {
    pub from: Option<String>,
    pub to: Option<String>,
    pub user_id: Option<String>,
}

pub async fn get_current_register(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let reg = db.query_row(
        "SELECT id, user_id, initial_amount, total_sales, total_manual_expenses, total_manual_income, expected_cash, counted_cash, difference, status, opened_at, closed_at, observations FROM cash_registers WHERE status = 'abierta' ORDER BY opened_at DESC LIMIT 1",
        [], |row| Ok(CashRegister {
            id: row.get(0)?, user_id: row.get(1)?, initial_amount: row.get(2)?, total_sales: row.get(3)?,
            total_manual_expenses: row.get(4)?, total_manual_income: row.get(5)?, expected_cash: row.get(6)?,
            counted_cash: row.get(7)?, difference: row.get(8)?, status: row.get(9)?,
            opened_at: row.get(10)?, closed_at: row.get(11)?, observations: row.get(12)?,
        }),
    );

    match reg {
        Ok(r) => {
            // Recalculate for freshness
            recalc_single(&db, Some(&r.id));
            let updated = db.query_row(
                "SELECT id, user_id, initial_amount, total_sales, total_manual_expenses, total_manual_income, expected_cash, counted_cash, difference, status, opened_at, closed_at, observations FROM cash_registers WHERE id = ?1",
                [&r.id], |row| Ok(CashRegister {
                    id: row.get(0)?, user_id: row.get(1)?, initial_amount: row.get(2)?, total_sales: row.get(3)?,
                    total_manual_expenses: row.get(4)?, total_manual_income: row.get(5)?, expected_cash: row.get(6)?,
                    counted_cash: row.get(7)?, difference: row.get(8)?, status: row.get(9)?,
                    opened_at: row.get(10)?, closed_at: row.get(11)?, observations: row.get(12)?,
                }),
            ).unwrap_or(r);
            Ok(Json(json!(updated)))
        }
        Err(_) => Ok(Json(serde_json::Value::Null)),
    }
}

pub async fn get_all_registers(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare("SELECT id, user_id, initial_amount, total_sales, total_manual_expenses, total_manual_income, expected_cash, counted_cash, difference, status, opened_at, closed_at, observations FROM cash_registers ORDER BY opened_at DESC LIMIT 10").map_err(|e| err(&e))?;
    let registers: Vec<CashRegister> = stmt
        .query_map([], |row| {
            Ok(CashRegister {
                id: row.get(0)?,
                user_id: row.get(1)?,
                initial_amount: row.get(2)?,
                total_sales: row.get(3)?,
                total_manual_expenses: row.get(4)?,
                total_manual_income: row.get(5)?,
                expected_cash: row.get(6)?,
                counted_cash: row.get(7)?,
                difference: row.get(8)?,
                status: row.get(9)?,
                opened_at: row.get(10)?,
                closed_at: row.get(11)?,
                observations: row.get(12)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    Ok(Json(json!(registers)))
}

pub async fn get_debug(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let reg = db.query_row(
        "SELECT id, user_id, initial_amount, total_sales, total_manual_expenses, total_manual_income, expected_cash, status, opened_at FROM cash_registers WHERE status = 'abierta' ORDER BY opened_at DESC LIMIT 1",
        [], |row| Ok((row.get::<_, String>(0)?, row.get::<_, f64>(1)?, row.get::<_, f64>(2)?, row.get::<_, f64>(3)?, row.get::<_, f64>(4)?, row.get::<_, f64>(5)?, row.get::<_, f64>(6)?, row.get::<_, String>(7)?, row.get::<_, String>(8)?)),
    );

    match reg {
        Ok((
            reg_id,
            _user_id,
            initial,
            stored_sales,
            stored_mi,
            stored_me,
            _stored_expected,
            _status,
            opened_at,
        )) => {
            // Use same sales definition as dashboard: order totals excluding tiquetera-only orders.
            const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";
            let sales: f64 = db
                .query_row(
                    &format!("SELECT COALESCE(SUM(CASE WHEN NOT ({}) THEN o.total ELSE 0 END),0) FROM orders o WHERE o.created_at >= ?1 AND o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')", TIQ_ONLY),
                    [&opened_at],
                    |r| r.get(0),
                )
                .unwrap_or(0.0);
            let income: f64 = db.query_row("SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE cash_register_id = ?1 AND type = 'ingreso_manual'", [&reg_id], |r| r.get(0)).unwrap_or(0.0);
            let expenses: f64 = db.query_row("SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE cash_register_id = ?1 AND type = 'egreso_manual'", [&reg_id], |r| r.get(0)).unwrap_or(0.0);
            let expected = initial + sales + income - expenses;

            let mut os = db.prepare("SELECT id, total, status, created_at FROM orders WHERE created_at >= ?1 ORDER BY created_at DESC LIMIT 50").map_err(|e| err(&e))?;
            let order_details: Vec<serde_json::Value> = os
                .query_map([&opened_at], |row| {
                    let status: String = row.get(2)?;
                    let active_statuses = [
                        "PAGADO",
                        "EN_COLA_COCINA",
                        "EN_PREPARACION",
                        "LISTO",
                        "ENTREGADO",
                        "FINALIZADO",
                    ];
                    Ok(json!({
                        "id": row.get::<_, String>(0)?, "total": row.get::<_, f64>(1)?,
                        "status": status,
                        "created_at": row.get::<_, String>(3)?,
                        "counted": active_statuses.contains(&status.as_str())
                    }))
                })
                .map_err(|e| err(&e))?
                .filter_map(|r| r.ok())
                .collect();

            let mut ms = db.prepare("SELECT type, amount, description FROM cash_register_movements WHERE cash_register_id = ?1 ORDER BY created_at DESC").map_err(|e| err(&e))?;
            let movements: Vec<serde_json::Value> = ms.query_map([&reg_id], |row| Ok(json!({
                "type": row.get::<_, String>(0)?, "amount": row.get::<_, f64>(1)?, "description": row.get::<_, Option<String>>(2)?
            }))).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();

            Ok(Json(json!({
                "open": true,
                "register": { "id": reg_id, "initial_amount": initial, "opened_at": opened_at,
                    "stored_total_sales": stored_sales, "stored_manual_income": stored_mi, "stored_manual_expenses": stored_me },
                "calculated": { "sales": sales, "manual_income": income, "manual_expenses": expenses,
                    "expected": expected, "formula": format!("{} + {} + {} - {} = {}", initial, sales, income, expenses, expected) },
                "orders": order_details, "movements": movements
            })))
        }
        Err(_) => Ok(Json(json!({ "open": false }))),
    }
}

pub async fn get_register_history(
    State(state): State<AppState>,
    Query(q): Query<HistoryQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut sql = String::from("SELECT id, user_id, initial_amount, total_sales, total_manual_expenses, total_manual_income, expected_cash, counted_cash, difference, status, opened_at, closed_at, observations FROM cash_registers WHERE 1=1");
    if let Some(ref f) = q.from {
        sql.push_str(&format!(" AND opened_at >= '{}'", f));
    }
    if let Some(ref t) = q.to {
        sql.push_str(&format!(" AND opened_at <= '{}'", t));
    }
    if let Some(ref u) = q.user_id {
        sql.push_str(&format!(" AND user_id = '{}'", u));
    }
    sql.push_str(" ORDER BY opened_at DESC LIMIT 50");

    let mut stmt = db.prepare(&sql).map_err(|e| err(&e))?;
    let mut registers: Vec<CashRegister> = stmt
        .query_map([], |row| {
            Ok(CashRegister {
                id: row.get(0)?,
                user_id: row.get(1)?,
                initial_amount: row.get(2)?,
                total_sales: row.get(3)?,
                total_manual_expenses: row.get(4)?,
                total_manual_income: row.get(5)?,
                expected_cash: row.get(6)?,
                counted_cash: row.get(7)?,
                difference: row.get(8)?,
                status: row.get(9)?,
                opened_at: row.get(10)?,
                closed_at: row.get(11)?,
                observations: row.get(12)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    for r in &mut registers {
        if r.status == "abierta" {
            recalc_single(&db, Some(&r.id));
        }
    }

    Ok(Json(json!(registers)))
}

pub async fn get_register_detail(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let reg = db.query_row(
        "SELECT id, user_id, initial_amount, total_sales, total_manual_expenses, total_manual_income, expected_cash, counted_cash, difference, status, opened_at, closed_at, observations FROM cash_registers WHERE id = ?1",
        [&id], |row| Ok(CashRegister {
            id: row.get(0)?, user_id: row.get(1)?, initial_amount: row.get(2)?, total_sales: row.get(3)?,
            total_manual_expenses: row.get(4)?, total_manual_income: row.get(5)?, expected_cash: row.get(6)?,
            counted_cash: row.get(7)?, difference: row.get(8)?, status: row.get(9)?,
            opened_at: row.get(10)?, closed_at: row.get(11)?, observations: row.get(12)?,
        }),
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Caja no encontrada".into() })))?;

    let mut orders_st = db.prepare("SELECT id, total, created_at FROM orders WHERE created_at >= ?1 AND status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO') ORDER BY created_at DESC").map_err(|e| err(&e))?;
    let orders: Vec<serde_json::Value> = orders_st.query_map([&reg.opened_at], |row| Ok(json!({
        "id": row.get::<_, String>(0)?, "total": row.get::<_, f64>(1)?, "created_at": row.get::<_, String>(2)?
    }))).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();

    let mut mov_st = db.prepare("SELECT id, type, amount, description, created_at FROM cash_register_movements WHERE cash_register_id = ?1 ORDER BY created_at DESC").map_err(|e| err(&e))?;
    let movements: Vec<serde_json::Value> = mov_st.query_map([&id], |row| Ok(json!({
        "id": row.get::<_, String>(0)?, "type": row.get::<_, String>(1)?, "amount": row.get::<_, f64>(2)?,
        "description": row.get::<_, Option<String>>(3)?, "created_at": row.get::<_, String>(4)?
    }))).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();

    Ok(Json(
        json!({ "id": reg.id, "user_id": reg.user_id, "initial_amount": reg.initial_amount,
        "total_sales": reg.total_sales, "total_manual_expenses": reg.total_manual_expenses,
        "total_manual_income": reg.total_manual_income, "expected_cash": reg.expected_cash,
        "counted_cash": reg.counted_cash, "difference": reg.difference, "status": reg.status,
        "opened_at": reg.opened_at, "closed_at": reg.closed_at, "observations": reg.observations,
        "orders": orders, "movements": movements }),
    ))
}

pub async fn open_register(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<OpenRegisterRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();

    // Check if there's an open register that is stale (>24h old).
    // Auto-close it so a new register can be opened after a crash/power outage.
    let stale_cutoff = (chrono::Utc::now() - chrono::Duration::hours(24)).to_rfc3339();
    let stale_open: Option<(String, String)> = db
        .query_row(
            "SELECT id, opened_at FROM cash_registers WHERE status = 'abierta' AND opened_at < ?1 ORDER BY opened_at DESC LIMIT 1",
            [&stale_cutoff],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .ok();
    if let Some((stale_id, stale_opened_at)) = stale_open {
        println!("[Recovery] Auto-cerrando caja obsoleta {} (abierta {})", stale_id, stale_opened_at);
        recalc_single(&db, Some(&stale_id));
        // Finalize all orders from the stale shift
        db.execute(
            "UPDATE orders SET status = 'FINALIZADO' WHERE status NOT IN ('FINALIZADO','CANCELADO','REEMBOLSADO','GENERADO') AND created_at >= ?1",
            [&stale_opened_at],
        ).ok();
        // Close the stale register
        db.execute(
            "UPDATE cash_registers SET status = 'cerrada', closed_at = ?1 WHERE id = ?2",
            rusqlite::params![&chrono::Utc::now().to_rfc3339(), &stale_id],
        ).ok();
    }

    // Check no register already open
    let already_open: bool = db
        .query_row(
            "SELECT COUNT(*) > 0 FROM cash_registers WHERE status = 'abierta'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(false);
    if already_open {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Ya hay una caja abierta".into(),
            }),
        ));
    }

    let id = Database::generate_id();
    let now = Database::now();

    db.execute(
        "INSERT INTO cash_registers (id, user_id, initial_amount, total_sales, total_manual_expenses, total_manual_income, expected_cash, status, opened_at, observations) VALUES (?1,?2,?3,0,0,0,?3,'abierta',?4,?5)",
        rusqlite::params![id, user.user_id, req.initial_amount, now, req.observations],
    ).map_err(|e| err(&e))?;

    // Free tables from previous days so the new shift starts with a clean floor plan.
    // Tables with active orders created today remain occupied.
    let today_start = chrono::Utc::now()
        .date_naive()
        .and_hms_opt(0, 0, 0)
        .unwrap()
        .and_utc()
        .to_rfc3339();
    db.execute(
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
    .ok();

    // Clean up stale draft orders so the new shift starts fresh.
    let cutoff = (chrono::Utc::now() - chrono::Duration::hours(24)).to_rfc3339();
    db.execute(
        "UPDATE orders SET status = 'CANCELADO', notes = COALESCE(notes, '') || ' [BORRADOR VENCIDO AL ABRIR CAJA]' WHERE status = 'GENERADO' AND created_at < ?1",
        [&cutoff],
    ).ok();

    let new_values =
        json!({ "initial_amount": req.initial_amount, "observations": req.observations });
    log_audit(
        &db,
        Some(&user.user_id),
        "abrir",
        "caja",
        Some(&id),
        None,
        Some(&new_values.to_string()),
    );

    broadcast_register(&state, &id);
    broadcast_event(&state, "data_changed", "");

    Ok(Json(json!({
        "id": id, "user_id": user.user_id, "initial_amount": req.initial_amount,
        "total_sales": 0, "total_manual_expenses": 0, "total_manual_income": 0,
        "expected_cash": req.initial_amount, "counted_cash": null, "difference": null,
        "status": "abierta", "opened_at": now, "closed_at": null, "observations": req.observations
    })))
}

pub async fn close_register(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<CloseRegisterRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let now = Database::now();

    // Recalculate to ensure expected cash reflects all payments made right up to closing.
    recalc_single(&db, Some(&id));

    let reg = db.query_row(
        "SELECT expected_cash, opened_at FROM cash_registers WHERE id = ?1 AND status = 'abierta'",
        [&id], |r| Ok((r.get::<_, f64>(0)?, r.get::<_, String>(1)?)),
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Caja no encontrada o ya cerrada".into() })))?;

    let (current_expected, opened_at) = reg;
    let diff = req.counted_cash - current_expected;

    // Finalize pending orders from this shift so the next shift starts fresh
    db.execute(
        "UPDATE orders SET status = 'FINALIZADO' WHERE status NOT IN ('FINALIZADO','CANCELADO','REEMBOLSADO','GENERADO') AND created_at >= ?1",
        [&opened_at],
    ).ok();

    // Free tables that have no active pending orders
    db.execute(
        "UPDATE tables SET status = 'libre' WHERE status != 'fuera_servicio' AND id NOT IN (SELECT DISTINCT ot.table_id FROM orders o JOIN order_tables ot ON o.id = ot.order_id WHERE o.status NOT IN ('FINALIZADO','CANCELADO','REEMBOLSADO') AND ot.table_id IS NOT NULL)",
        [],
    ).ok();

    db.execute(
        "UPDATE cash_registers SET status = 'cerrada', closed_at = ?1, counted_cash = ?2, difference = ?3, observations = ?4 WHERE id = ?5",
        rusqlite::params![now, req.counted_cash, diff, req.observations, id],
    ).map_err(|e| err(&e))?;

    let new_values = json!({ "counted_cash": req.counted_cash, "difference": diff, "observations": req.observations });
    log_audit(
        &db,
        Some(&user.user_id),
        "cerrar",
        "caja",
        Some(&id),
        None,
        Some(&new_values.to_string()),
    );

    broadcast_register(&state, &id);
    broadcast_event(&state, "register_closed", &id);
    broadcast_event(&state, "data_changed", "");

    let updated = db.query_row(
        "SELECT id, user_id, initial_amount, total_sales, total_manual_expenses, total_manual_income, expected_cash, counted_cash, difference, status, opened_at, closed_at, observations FROM cash_registers WHERE id = ?1",
        [&id], |row| Ok(CashRegister {
            id: row.get(0)?, user_id: row.get(1)?, initial_amount: row.get(2)?, total_sales: row.get(3)?,
            total_manual_expenses: row.get(4)?, total_manual_income: row.get(5)?, expected_cash: row.get(6)?,
            counted_cash: row.get(7)?, difference: row.get(8)?, status: row.get(9)?,
            opened_at: row.get(10)?, closed_at: row.get(11)?, observations: row.get(12)?,
        }),
    ).map_err(|e| err(&e))?;

    Ok(Json(json!(updated)))
}

pub async fn create_movement(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<CashMovementRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let now = Database::now();
    let movement_id = Database::generate_id();

    // Find open register
    let reg_id = req.cash_register_id.unwrap_or_else(|| {
        db.query_row(
            "SELECT id FROM cash_registers WHERE status = 'abierta' LIMIT 1",
            [],
            |r| r.get(0),
        )
        .unwrap_or_default()
    });

    if reg_id.is_empty() {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "No hay caja abierta".into(),
            }),
        ));
    }

    db.execute(
        "INSERT INTO cash_register_movements (id, cash_register_id, user_id, type, amount, description, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
        rusqlite::params![movement_id, reg_id, user.user_id, req.movement_type, req.amount, req.description, now],
    ).map_err(|e| err(&e))?;

    recalc_single(&db, Some(&reg_id));

    broadcast_register(&state, &reg_id);
    broadcast_event(&state, "data_changed", "");

    Ok(Json(json!({ "success": true, "id": movement_id })))
}

pub async fn auto_close(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let now = Database::now();
    let day_ago = (chrono::Utc::now() - chrono::Duration::hours(24)).to_rfc3339();

    let mut stmt = db
        .prepare("SELECT id FROM cash_registers WHERE status = 'abierta' AND opened_at <= ?1")
        .map_err(|e| err(&e))?;
    let stale_ids: Vec<String> = stmt
        .query_map([&day_ago], |row| row.get(0))
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let mut closed = Vec::new();
    for sid in &stale_ids {
        recalc_single(&db, Some(sid));
        let (expected, opened_at): (f64, String) = db
            .query_row(
                "SELECT expected_cash, opened_at FROM cash_registers WHERE id = ?1",
                [sid],
                |r| Ok((r.get::<_, f64>(0)?, r.get::<_, String>(1)?)),
            )
            .unwrap_or((0.0, now.clone()));

        // Finalize pending orders from this stale shift
        db.execute(
            "UPDATE orders SET status = 'FINALIZADO' WHERE status NOT IN ('FINALIZADO','CANCELADO','REEMBOLSADO','GENERADO') AND created_at >= ?1",
            [&opened_at],
        ).ok();

        // Free tables with no active pending orders
        db.execute(
            "UPDATE tables SET status = 'libre' WHERE status != 'fuera_servicio' AND id NOT IN (SELECT DISTINCT ot.table_id FROM orders o JOIN order_tables ot ON o.id = ot.order_id WHERE o.status NOT IN ('FINALIZADO','CANCELADO','REEMBOLSADO') AND ot.table_id IS NOT NULL)",
            [],
        ).ok();

        db.execute(
            "UPDATE cash_registers SET status = 'cerrada', closed_at = ?1, counted_cash = 0, difference = ?2, observations = '[CIERRE AUTOMATICO]', auto_closed = 1 WHERE id = ?3",
            rusqlite::params![now, -expected, sid],
        ).ok();

        broadcast_register(&state, sid);
        broadcast_event(&state, "register_closed", sid);
        closed.push(sid.clone());
    }

    Ok(Json(
        json!({ "closed": closed, "message": format!("{} caja(s) cerrada(s) automáticamente", closed.len()) }),
    ))
}

pub fn recalc_single(db: &rusqlite::Connection, reg_id: Option<&str>) {
    let reg = match reg_id {
        Some(id) => db.query_row(
            "SELECT initial_amount, opened_at FROM cash_registers WHERE id = ?1",
            [id], |r| Ok((r.get::<_, f64>(0)?, r.get::<_, String>(1)?, id.to_string())),
        ),
        None => db.query_row(
            "SELECT initial_amount, opened_at, id FROM cash_registers WHERE status = 'abierta' LIMIT 1",
            [], |r| Ok((r.get::<_, f64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)),
        ),
    };
    if let Ok((initial, opened_at, id)) = reg {
        // Use same sales definition as dashboard: order totals excluding tiquetera-only orders.
        const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";
        let now = chrono::Utc::now().to_rfc3339();
        let sales: f64 = db
            .query_row(
                &format!("SELECT COALESCE(SUM(CASE WHEN NOT ({}) THEN o.total ELSE 0 END),0) FROM orders o WHERE o.created_at >= ?1 AND o.created_at <= ?2 AND o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')", TIQ_ONLY),
                rusqlite::params![&opened_at, &now],
                |r| r.get(0),
            )
            .unwrap_or(0.0);
        let income: f64 = db.query_row("SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE cash_register_id = ?1 AND type = 'ingreso_manual'", [&id], |r| r.get(0)).unwrap_or(0.0);
        let expenses: f64 = db.query_row("SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE cash_register_id = ?1 AND type = 'egreso_manual'", [&id], |r| r.get(0)).unwrap_or(0.0);
        let expected = initial + sales + income - expenses;
        db.execute("UPDATE cash_registers SET total_sales = ?1, total_manual_income = ?2, total_manual_expenses = ?3, expected_cash = ?4 WHERE id = ?5",
            rusqlite::params![sales, income, expenses, expected, id]).ok();
    }
}

fn err(e: &rusqlite::Error) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (
        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
        Json(ErrorResponse {
            error: e.to_string(),
        }),
    )
}
