use axum::{extract::{State, Query}, Json};
use serde::Deserialize;
use serde_json::json;

use crate::auth::{AuthUser, require_role};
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

    let mut sql = String::from(
        "SELECT id, user_id, action, entity, entity_id, old_values, new_values, created_at FROM audit_logs WHERE 1=1"
    );
    if let Some(ref e) = q.entity { sql.push_str(&format!(" AND entity = '{}'", e)); }
    if let Some(ref u) = q.user_id { sql.push_str(&format!(" AND user_id = '{}'", u)); }
    if let Some(ref f) = q.from { sql.push_str(&format!(" AND created_at >= '{}'", f)); }
    if let Some(ref t) = q.to { sql.push_str(&format!(" AND created_at <= '{}'", t)); }

    let count: i64 = db.query_row(
        &format!("SELECT COUNT(*) FROM ({})", sql.replace("SELECT id, user_id, action, entity, entity_id, old_values, new_values, created_at", "SELECT id")),
        [], |r| r.get(0),
    ).unwrap_or(0);

    sql.push_str(&format!(" ORDER BY created_at DESC LIMIT {} OFFSET {}", page_size, offset));

    let mut stmt = db.prepare(&sql).map_err(|e| err(&e))?;
    let logs: Vec<AuditLog> = stmt.query_map([], |row| Ok(AuditLog {
        id: row.get(0)?, user_id: row.get(1)?, action: row.get(2)?, entity: row.get(3)?,
        entity_id: row.get(4)?, old_values: row.get(5)?, new_values: row.get(6)?, created_at: row.get(7)?,
    })).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();

    Ok(Json(json!({ "data": logs, "count": count, "page": page, "pageSize": page_size })))
}

fn err(e: &rusqlite::Error) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (axum::http::StatusCode::INTERNAL_SERVER_ERROR, Json(ErrorResponse { error: e.to_string() }))
}
