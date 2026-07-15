use restopro_local_server::{db::Database, handlers::backup, paths, router, AppState};
use std::sync::Arc;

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
