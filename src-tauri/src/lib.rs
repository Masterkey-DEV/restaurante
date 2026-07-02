use std::sync::Arc;
use restopro_local_server::{AppState, db::Database, router};

mod print;

#[tauri::command]
fn get_printers() -> Result<Vec<String>, String> {
    print::list_printers()
}

#[tauri::command]
fn get_default_printer(app: tauri::AppHandle) -> Result<Option<String>, String> {
    print::read_default(&app)
}

#[tauri::command]
fn set_default_printer(app: tauri::AppHandle, name: String) -> Result<(), String> {
    print::save_default(&app, &name)
}

#[tauri::command]
fn get_kitchen_printer(app: tauri::AppHandle) -> Result<Option<String>, String> {
    print::read_kitchen(&app)
}

#[tauri::command]
fn set_kitchen_printer(app: tauri::AppHandle, name: String) -> Result<(), String> {
    print::save_kitchen(&app, &name)
}

#[tauri::command]
fn print_invoice(app: tauri::AppHandle, payload: print::PrintPayload) -> Result<print::PrintResult, String> {
    print::print_invoice(&app, payload)
}

#[tauri::command]
fn print_kitchen_order(app: tauri::AppHandle, payload: print::KitchenPrintPayload) -> Result<print::PrintResult, String> {
    print::print_kitchen_order(&app, payload)
}

#[tauri::command]
fn print_test_page(app: tauri::AppHandle, printer_name: Option<String>) -> Result<print::PrintResult, String> {
    print::print_test_page(&app, printer_name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|_app, _argv, _cwd| {}))
        .invoke_handler(tauri::generate_handler![
            get_printers,
            get_default_printer,
            set_default_printer,
            get_kitchen_printer,
            set_kitchen_printer,
            print_invoice,
            print_kitchen_order,
            print_test_page
        ])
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
