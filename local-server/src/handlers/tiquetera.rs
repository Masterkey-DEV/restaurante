use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::Utc;
use serde::Deserialize;
use serde_json::json;

use crate::auth::{require_role, AuthUser};
use crate::db::Database;
use crate::models::*;
use crate::AppState;

#[derive(Deserialize)]
pub struct TiqueteraQuery {
    pub active_only: Option<bool>,
    pub page: Option<i64>,
}

pub async fn get_tiquetera_users(
    State(state): State<AppState>,
    Query(q): Query<TiqueteraQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut sql = String::from(
        "SELECT id, name, document, monthly_fee, meals_total, meals_used, meal_max_price, start_date, end_date, active, notes, created_at FROM tiquetera_users WHERE 1=1"
    );
    if q.active_only.unwrap_or(false) {
        sql.push_str(" AND active = 1");
    }
    sql.push_str(" ORDER BY name COLLATE NOCASE");

    let mut stmt = db.prepare(&sql).map_err(|e| err(&e))?;
    let users: Vec<TiqueteraUser> = stmt
        .query_map([], |row| {
            Ok(TiqueteraUser {
                id: row.get(0)?,
                name: row.get(1)?,
                document: row.get(2)?,
                monthly_fee: row.get(3)?,
                meals_total: row.get(4)?,
                meals_used: row.get(5)?,
                meal_max_price: row.get(6)?,
                start_date: row.get(7)?,
                end_date: row.get(8)?,
                active: row.get::<_, i32>(9)? != 0,
                notes: row.get(10)?,
                created_at: row.get(11)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let count = users.len();
    Ok(Json(
        json!({ "data": users, "count": count, "page": q.page }),
    ))
}

pub async fn get_tiquetera_user(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let user = db.query_row(
        "SELECT id, name, document, monthly_fee, meals_total, meals_used, meal_max_price, start_date, end_date, active, notes, created_at FROM tiquetera_users WHERE id = ?1",
        [&id], |row| Ok(TiqueteraUser {
            id: row.get(0)?,
            name: row.get(1)?,
            document: row.get(2)?,
            monthly_fee: row.get(3)?,
            meals_total: row.get(4)?,
            meals_used: row.get(5)?,
            meal_max_price: row.get(6)?,
            start_date: row.get(7)?,
            end_date: row.get(8)?,
            active: row.get::<_, i32>(9)? != 0,
            notes: row.get(10)?,
            created_at: row.get(11)?,
        })
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Usuario de tiquetera no encontrado".into() })))?;

    let mut stmt = db.prepare(
        "SELECT id, tiquetera_user_id, order_id, meal_date, created_at FROM tiquetera_usages WHERE tiquetera_user_id = ?1 ORDER BY created_at DESC"
    ).map_err(|e| err(&e))?;
    let usages: Vec<TiqueteraUsage> = stmt
        .query_map([&id], |row| {
            Ok(TiqueteraUsage {
                id: row.get(0)?,
                tiquetera_user_id: row.get(1)?,
                order_id: row.get(2)?,
                meal_date: row.get(3)?,
                created_at: row.get(4)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(Json(json!({ "user": user, "usages": usages })))
}

pub async fn create_tiquetera_user(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<CreateTiqueteraUserRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let now = Utc::now().to_rfc3339();
    let name = req.name.trim();
    if name.is_empty() {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "El nombre es obligatorio".into(),
            }),
        ));
    }

    db.execute(
        "INSERT INTO tiquetera_users (id, name, document, monthly_fee, meals_total, meals_used, meal_max_price, start_date, end_date, active, notes, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
        rusqlite::params![
            id, name, req.document,
            req.monthly_fee.unwrap_or(0.0),
            req.meals_total.unwrap_or(0),
            0,
            req.meal_max_price.unwrap_or(0.0),
            req.start_date, req.end_date,
            1, req.notes, now
        ],
    ).map_err(|e| err(&e))?;

    let created = db.query_row(
        "SELECT id, name, document, monthly_fee, meals_total, meals_used, meal_max_price, start_date, end_date, active, notes, created_at FROM tiquetera_users WHERE id = ?1",
        [&id], |row| Ok(TiqueteraUser {
            id: row.get(0)?,
            name: row.get(1)?,
            document: row.get(2)?,
            monthly_fee: row.get(3)?,
            meals_total: row.get(4)?,
            meals_used: row.get(5)?,
            meal_max_price: row.get(6)?,
            start_date: row.get(7)?,
            end_date: row.get(8)?,
            active: row.get::<_, i32>(9)? != 0,
            notes: row.get(10)?,
            created_at: row.get(11)?,
        })
    ).map_err(|e| err(&e))?;

    Ok(Json(json!(created)))
}

pub async fn update_tiquetera_user(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateTiqueteraUserRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();

    if let Some(v) = req.name {
        db.execute(
            "UPDATE tiquetera_users SET name = ?1 WHERE id = ?2",
            rusqlite::params![v.trim(), &id],
        )
        .ok();
    }
    if let Some(v) = req.document {
        db.execute(
            "UPDATE tiquetera_users SET document = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = req.monthly_fee {
        db.execute(
            "UPDATE tiquetera_users SET monthly_fee = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = req.meals_total {
        db.execute(
            "UPDATE tiquetera_users SET meals_total = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = req.meals_used {
        db.execute(
            "UPDATE tiquetera_users SET meals_used = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = req.meal_max_price {
        db.execute(
            "UPDATE tiquetera_users SET meal_max_price = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = req.start_date {
        db.execute(
            "UPDATE tiquetera_users SET start_date = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = req.end_date {
        db.execute(
            "UPDATE tiquetera_users SET end_date = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = req.active {
        db.execute(
            "UPDATE tiquetera_users SET active = ?1 WHERE id = ?2",
            rusqlite::params![if v { 1 } else { 0 }, &id],
        )
        .ok();
    }
    if let Some(v) = req.notes {
        db.execute(
            "UPDATE tiquetera_users SET notes = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }

    let updated = db.query_row(
        "SELECT id, name, document, monthly_fee, meals_total, meals_used, meal_max_price, start_date, end_date, active, notes, created_at FROM tiquetera_users WHERE id = ?1",
        [&id], |row| Ok(TiqueteraUser {
            id: row.get(0)?,
            name: row.get(1)?,
            document: row.get(2)?,
            monthly_fee: row.get(3)?,
            meals_total: row.get(4)?,
            meals_used: row.get(5)?,
            meal_max_price: row.get(6)?,
            start_date: row.get(7)?,
            end_date: row.get(8)?,
            active: row.get::<_, i32>(9)? != 0,
            notes: row.get(10)?,
            created_at: row.get(11)?,
        })
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Usuario de tiquetera no encontrado".into() })))?;

    Ok(Json(json!(updated)))
}

pub async fn delete_tiquetera_user(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    db.execute(
        "DELETE FROM tiquetera_usages WHERE tiquetera_user_id = ?1",
        [&id],
    )
    .ok();
    db.execute("DELETE FROM tiquetera_users WHERE id = ?1", [&id])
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
