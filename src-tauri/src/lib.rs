use std::sync::Arc;
use restopro_local_server::{AppState, db::Database, router};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|_app| {
            // Spawn the local Rust server (Axum + SQLite) in the background.
            // The webview frontend talks to http://localhost:3001/api as usual,
            // and other devices on the network can still connect to this PC on port 3001.
            tauri::async_runtime::spawn(async move {
                let db_path = std::env::var("DB_PATH").unwrap_or_else(|_| "restopro.db".to_string());
                let port: u16 = std::env::var("LOCAL_SERVER_PORT")
                    .ok()
                    .and_then(|p| p.parse().ok())
                    .unwrap_or(3001);

                let database = match Database::new(&db_path) {
                    Ok(db) => db,
                    Err(e) => {
                        eprintln!("[Tauri] Failed to open database at {}: {}", db_path, e);
                        std::process::exit(1);
                    }
                };

                let (ws_tx, _) = tokio::sync::broadcast::channel::<String>(100);
                let state = AppState {
                    db: Arc::new(database),
                    ws_tx,
                };
                let app = router::create_router(state);

                let addr = format!("0.0.0.0:{}", port);
                println!("[LocalServer] Iniciando en http://{}", addr);
                println!("[LocalServer] DB: {}", db_path);

                let listener = tokio::net::TcpListener::bind(&addr).await.expect("Failed to bind server port");
                if let Err(e) = axum::serve(listener, app).await {
                    eprintln!("[LocalServer] Server error: {}", e);
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
