use axum::{extract::State, Json};
use chrono::Local;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use crate::paths::{backups_dir, ensure_dir};
use crate::AppState;

/// Creates a hot backup of the SQLite database using `VACUUM INTO`.
/// The backup is stored in `<data_dir>/backups/restopro_YYYY-MM-DD_HH-MM-SS.db`.
pub fn backup_now(state: &AppState) -> Result<PathBuf, String> {
    let backup_dir = backups_dir();
    ensure_dir(&backup_dir);

    let timestamp = Local::now().format("%Y-%m-%d_%H-%M-%S").to_string();
    let backup_path = backup_dir.join(format!("restopro_{}.db", timestamp));

    let conn = state
        .db
        .conn
        .lock()
        .map_err(|e| format!("DB lock poisoned: {}", e))?;
    conn.execute("VACUUM INTO ?1", [&backup_path.to_string_lossy()])
        .map_err(|e| format!("SQLite backup failed: {}", e))?;

    Ok(backup_path)
}

/// Axum handler for the `/api/backup` endpoint.
pub async fn create_backup(State(state): State<AppState>) -> Json<Value> {
    let state = state.clone();
    match tokio::task::spawn_blocking(move || backup_now(&state)).await {
        Ok(Ok(path)) => Json(json!({
            "success": true,
            "path": path.to_string_lossy(),
            "error": null
        })),
        Ok(Err(e)) => Json(json!({
            "success": false,
            "path": null,
            "error": e
        })),
        Err(e) => Json(json!({
            "success": false,
            "path": null,
            "error": format!("Backup task failed: {}", e)
        })),
    }
}

/// Spawns a background task that creates a backup every `interval_hours`.
pub async fn spawn_backup_scheduler(state: AppState, interval_hours: u64) {
    let interval = Duration::from_secs(interval_hours * 3600);
    let state = std::sync::Arc::new(state);

    loop {
        tokio::time::sleep(interval).await;
        let state = Arc::clone(&state);
        let result = tokio::task::spawn_blocking(move || backup_now(&state)).await;
        match result {
            Ok(Ok(path)) => println!("[Backup] Respaldo automático creado: {}", path.display()),
            Ok(Err(e)) => eprintln!("[Backup] Error en respaldo automático: {}", e),
            Err(e) => eprintln!("[Backup] Tarea fallida: {}", e),
        }
    }
}
