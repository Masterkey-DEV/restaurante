use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::auth::{require_role, AuthUser};
use crate::db::Database;
use crate::models::*;
use crate::AppState;

#[derive(Deserialize)]
pub struct TableQuery {
    pub page: Option<i64>,
}

pub async fn get_tables(
    State(state): State<AppState>,
    Query(q): Query<TableQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare("SELECT id, table_number, capacity, status, active FROM tables WHERE active = 1 ORDER BY table_number").map_err(|e| err(&e))?;
    let tables: Vec<Table> = stmt
        .query_map([], |row| {
            Ok(Table {
                id: row.get(0)?,
                table_number: row.get(1)?,
                capacity: row.get(2)?,
                status: row.get(3)?,
                active: row.get(4)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    let count = tables.len();
    Ok(Json(
        json!({ "data": tables, "count": count, "page": q.page }),
    ))
}

pub async fn get_table(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let table = db
        .query_row(
            "SELECT id, table_number, capacity, status, active FROM tables WHERE id = ?1",
            [&id],
            |row| {
                Ok(Table {
                    id: row.get(0)?,
                    table_number: row.get(1)?,
                    capacity: row.get(2)?,
                    status: row.get(3)?,
                    active: row.get(4)?,
                })
            },
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Mesa no encontrada".into(),
                }),
            )
        })?;

    // Get active orders for this table
    let mut stmt = db.prepare(
        "SELECT DISTINCT o.id, o.user_id, o.status, o.subtotal, o.discount, o.iva, o.delivery_fee, o.container_fee, o.total, o.notes, o.created_at \
         FROM orders o INNER JOIN order_tables ot ON ot.order_id = o.id WHERE ot.table_id = ?1 \
         AND o.status NOT IN ('FINALIZADO','CANCELADO','REEMBOLSADO')"
    ).map_err(|e| err(&e))?;
    let _orders: Vec<Order> = stmt
        .query_map([&id], |row| {
            Ok(Order {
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
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(Json(json!(table)))
}

pub async fn create_table(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let table_number = body["table_number"].as_i64().unwrap_or(0);
    if table_number <= 0 {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "El número de mesa debe ser mayor a 0".into(),
            }),
        ));
    }

    let capacity = body["capacity"].as_i64().unwrap_or(4);

    db.execute(
        "INSERT INTO tables (id, table_number, capacity) VALUES (?1,?2,?3)",
        rusqlite::params![id, table_number, capacity],
    )
    .map_err(|e| err(&e))?;

    let table = db
        .query_row(
            "SELECT id, table_number, capacity, status, active FROM tables WHERE id = ?1",
            [&id],
            |row| {
                Ok(Table {
                    id: row.get(0)?,
                    table_number: row.get(1)?,
                    capacity: row.get(2)?,
                    status: row.get(3)?,
                    active: row.get(4)?,
                })
            },
        )
        .map_err(|e| err(&e))?;

    Ok(Json(json!(table)))
}

pub async fn update_table(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    if let Some(v) = body.get("table_number").and_then(|s| s.as_i64()) {
        db.execute(
            "UPDATE tables SET table_number = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = body.get("capacity").and_then(|s| s.as_i64()) {
        db.execute(
            "UPDATE tables SET capacity = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }

    let table = db
        .query_row(
            "SELECT id, table_number, capacity, status, active FROM tables WHERE id = ?1",
            [&id],
            |row| {
                Ok(Table {
                    id: row.get(0)?,
                    table_number: row.get(1)?,
                    capacity: row.get(2)?,
                    status: row.get(3)?,
                    active: row.get(4)?,
                })
            },
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Mesa no encontrada".into(),
                }),
            )
        })?;

    Ok(Json(json!(table)))
}

pub async fn update_table_status(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateTableStatusRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let valid = [
        "libre",
        "ocupada",
        "reservada",
        "pendiente_pago",
        "en_limpieza",
        "fuera_servicio",
    ];
    if !valid.contains(&req.status.as_str()) {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Estado no válido".into(),
            }),
        ));
    }

    // Check for active orders if setting to fuera_servicio or en_limpieza
    if req.status == "fuera_servicio" || req.status == "en_limpieza" {
        let has_active: bool = db.query_row(
            "SELECT COUNT(*) > 0 FROM orders o INNER JOIN order_tables ot ON ot.order_id = o.id \
             WHERE ot.table_id = ?1 AND o.status IN ('GENERADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO')",
            [&id], |r| r.get(0),
        ).unwrap_or(false);
        if has_active {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "No se puede cambiar el estado: la mesa tiene pedidos activos".into(),
                }),
            ));
        }
    }

    db.execute(
        "UPDATE tables SET status = ?1 WHERE id = ?2",
        [&req.status, &id],
    )
    .map_err(|e| err(&e))?;

    let table = db
        .query_row(
            "SELECT id, table_number, capacity, status, active FROM tables WHERE id = ?1",
            [&id],
            |row| {
                Ok(Table {
                    id: row.get(0)?,
                    table_number: row.get(1)?,
                    capacity: row.get(2)?,
                    status: row.get(3)?,
                    active: row.get(4)?,
                })
            },
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Mesa no encontrada".into(),
                }),
            )
        })?;

    Ok(Json(json!(table)))
}

pub async fn delete_table(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    db.execute("UPDATE tables SET active = 0 WHERE id = ?1", [&id])
        .map_err(|e| err(&e))?;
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
