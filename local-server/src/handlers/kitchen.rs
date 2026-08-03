use axum::{
    extract::{Path, State},
    Json,
};
use serde_json::json;

use super::notifications;
use crate::auth::{require_role, AuthUser};
use crate::db::Database;
use crate::models::*;
use crate::ws::{broadcast_event, broadcast_kitchen};
use crate::AppState;

fn build_kitchen_order_json(
    db: &rusqlite::Connection,
    order_id: &str,
    status: &str,
    created_at: &str,
    ready_at: Option<String>,
    waiter_name: Option<String>,
) -> Result<serde_json::Value, rusqlite::Error> {
    // All table numbers for this order
    let mut ts = db.prepare(
        "SELECT t.table_number FROM order_tables ot JOIN tables t ON ot.table_id = t.id WHERE ot.order_id = ?1 ORDER BY t.table_number"
    )?;
    let table_numbers: Vec<i32> = ts
        .query_map([order_id], |row| row.get(0))?
        .filter_map(|r| r.ok())
        .collect();

    let table_label = if table_numbers.len() > 1 {
        format!(
            "Mesas {}",
            table_numbers
                .iter()
                .map(|n| n.to_string())
                .collect::<Vec<_>>()
                .join(", ")
        )
    } else if table_numbers.len() == 1 {
        format!("Mesa {}", table_numbers[0])
    } else {
        "Para llevar".into()
    };

    // Items with id and status
    let mut is = db.prepare(
        "SELECT oi.id, oi.product_id, oi.quantity, oi.unit_price, oi.notes, oi.status, p.name, oi.principle, oi.soup \
         FROM order_items oi LEFT JOIN products p ON oi.product_id = p.id WHERE oi.order_id = ?1",
    )?;
    let items: Vec<serde_json::Value> = is
        .query_map([order_id], |row| {
            let status: String = row.get(5)?;
            Ok(json!({
                "id": row.get::<_, String>(0)?,
                "product_id": row.get::<_, String>(1)?,
                "name": row.get::<_, Option<String>>(6)?,
                "quantity": row.get::<_, i32>(2)?,
                "unit_price": row.get::<_, f64>(3)?,
                "notes": row.get::<_, Option<String>>(4)?,
                "status": status.clone(),
                "completed": status == "listo" || status == "entregado" || status == "cancelado",
                "principle": row.get::<_, Option<String>>(7)?,
                "soup": row.get::<_, Option<String>>(8)?
            }))
        })?
        .filter_map(|r| r.ok())
        .collect();

    let order_num = order_id.chars().take(4).collect::<String>().to_uppercase();

    Ok(json!({
        "id": order_id,
        "orderNumber": format!("#{}", order_num),
        "tableNumber": table_numbers.first().copied(),
        "tableNumbers": table_numbers,
        "tableLabel": table_label,
        "type": if table_numbers.is_empty() { "para_llevar" } else { "mesa" },
        "waiter": waiter_name.unwrap_or_default(),
        "time": created_at,
        "readyAt": ready_at,
        "status": match status {
            "EN_COLA_COCINA" => "pendiente",
            "EN_PREPARACION" => "preparacion",
            "LISTO" => "listo",
            _ => "pendiente"
        },
        "notes": Option::<String>::None,
        "items": items
    }))
}

pub async fn get_kitchen_queue(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db
        .prepare(
            "SELECT o.id, o.status, o.created_at, o.ready_at, u.name as waiter_name \
         FROM orders o LEFT JOIN users u ON o.user_id = u.id \
         WHERE o.status IN ('EN_COLA_COCINA','EN_PREPARACION') \
         ORDER BY o.created_at ASC LIMIT 50",
        )
        .map_err(|e| err(&e))?;

    let rows: Vec<(String, String, String, Option<String>, Option<String>)> = stmt
        .query_map([], |row| {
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

    let mut result = Vec::new();
    for (id, status, created_at, ready_at, waiter_name) in rows {
        match build_kitchen_order_json(&db, &id, &status, &created_at, ready_at, waiter_name) {
            Ok(v) => result.push(v),
            Err(e) => eprintln!("[kitchen] error building order {}: {}", id, e),
        }
    }

    Ok(Json(json!(result)))
}

pub async fn get_kitchen_ready(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db
        .prepare(
            "SELECT o.id, o.status, o.created_at, o.ready_at, u.name as waiter_name \
         FROM orders o LEFT JOIN users u ON o.user_id = u.id \
         WHERE o.status = 'LISTO' ORDER BY o.created_at DESC LIMIT 50",
        )
        .map_err(|e| err(&e))?;

    let rows: Vec<(String, String, String, Option<String>, Option<String>)> = stmt
        .query_map([], |row| {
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

    let mut result = Vec::new();
    for (id, status, created_at, ready_at, waiter_name) in rows {
        match build_kitchen_order_json(&db, &id, &status, &created_at, ready_at, waiter_name) {
            Ok(v) => result.push(v),
            Err(e) => eprintln!("[kitchen] error building order {}: {}", id, e),
        }
    }

    Ok(Json(json!(result)))
}

pub async fn accept_order(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cocinero"])?;
    let db = state.db.conn.lock().unwrap();

    let current_status: String = db
        .query_row("SELECT status FROM orders WHERE id = ?1", [&id], |r| {
            r.get(0)
        })
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Pedido no encontrado".into(),
                }),
            )
        })?;

    if current_status != "EN_COLA_COCINA" {
        return Err((
            axum::http::StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: format!(
                    "Pedido no encontrado o no está en cola (status actual: {})",
                    current_status
                ),
            }),
        ));
    }

    db.execute(
        "UPDATE orders SET status = 'EN_PREPARACION' WHERE id = ?1",
        [&id],
    )
    .map_err(|e| err(&e))?;
    broadcast_kitchen(&state, &format!("order_updated:{}", id));
    broadcast_event(&state, "data_changed", "");
    Ok(Json(json!({ "success": true, "status": "EN_PREPARACION" })))
}

