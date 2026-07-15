use axum::{
    extract::{Path, State},
    Json,
};
use serde_json::json;

use crate::auth::AuthUser;
use crate::db::Database;
use crate::models::*;
use crate::AppState;

pub async fn get_notifications(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db
        .prepare(
            "SELECT id, type, message, read, reference_id, reference_type, user_id, created_at \
         FROM notifications ORDER BY created_at DESC LIMIT 50",
        )
        .map_err(|e| err(&e))?;
    let notifications: Vec<Notification> = stmt
        .query_map([], |row| {
            Ok(Notification {
                id: row.get(0)?,
                notification_type: row.get(1)?,
                message: row.get(2)?,
                read: row.get::<_, i32>(3)? != 0,
                reference_id: row.get(4)?,
                reference_type: row.get(5)?,
                user_id: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(Json(json!(notifications)))
}

pub async fn get_unread_notifications(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db
        .prepare(
            "SELECT id, type, message, read, reference_id, reference_type, user_id, created_at \
         FROM notifications WHERE read = 0 ORDER BY created_at DESC LIMIT 50",
        )
        .map_err(|e| err(&e))?;
    let notifications: Vec<Notification> = stmt
        .query_map([], |row| {
            Ok(Notification {
                id: row.get(0)?,
                notification_type: row.get(1)?,
                message: row.get(2)?,
                read: row.get::<_, i32>(3)? != 0,
                reference_id: row.get(4)?,
                reference_type: row.get(5)?,
                user_id: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let count = notifications.len();
    Ok(Json(json!({ "data": notifications, "count": count })))
}

pub async fn mark_notification_read(
    State(state): State<AppState>,
    _user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    db.execute("UPDATE notifications SET read = 1 WHERE id = ?1", [&id])
        .map_err(|e| err(&e))?;
    Ok(Json(json!({ "success": true })))
}

pub async fn mark_all_read(
    State(state): State<AppState>,
    _user: AuthUser,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    db.execute("UPDATE notifications SET read = 1 WHERE read = 0", [])
        .map_err(|e| err(&e))?;
    Ok(Json(json!({ "success": true })))
}

pub fn create_notification(
    db: &rusqlite::Connection,
    notif_type: &str,
    message: &str,
    ref_id: Option<&str>,
    ref_type: Option<&str>,
) {
    let id = Database::generate_id();
    let now = Database::now();
    db.execute(
        "INSERT INTO notifications (id, type, message, read, reference_id, reference_type, created_at) VALUES (?1,?2,?3,0,?4,?5,?6)",
        rusqlite::params![id, notif_type, message, ref_id, ref_type, now],
    ).ok();
}

fn err(e: &rusqlite::Error) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (
        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
        Json(ErrorResponse {
            error: e.to_string(),
        }),
    )
}
