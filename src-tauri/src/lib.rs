use std::sync::Arc;
use restopro_local_server::{AppState, db::Database, handlers::backup, paths, router};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

mod print;

#[tauri::command]
fn save_excel_file(app: tauri::AppHandle, file_bytes: Vec<u8>, suggested_name: String) -> Result<String, String> {
    let path = app
        .dialog()
        .file()
        .add_filter("Excel", &["xlsx"])
        .set_file_name(&suggested_name)
        .blocking_save_file();
    match path {
        Some(p) => {
            std::fs::write(p.as_path().unwrap(), &file_bytes).map_err(|e| e.to_string())?;
            Ok(p.to_string())
        }
        None => Err("Guardado cancelado".to_string()),
    }
}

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
fn get_kitchen_printer(app: tauri::AppHandle) -> Result<Option<print::PrinterConfig>, String> {
    print::read_kitchen_config(&app)
}

#[tauri::command]
fn set_kitchen_printer(app: tauri::AppHandle, config: print::PrinterConfig) -> Result<(), String> {
    print::save_kitchen_config(&app, &config)
}

#[tauri::command]
fn test_kitchen_printer(config: print::PrinterConfig) -> Result<print::PrintResult, String> {
    print::test_printer_config(&config)
}

#[tauri::command]
fn print_invoice(app: tauri::AppHandle, payload: print::PrintPayload) -> Result<print::PrintResult, String> {
    print::print_invoice(&app, payload)
}

fn read_kitchen_printer_from_db(state: &AppState) -> Result<Option<print::PrinterConfig>, String> {
    let conn = state.db.conn.lock().map_err(|e| format!("DB lock error: {}", e))?;
    let (ip, port): (Option<String>, Option<i32>) = conn
        .query_row("SELECT kitchen_printer_ip, kitchen_printer_port FROM config LIMIT 1", [], |row| {
            Ok((row.get(0)?, row.get(1)?))
        })
        .map_err(|e| e.to_string())?;
    match (ip, port) {
        (Some(ip), port) if !ip.trim().is_empty() => {
            let port = port.unwrap_or(9100) as u16;
            Ok(Some(print::PrinterConfig::Tcp { ip: ip.trim().to_string(), port }))
        }
        _ => Ok(None),
    }
}

fn sync_kitchen_printer_from_state(app: &tauri::AppHandle, state: &AppState) -> Result<(), String> {
    let config = read_kitchen_printer_from_db(state)?;
    if let Some(cfg) = config {
        print::save_kitchen_config(app, &cfg)?;
    }
    Ok(())
}

#[tauri::command]
fn sync_kitchen_printer_from_db(app: tauri::AppHandle, state: tauri::State<'_, AppState>) -> Result<(), String> {
    sync_kitchen_printer_from_state(&app, &state)
}

#[tauri::command]
fn print_kitchen_order(app: tauri::AppHandle, state: tauri::State<'_, AppState>, payload: print::KitchenPrintPayload) -> Result<print::PrintResult, String> {
    let config = match print::read_kitchen_config(&app)? {
        Some(c) => c,
        None => read_kitchen_printer_from_db(&state)?.ok_or("No hay impresora de cocina configurada.")?,
    };
    let data = print::build_escpos_kitchen(&payload);
    print::dispatch_print(&config, &data)
}

#[tauri::command]
fn check_kitchen_printer_status(app: tauri::AppHandle, state: tauri::State<'_, AppState>) -> Result<Option<String>, String> {
    let config = match print::read_kitchen_config(&app)? {
        Some(c) => c,
        None => read_kitchen_printer_from_db(&state)?.ok_or("No hay impresora de cocina configurada.")?,
    };
    match config {
        print::PrinterConfig::Tcp { ip, port } => print::check_printer_paper_tcp(&ip, port),
        print::PrinterConfig::Usb { .. } => Ok(None),
    }
}

#[tauri::command]
fn print_test_page(app: tauri::AppHandle, printer_name: Option<String>) -> Result<print::PrintResult, String> {
    print::print_test_page(&app, printer_name)
}

#[tauri::command]
fn print_daily_report(app: tauri::AppHandle, payload: print::DailyReportPayload) -> Result<print::PrintResult, String> {
    eprintln!("[print_daily_report] payload: date={} total={} count={} avg_ticket={} cashiers_len={} top_products_len={} business_name={} nit={}",
        payload.date, payload.total, payload.count, payload.avg_ticket, payload.cashiers.len(), payload.top_products.len(), payload.business_name, payload.nit);
    eprintln!("[print_daily_report] payments: cash={} transfer={} card={} other={} tiquetera={}",
        payload.payment_breakdown.cash, payload.payment_breakdown.transfer, payload.payment_breakdown.card, payload.payment_breakdown.other, payload.payment_breakdown.tiquetera);
    for c in &payload.cashiers {
        eprintln!("[print_daily_report] cashier: name={} total={} count={} opening={:?}", c.name, c.total, c.count, c.opening_amount);
    }
    eprintln!("[print_daily_report] opening_total={}", payload.opening_amount);
    for p in &payload.top_products {
        eprintln!("[print_daily_report] product: name={} quantity={}", p.name, p.quantity);
    }
    let printer = print::read_default(&app)?.ok_or("No hay impresora configurada. Seleccioná una primero.")?;
    let data = print::build_report_escpos(&payload);
    eprintln!("[print_daily_report] ESC/POS buffer size: {} bytes", data.len());
    print::print_raw(&printer, &data)
}

