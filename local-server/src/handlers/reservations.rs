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
pub struct ReservationQuery {
    pub date: Option<String>,
    pub status: Option<String>,
    pub table_id: Option<String>,
}

pub async fn get_reservations(
    State(state): State<AppState>,
    Query(q): Query<ReservationQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut sql = String::from(
        "SELECT r.id, r.table_id, r.customer_name, r.customer_phone, r.reservation_date, \
         r.reservation_time, r.guest_count, r.status, r.notes, r.created_by, r.created_at, \
         t.table_number, t.capacity \
         FROM reservations r LEFT JOIN tables t ON r.table_id = t.id WHERE 1=1",
    );
    if let Some(ref d) = q.date {
        sql.push_str(&format!(" AND r.reservation_date = '{}'", d));
    }
    if let Some(ref s) = q.status {
        sql.push_str(&format!(" AND r.status = '{}'", s));
    }
    if let Some(ref tid) = q.table_id {
        sql.push_str(&format!(" AND r.table_id = '{}'", tid));
    }
    sql.push_str(" ORDER BY r.reservation_date, r.reservation_time");

    let mut stmt = db.prepare(&sql).map_err(|e| err(&e))?;
    let reservations: Vec<Reservation> = stmt
        .query_map([], |row| {
            Ok(Reservation {
                id: row.get(0)?,
                table_id: row.get(1)?,
                customer_name: row.get(2)?,
                customer_phone: row.get(3)?,
                reservation_date: row.get(4)?,
                reservation_time: row.get(5)?,
                guest_count: row.get(6)?,
                status: row.get(7)?,
                notes: row.get(8)?,
                created_by: row.get(9)?,
                created_at: row.get(10)?,
                table_number: row.get(11)?,
                table_capacity: row.get(12)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(Json(json!(reservations)))
}

pub async fn get_reservation(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let res = db
        .query_row(
            "SELECT r.id, r.table_id, r.customer_name, r.customer_phone, r.reservation_date, \
         r.reservation_time, r.guest_count, r.status, r.notes, r.created_by, r.created_at, \
         t.table_number, t.capacity \
         FROM reservations r LEFT JOIN tables t ON r.table_id = t.id WHERE r.id = ?1",
            [&id],
            |row| {
                Ok(Reservation {
                    id: row.get(0)?,
                    table_id: row.get(1)?,
                    customer_name: row.get(2)?,
                    customer_phone: row.get(3)?,
                    reservation_date: row.get(4)?,
                    reservation_time: row.get(5)?,
                    guest_count: row.get(6)?,
                    status: row.get(7)?,
                    notes: row.get(8)?,
                    created_by: row.get(9)?,
                    created_at: row.get(10)?,
                    table_number: row.get(11)?,
                    table_capacity: row.get(12)?,
                })
            },
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Reserva no encontrada".into(),
                }),
            )
        })?;

    Ok(Json(json!(res)))
}

