use std::sync::Arc;
use restopro_local_server::{AppState, db::Database, router};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let db_path = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "restopro.db".to_string());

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

    let app = router::create_router(state);

    let addr = format!("0.0.0.0:{}", port);
    println!("[LocalServer] Iniciando en http://{}", addr);
    println!("[LocalServer] DB: {}", db_path);

    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