#[tauri::command]
fn print_test_report(app: tauri::AppHandle) -> Result<print::PrintResult, String> {
    let printer = print::read_default(&app)?.ok_or("No hay impresora configurada. Seleccioná una primero.")?;
    let data = print::build_test_report_escpos();
    eprintln!("[print_test_report] ESC/POS buffer size: {} bytes", data.len());
    print::print_raw(&printer, &data)
}

/// Ensures a stable JWT secret for this installation.
/// It is saved to `<data_dir>/.jwt_secret` so tokens remain valid across restarts.
fn ensure_jwt_secret(data_dir: &std::path::Path) {
    use std::io::Write;

    if std::env::var("JWT_SECRET").is_ok() {
        return;
    }

    let secret_path = data_dir.join(".jwt_secret");
    if let Ok(secret) = std::fs::read_to_string(&secret_path) {
        if !secret.trim().is_empty() {
            std::env::set_var("JWT_SECRET", secret.trim());
            return;
        }
    }

    let secret = uuid::Uuid::new_v4().to_string();
    if let Ok(mut f) = std::fs::File::create(&secret_path) {
        let _ = writeln!(f, "{}", secret);
    }
    std::env::set_var("JWT_SECRET", secret);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            // If the app is already running, show the main window.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            get_printers,
            get_default_printer,
            set_default_printer,
            get_kitchen_printer,
            set_kitchen_printer,
            test_kitchen_printer,
            sync_kitchen_printer_from_db,
            check_kitchen_printer_status,
            print_invoice,
            print_kitchen_order,
            print_test_page,
            print_daily_report,
            print_test_report,
            save_excel_file
        ])
        .setup(|app| {
            // 1. Resolve and create a stable data directory (C:\RestoProData by default).
            let data_dir = paths::data_dir();
            std::env::set_var("RESTOPRO_DATA_DIR", &data_dir);

            let db_path = paths::db_path();
            let upload_dir = paths::uploads_dir();
            std::env::set_var("DB_PATH", &db_path);
            std::env::set_var("UPLOAD_DIR", &upload_dir);

            ensure_jwt_secret(&data_dir);

            // 2. Open the database and build the shared app state.
            let database = match Database::new(&db_path.to_string_lossy()) {
                Ok(db) => db,
                Err(e) => {
                    eprintln!("[Tauri] Failed to open database at {}: {}", db_path.display(), e);
                    std::process::exit(1);
                }
            };

            let (ws_tx, _) = tokio::sync::broadcast::channel::<String>(100);
            let state = AppState {
                db: Arc::new(database),
                ws_tx,
            };

            // Keep state accessible to Tauri commands/menu events (for backups).
            app.manage(state.clone());

            // 2a. Sync kitchen printer config from DB to Tauri local config file.
            if let Err(e) = sync_kitchen_printer_from_state(app.handle(), &state) {
                eprintln!("[Tauri] Failed to sync kitchen printer from DB: {}", e);
            }

            // 3. Spawn the local Axum/SQLite server.
            let port: u16 = std::env::var("LOCAL_SERVER_PORT")
                .ok()
                .and_then(|p| p.parse().ok())
                .unwrap_or(3001);

            let state_for_server = state.clone();
            tauri::async_runtime::spawn(async move {
                let app = router::create_router(state_for_server);

                let addr = format!("0.0.0.0:{}", port);
                println!("[LocalServer] Iniciando en http://{}", addr);
                println!("[LocalServer] DB: {}", db_path.display());
                println!("[LocalServer] Uploads: {}", upload_dir.display());

                let listener = tokio::net::TcpListener::bind(&addr)
                    .await
                    .expect("Failed to bind server port");
                if let Err(e) = axum::serve(listener, app).await {
                    eprintln!("[LocalServer] Server error: {}", e);
                }
            });

            // 4. Hourly automatic backup.
            let state_for_backup = state.clone();
            tauri::async_runtime::spawn(async move {
                backup::spawn_backup_scheduler(state_for_backup, 1).await;
            });

            // 5. System tray with open / backup now / quit.
            let tray_menu = tauri::menu::MenuBuilder::new(app.handle())
                .text("open", "Abrir RestoPro")
                .text("backup", "Respaldar ahora")
                .separator()
                .text("quit", "Salir")
                .build()?;

            let _tray = tauri::tray::TrayIconBuilder::new()
                .tooltip("RestoPro POS")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    "backup" => {
                        let state: AppState = (*app.state::<AppState>()).clone();
                        tauri::async_runtime::spawn(async move {
                            match tokio::task::spawn_blocking(move || backup::backup_now(&state)).await {
                                Ok(Ok(path)) => println!("[Tray] Backup creado: {}", path.display()),
                                Ok(Err(e)) => eprintln!("[Tray] Error en backup: {}", e),
                                Err(e) => eprintln!("[Tray] Tarea de backup fallida: {}", e),
                            }
                        });
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: tauri::tray::MouseButton::Left,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::WindowEvent {
            event: tauri::WindowEvent::CloseRequested { api, .. },
            ..
        } = event
        {
            // Hide the window instead of exiting; the server keeps running in the tray.
            api.prevent_close();
            if let Some(window) = app_handle.get_webview_window("main") {
                let _ = window.hide();
            }
        }
    });
}
