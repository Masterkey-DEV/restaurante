use axum::{extract::State, Json};
use serde_json::json;

use crate::auth::{require_role, AuthUser};
use crate::models::*;
use crate::AppState;

pub async fn migrate_recalc(
    State(_state): State<AppState>,
    user: AuthUser,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    // SQLite local server doesn't use Postgres-specific functions.
    // Recalculation logic is built-in to the handlers (recalc_register).
    // This endpoint exists for API parity.
    Ok(Json(
        json!({ "success": true, "message": "Funciones de recálculo ya disponibles en modo local (nativo en handlers Rust)" }),
    ))
}
