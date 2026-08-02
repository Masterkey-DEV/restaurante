use restopro_local_server::{db::Database, handlers::backup, paths, router, AppState};
use std::sync::Arc;

/// Recover stale state after a crash/power outage.
/// - Finalize orders that were in non-terminal states (not FINALIZADO/CANCELADO/REEMBOLSADO)
/// - Free tables that have no active orders
/// - Log if any cash register is stale (>24h open)
fn recover_stale_state(db: &Database) {
    let conn = db.conn.lock().unwrap();

    // Finalize non-terminal orders from previous days (they can't be recovered).
    // This runs before any server-side status transition logic.
    let finalized = conn.execute(
        "UPDATE orders SET status = 'FINALIZADO' \
         WHERE status NOT IN ('FINALIZADO','CANCELADO','REEMBOLSADO')",
        [],
    ).unwrap_or(0);
    if finalized > 0 {
        println!("[Recovery] Finalizadas {} órdenes activas de sesión anterior", finalized);
    }

    // Free tables that no longer have any active (non-terminal) order
    let freed = conn.execute(
        "UPDATE tables SET status = 'libre' \
         WHERE status != 'libre' AND status != 'fuera_servicio' \
         AND id NOT IN ( \
           SELECT DISTINCT ot.table_id FROM orders o \
           JOIN order_tables ot ON o.id = ot.order_id \
           WHERE o.status NOT IN ('FINALIZADO','CANCELADO','REEMBOLSADO') \
           AND ot.table_id IS NOT NULL \
         )",
        [],
    ).unwrap_or(0);
    if freed > 0 {
        println!("[Recovery] Liberadas {} mesas", freed);
    }

    // Log stale open registers (informational only)
    let stale: i64 = conn.query_row(
        "SELECT COUNT(*) FROM cash_registers WHERE status = 'abierta' AND opened_at < ?1",
        [&(chrono::Utc::now() - chrono::Duration::hours(24)).to_rfc3339()],
        |r| r.get(0),
    ).unwrap_or(0);
    if stale > 0 {
        println!("[Recovery] ADVERTENCIA: {} caja(s) abierta(s) desde hace más de 24h", stale);
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    // Resolve stable data directory and environment variables.
    let data_dir = paths::data_dir();
    std::env::set_var("RESTOPRO_DATA_DIR", &data_dir);

    if std::env::var("UPLOAD_DIR").is_err() {
        std::env::set_var(
            "UPLOAD_DIR",
            paths::uploads_dir().to_string_lossy().as_ref(),
        );
    }

    let db_path = std::env::args()
        .nth(1)
        .map(std::path::PathBuf::from)
        .unwrap_or_else(paths::db_path)
        .to_string_lossy()
        .to_string();

    let port: u16 = std::env::var("LOCAL_SERVER_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(3001);

    let database = Database::new(&db_path)?;

    // Recover stale state from previous session (power outage, crash, etc.)
    recover_stale_state(&database);

    let (ws_tx, _) = tokio::sync::broadcast::channel::<String>(100);

    let state = AppState {
        db: Arc::new(database),
        ws_tx,
    };

    let app = router::create_router(state.clone());

    // Hourly automatic backup.
    let state_for_backup = state.clone();
    tokio::spawn(async move {
        backup::spawn_backup_scheduler(state_for_backup, 1).await;
    });

    let addr = format!("0.0.0.0:{}", port);
    println!("[LocalServer] Iniciando en http://{}", addr);
    println!("[LocalServer] DB: {}", db_path);

    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
