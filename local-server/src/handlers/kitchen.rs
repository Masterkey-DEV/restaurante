use axum::{extract::{State, Path}, Json};
use serde_json::json;

use crate::auth::{AuthUser, require_role};
use crate::models::*;
use crate::AppState;
use crate::ws::broadcast_kitchen;
use super::notifications;

pub async fn get_kitchen_queue(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare(
        "SELECT o.id, o.user_id, o.status, o.subtotal, o.discount, o.iva, o.total, o.notes, o.created_at, \
                u.name as waiter_name, \
                (SELECT t.table_number FROM order_tables ot JOIN tables t ON ot.table_id = t.id WHERE ot.order_id = o.id LIMIT 1) as table_number \
         FROM orders o LEFT JOIN users u ON o.user_id = u.id \
         WHERE o.status IN ('EN_COLA_COCINA','EN_PREPARACION') \
         ORDER BY o.created_at ASC LIMIT 50"
    ).map_err(|e| err(&e))?;

    let orders: Vec<Order> = stmt.query_map([], |row| Ok(Order {
        id: row.get(0)?, user_id: row.get(1)?, status: row.get(2)?, subtotal: row.get(3)?,
        discount: row.get(4)?, iva: row.get(5)?, total: row.get(6)?, notes: row.get(7)?,
        created_at: row.get(8)?, waiter_name: row.get(9)?, table_number: row.get(10)?,
        table_id: None, table_ids: None, items: None,
    })).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();

    let mut result = Vec::new();
    for order in &orders {
        let mut is = db.prepare(
            "SELECT oi.id, oi.order_id, oi.product_id, oi.quantity, oi.unit_price, oi.discount, oi.notes, oi.status, p.name \
             FROM order_items oi LEFT JOIN products p ON oi.product_id = p.id WHERE oi.order_id = ?1"
        ).map_err(|e| err(&e))?;
        let items: Vec<OrderItem> = is.query_map([&order.id], |row| {
            let product_name: Option<String> = row.get(8)?;
            Ok(OrderItem {
                id: row.get(0)?, order_id: row.get(1)?, product_id: row.get(2)?, quantity: row.get(3)?,
                unit_price: row.get(4)?, discount: row.get(5)?, notes: row.get(6)?, status: row.get(7)?,
                product_name: product_name.clone(),
                products: product_name.map(|n| crate::models::ProductNameRef { name: n }),
            })
        }).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();

        let order_num = order.id.chars().take(4).collect::<String>().to_uppercase();
        let table_label = match order.table_number {
            Some(tn) => format!("Mesa {}", tn),
            None => "Para llevar".into(),
        };
        result.push(json!({
            "id": order.id,
            "orderNumber": format!("#{}", order_num),
            "tableNumber": order.table_number,
            "tableLabel": table_label,
            "type": if order.table_number.is_some() { "mesa" } else { "para_llevar" },
            "waiter": order.waiter_name.clone().unwrap_or_default(),
            "time": order.created_at,
            "status": match order.status.as_str() {
                "EN_COLA_COCINA" => "pendiente",
                "EN_PREPARACION" => "preparacion",
                "LISTO" => "listo",
                _ => "pendiente"
            },
            "items": items.iter().map(|i| json!({
                "id": i.id, "name": i.product_name, "quantity": i.quantity,
                "notes": i.notes, "completed": i.status == "listo" || i.status == "entregado"
            })).collect::<Vec<_>>()
        }));
    }

    Ok(Json(json!(result)))
}

pub async fn get_kitchen_ready(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare(
        "SELECT o.id, o.user_id, o.status, o.subtotal, o.discount, o.iva, o.total, o.notes, o.created_at \
         FROM orders o WHERE o.status = 'LISTO' ORDER BY o.created_at DESC LIMIT 50"
    ).map_err(|e| err(&e))?;
    let orders: Vec<Order> = stmt.query_map([], |row| Ok(Order {
        id: row.get(0)?, user_id: row.get(1)?, status: row.get(2)?, subtotal: row.get(3)?,
        discount: row.get(4)?, iva: row.get(5)?, total: row.get(6)?, notes: row.get(7)?,
        created_at: row.get(8)?, table_id: None, table_ids: None, waiter_name: None, table_number: None, items: None,
    })).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();

    Ok(Json(json!(orders)))
}

pub async fn accept_order(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cocinero"])?;
    let db = state.db.conn.lock().unwrap();

    let current_status: String = db.query_row("SELECT status FROM orders WHERE id = ?1", [&id], |r| r.get(0)).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Pedido no encontrado".into() })))?;

    if current_status != "EN_COLA_COCINA" {
        return Err((axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: format!("Pedido no encontrado o no está en cola (status actual: {})", current_status) })));
    }

    db.execute("UPDATE orders SET status = 'EN_PREPARACION' WHERE id = ?1", [&id]).map_err(|e| err(&e))?;
    broadcast_kitchen(&state, &format!("order_updated:{}", id));
    Ok(Json(json!({ "success": true, "status": "EN_PREPARACION" })))
}

pub async fn mark_order_ready(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cocinero"])?;
    let db = state.db.conn.lock().unwrap();

    // Verify all items are ready
    let pending_items: i64 = db.query_row(
        "SELECT COUNT(*) FROM order_items WHERE order_id = ?1 AND status != 'listo' AND status != 'entregado' AND status != 'cancelado'",
        [&id], |r| r.get(0),
    ).unwrap_or(0);
    if pending_items > 0 {
        return Err((axum::http::StatusCode::BAD_REQUEST, Json(ErrorResponse { error: format!("{} ítem(s) aún no están listos. Marque todos los ítems como listos primero.", pending_items) })));
    }

    let current_status: String = db.query_row("SELECT status FROM orders WHERE id = ?1", [&id], |r| r.get(0)).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Pedido no encontrado".into() })))?;

    if !["EN_PREPARACION", "EN_COLA_COCINA"].contains(&current_status.as_str()) {
        return Err((axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: format!("Pedido no encontrado o no está en preparación (status actual: {})", current_status) })));
    }

    db.execute("UPDATE orders SET status = 'LISTO' WHERE id = ?1", [&id]).map_err(|e| err(&e))?;

    // Create PLATO_LISTO notification
    let tn: Option<i32> = db.query_row(
        "SELECT t.table_number FROM order_tables ot JOIN tables t ON ot.table_id = t.id WHERE ot.order_id = ?1 LIMIT 1",
        [&id], |row| row.get(0),
    ).ok();

    let msg = match tn {
        Some(tn) => format!("Pedido #{} de mesa {} está listo", &id[..8.min(id.len())], tn),
        None => format!("Pedido #{} de mostrador está listo", &id[..8.min(id.len())]),
    };
    notifications::create_notification(&db, "PLATO_LISTO", &msg, Some(&id), Some("order"));

    broadcast_kitchen(&state, &format!("order_updated:{}", id));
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
    db.execute("UPDATE order_items SET status = ?1 WHERE id = ?2", [status, &id]).map_err(|e| err(&e))?;
    Ok(Json(json!({ "success": true })))
}

pub async fn create_incident(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<KitchenIncidentRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cocinero"])?;
    let db = state.db.conn.lock().unwrap();
    notifications::create_notification(&db, "PEDIDO_RETRASADO", &req.message, Some(&req.order_id), Some("order"));
    Ok(Json(json!({ "success": true })))
}

fn err(e: &rusqlite::Error) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (axum::http::StatusCode::INTERNAL_SERVER_ERROR, Json(ErrorResponse { error: e.to_string() }))
}