pub async fn create_reservation(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<ReservationRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let now = Database::now();

    let table_exists: bool = db
        .query_row(
            "SELECT COUNT(*) > 0 FROM tables WHERE id = ?1 AND status != 'fuera_servicio'",
            [&req.table_id],
            |r| r.get(0),
        )
        .unwrap_or(false);
    if !table_exists {
        return Err((
            axum::http::StatusCode::NOT_FOUND,
            Json(ErrorResponse {
                error: "Mesa no encontrada".into(),
            }),
        ));
    }

    // Check ±2h conflict
    let conflicts: bool = db.query_row(
        "SELECT COUNT(*) > 0 FROM reservations \
         WHERE table_id = ?1 AND reservation_date = ?2 AND status IN ('Pendiente','Confirmada') \
         AND ABS(CAST(strftime('%s', reservation_time) AS INTEGER) - CAST(strftime('%s', ?3) AS INTEGER)) <= 7200",
        rusqlite::params![req.table_id, req.reservation_date, req.reservation_time],
        |r| r.get(0),
    ).unwrap_or(false);
    if conflicts {
        return Err((
            axum::http::StatusCode::CONFLICT,
            Json(ErrorResponse {
                error: "Conflicto de horario: la mesa ya tiene una reserva en ese rango (±2h)"
                    .into(),
            }),
        ));
    }

    db.execute(
        "INSERT INTO reservations (id, table_id, customer_name, customer_phone, reservation_date, reservation_time, guest_count, status, notes, created_by, created_at) \
         VALUES (?1,?2,?3,?4,?5,?6,?7,'Pendiente',?8,?9,?10)",
        rusqlite::params![id, req.table_id, req.customer_name, req.customer_phone, req.reservation_date, req.reservation_time, req.guest_count, req.notes, user.user_id, now],
    ).map_err(|e| err(&e))?;

    let res = db
        .query_row(
            "SELECT r.id, r.table_id, r.customer_name, r.customer_phone, r.reservation_date, \
         r.reservation_time, r.guest_count, r.status, r.notes, r.created_by, r.created_at, \
         t.table_number, t.capacity \
         FROM reservations r LEFT JOIN tables t ON r.table_id = t.id WHERE r.id = ?1",
            [&id],
            |row| {
                Ok(Reservation {
                    id: row.get(0)?,
                    table_id: row.get(1)?,
                    customer_name: row.get(2)?,
                    customer_phone: row.get(3)?,
                    reservation_date: row.get(4)?,
                    reservation_time: row.get(5)?,
                    guest_count: row.get(6)?,
                    status: row.get(7)?,
                    notes: row.get(8)?,
                    created_by: row.get(9)?,
                    created_at: row.get(10)?,
                    table_number: row.get(11)?,
                    table_capacity: row.get(12)?,
                })
            },
        )
        .map_err(|e| err(&e))?;

    Ok(Json(json!(res)))
}

pub async fn update_reservation(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();

    if let Some(status) = body.get("status").and_then(|s| s.as_str()) {
        let valid = ["Pendiente", "Confirmada", "Cancelada", "Completada"];
        if !valid.contains(&status) {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "Estado no válido".into(),
                }),
            ));
        }

        if status == "Confirmada" {
            let existing = db.query_row(
                "SELECT table_id, reservation_date, reservation_time FROM reservations WHERE id = ?1",
                [&id], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?)),
            ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Reserva no encontrada".into() })))?;

            let (tid, date, time) = existing;
            let conflict: bool = db.query_row(
                "SELECT COUNT(*) > 0 FROM reservations \
                 WHERE table_id = ?1 AND reservation_date = ?2 AND status = 'Confirmada' AND id != ?3 \
                 AND ABS(CAST(strftime('%s', reservation_time) AS INTEGER) - CAST(strftime('%s', ?4) AS INTEGER)) <= 7200",
                rusqlite::params![tid, date, id, time],
                |r| r.get(0),
            ).unwrap_or(false);
            if conflict {
                return Err((
                    axum::http::StatusCode::CONFLICT,
                    Json(ErrorResponse {
                        error: "Conflicto: ya hay otra reserva confirmada en ese rango".into(),
                    }),
                ));
            }
        }

        db.execute(
            "UPDATE reservations SET status = ?1 WHERE id = ?2",
            [status, &id],
        )
        .map_err(|e| err(&e))?;
    }

    let res = db
        .query_row(
            "SELECT r.id, r.table_id, r.customer_name, r.customer_phone, r.reservation_date, \
         r.reservation_time, r.guest_count, r.status, r.notes, r.created_by, r.created_at, \
         t.table_number, t.capacity \
         FROM reservations r LEFT JOIN tables t ON r.table_id = t.id WHERE r.id = ?1",
            [&id],
            |row| {
                Ok(Reservation {
                    id: row.get(0)?,
                    table_id: row.get(1)?,
                    customer_name: row.get(2)?,
                    customer_phone: row.get(3)?,
                    reservation_date: row.get(4)?,
                    reservation_time: row.get(5)?,
                    guest_count: row.get(6)?,
                    status: row.get(7)?,
                    notes: row.get(8)?,
                    created_by: row.get(9)?,
                    created_at: row.get(10)?,
                    table_number: row.get(11)?,
                    table_capacity: row.get(12)?,
                })
            },
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Reserva no encontrada".into(),
                }),
            )
        })?;

    Ok(Json(json!(res)))
}

pub async fn delete_reservation(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    db.execute("DELETE FROM reservations WHERE id = ?1", [&id])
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