pub async fn mark_order_ready(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cocinero"])?;
    let db = state.db.conn.lock().unwrap();

    let current_status: String = db
        .query_row("SELECT status FROM orders WHERE id = ?1", [&id], |r| {
            r.get(0)
        })
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Pedido no encontrado".into(),
                }),
            )
        })?;

    if !["EN_PREPARACION", "EN_COLA_COCINA"].contains(&current_status.as_str()) {
        return Err((
            axum::http::StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: format!(
                    "Pedido no encontrado o no está en preparación (status actual: {})",
                    current_status
                ),
            }),
        ));
    }

    // Auto-mark pending items as ready, then verify
    db.execute(
        "UPDATE order_items SET status = 'listo' WHERE order_id = ?1 AND status NOT IN ('listo','entregado','cancelado')",
        [&id]
    ).map_err(|e| err(&e))?;

    let pending_items: i64 = db.query_row(
        "SELECT COUNT(*) FROM order_items WHERE order_id = ?1 AND status != 'listo' AND status != 'entregado' AND status != 'cancelado'",
        [&id], |r| r.get(0),
    ).unwrap_or(0);
    if pending_items > 0 {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: format!("{} ítem(s) aún no están listos.", pending_items),
            }),
        ));
    }

    db.execute(
        "UPDATE orders SET status = 'LISTO', ready_at = ?1 WHERE id = ?2",
        [Database::now(), id.clone()],
    )
    .map_err(|e| err(&e))?;

    // Create PLATO_LISTO notification
    let tn: Option<i32> = db.query_row(
        "SELECT t.table_number FROM order_tables ot JOIN tables t ON ot.table_id = t.id WHERE ot.order_id = ?1 LIMIT 1",
        [&id], |row| row.get(0),
    ).ok();

    let msg = match tn {
        Some(tn) => format!(
            "Pedido #{} de mesa {} está listo",
            &id[..8.min(id.len())],
            tn
        ),
        None => format!("Pedido #{} de mostrador está listo", &id[..8.min(id.len())]),
    };
    notifications::create_notification(&db, "PLATO_LISTO", &msg, Some(&id), Some("order"));

    broadcast_kitchen(&state, &format!("order_updated:{}", id));
    broadcast_event(&state, "data_changed", "");
    Ok(Json(json!({ "success": true, "status": "LISTO" })))
}

pub async fn update_item_status(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cocinero"])?;
    let db = state.db.conn.lock().unwrap();
    let status = body["status"].as_str().unwrap_or("pendiente");
    db.execute(
        "UPDATE order_items SET status = ?1 WHERE id = ?2",
        [status, &id],
    )
    .map_err(|e| err(&e))?;

    // Notify order update so kitchen refreshes
    let order_id: Option<String> = db
        .query_row(
            "SELECT order_id FROM order_items WHERE id = ?1",
            [&id],
            |r| r.get(0),
        )
        .ok();
    if let Some(oid) = order_id {
        broadcast_kitchen(&state, &format!("order_updated:{}", oid));
    }
    broadcast_event(&state, "data_changed", "");

    Ok(Json(json!({ "success": true })))
}

pub async fn create_incident(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<KitchenIncidentRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cocinero"])?;
    let db = state.db.conn.lock().unwrap();
    notifications::create_notification(
        &db,
        "PEDIDO_RETRASADO",
        &req.message,
        Some(&req.order_id),
        Some("order"),
    );
    Ok(Json(json!({ "success": true })))
}

fn err(e: &rusqlite::Error) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (
        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
        Json(ErrorResponse {
            error: e.to_string(),
        }),
    )
}
