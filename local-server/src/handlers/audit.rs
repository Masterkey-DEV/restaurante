use axum::{
    extract::{Query, State},
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::auth::{require_role, AuthUser};
use crate::db::Database;
use crate::models::*;
use crate::AppState;

#[derive(Deserialize)]
pub struct AuditQuery {
    pub page: Option<i64>,
    #[serde(rename = "pageSize")]
    pub page_size: Option<i64>,
    pub entity: Option<String>,
    pub user_id: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
}

pub fn log_audit(
    db: &rusqlite::Connection,
    user_id: Option<&str>,
    action: &str,
    entity: &str,
    entity_id: Option<&str>,
    old_values: Option<&str>,
    new_values: Option<&str>,
) {
    let id = Database::generate_id();
    let now = chrono::Utc::now().to_rfc3339();
    let _ = db.execute(
        "INSERT INTO audit_logs (id, user_id, action, entity, entity_id, old_values, new_values, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
        rusqlite::params![id, user_id, action, entity, entity_id, old_values, new_values, now],
    );
}

pub async fn get_audit_logs(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<AuditQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();

    let page = q.page.unwrap_or(1);
    let page_size = q.page_size.unwrap_or(50);
    let offset = (page - 1) * page_size;

    let mut where_clauses: Vec<&str> = Vec::new();
    let mut params: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();

    if q.entity.is_some() {
        where_clauses.push("entity = ?");
    }
    if q.user_id.is_some() {
        where_clauses.push("user_id = ?");
    }
    if q.from.is_some() {
        where_clauses.push("created_at >= ?");
    }
    if q.to.is_some() {
        where_clauses.push("created_at <= ?");
    }

    let mut sql = String::from("SELECT id, user_id, action, entity, entity_id, old_values, new_values, created_at FROM audit_logs");
    if !where_clauses.is_empty() {
        sql.push_str(" WHERE ");
        sql.push_str(&where_clauses.join(" AND "));
    }

    if let Some(ref e) = q.entity {
        params.push(Box::new(e.clone()));
    }
    if let Some(ref u) = q.user_id {
        params.push(Box::new(u.clone()));
    }
    if let Some(ref f) = q.from {
        params.push(Box::new(f.clone()));
    }
    if let Some(ref t) = q.to {
        params.push(Box::new(t.clone()));
    }

    let param_refs: Vec<&dyn rusqlite::ToSql> = params.iter().map(|p| p.as_ref()).collect();

    let count_sql = format!(
        "SELECT COUNT(*) FROM audit_logs{}",
        if where_clauses.is_empty() {
            "".into()
        } else {
            format!(" WHERE {}", where_clauses.join(" AND "))
        }
    );
    let count: i64 = db
        .query_row(&count_sql, param_refs.as_slice(), |r| r.get(0))
        .unwrap_or(0);

    sql.push_str(&format!(
        " ORDER BY created_at DESC LIMIT {} OFFSET {}",
        page_size, offset
    ));

    let mut stmt = db.prepare(&sql).map_err(|e| err(&e))?;
    let logs: Vec<AuditLog> = stmt
        .query_map(param_refs.as_slice(), |row| {
            Ok(AuditLog {
                id: row.get(0)?,
                user_id: row.get(1)?,
                action: row.get(2)?,
                entity: row.get(3)?,
                entity_id: row.get(4)?,
                old_values: row.get(5)?,
                new_values: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(Json(
        json!({ "data": logs, "count": count, "page": page, "pageSize": page_size }),
    ))
}

fn err(e: &rusqlite::Error) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (
        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
        Json(ErrorResponse {
            error: e.to_string(),
        }),
    )
}
