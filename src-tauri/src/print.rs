use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use image::{DynamicImage, GrayImage, Luma};

fn default_payment_type() -> String { "Efectivo".into() }

#[derive(Deserialize, Clone, Debug)]
pub struct PrintPayment {
    #[serde(default = "default_payment_type")]
    pub r#type: String,
    #[serde(default = "default_zero_f64")]
    pub amount: f64,
    #[serde(default = "default_empty_string")]
    pub reference: String,
}

fn default_empty_string() -> String { "".into() }
fn default_product() -> String { "Producto".into() }
fn default_one() -> i32 { 1 }
fn default_zero_f64() -> f64 { 0.0 }
fn default_true() -> bool { true }

#[derive(Deserialize, Clone, Debug)]
pub struct PrintItem {
    #[serde(default = "default_product")]
    pub description: String,
    #[serde(default = "default_one")]
    pub quantity: i32,
    #[serde(default = "default_zero_f64")]
    pub subtotal: f64,
}

fn default_empty_items() -> Vec<PrintItem> { vec![] }
fn default_empty_kitchen_items() -> Vec<KitchenItem> { vec![] }
fn default_empty_payments() -> Vec<PrintPayment> { vec![] }
fn default_width() -> Option<u8> { Some(48) }

#[derive(Deserialize, Clone, Debug)]
pub struct PrintPayload {
    pub business_name: String,
    pub nit: String,
    pub address: String,
    pub phone: String,
    pub invoice_number: String,
    pub created_at: String,
    pub table_number: Option<i32>,
    pub customer_name: Option<String>,
    pub customer_document_number: Option<String>,
    #[serde(default = "default_empty_items")]
    pub items: Vec<PrintItem>,
    #[serde(default = "default_zero_f64")]
    pub subtotal: f64,
    #[serde(default = "default_zero_f64")]
    pub iva: f64,
    #[serde(default = "default_zero_f64")]
    pub discount: f64,
    #[serde(default = "default_zero_f64")]
    pub delivery_fee: f64,
    #[serde(default = "default_zero_f64")]
    pub container_fee: f64,
    #[serde(default = "default_zero_f64")]
    pub total: f64,
    #[serde(default = "default_empty_payments")]
    pub payments: Vec<PrintPayment>,
    #[serde(default = "default_zero_f64")]
    pub change: f64,
    #[serde(default = "default_true")]
    pub open_drawer: bool,
    #[serde(default = "default_width")]
    pub width_chars: Option<u8>,
}

const CONFIG_FILE: &str = "printer-config.json";

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| {
            let msg = format!("No se pudo obtener config dir: {e}");
            eprintln!("[print] {}", msg);
            msg
        })?;
    std::fs::create_dir_all(&dir).map_err(|e| {
        let msg = format!("No se pudo crear config dir: {e}");
        eprintln!("[print] {}", msg);
        msg
    })?;
    let path = dir.join(CONFIG_FILE);
    eprintln!("[print] config_path = {}", path.display());
    Ok(path)
}

fn read_printer(app: &AppHandle, key: &str) -> Result<Option<String>, String> {
    let path = config_path(app)?;
    if !path.exists() {
        return Ok(None);
    }
    let contents = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let cfg: serde_json::Value = serde_json::from_str(&contents).unwrap_or_default();
    match cfg.get(key).and_then(|v| v.as_str()) {
        Some(s) if !s.is_empty() => Ok(Some(s.to_string())),
        _ => Ok(None),
    }
}

fn write_config_atomic(path: &std::path::Path, cfg: &serde_json::Value) -> Result<(), String> {
    let contents = serde_json::to_string_pretty(cfg).map_err(|e| {
        let msg = format!("No se pudo serializar config: {e}");
        eprintln!("[print] {}", msg);
        msg
    })?;
    let temp_path = path.with_extension("tmp");
    std::fs::write(&temp_path, contents).map_err(|e| {
        let msg = format!("No se pudo escribir config temporal: {e}");
        eprintln!("[print] {}", msg);
        msg
    })?;
    std::fs::rename(&temp_path, path).map_err(|e| {
        let msg = format!("No se pudo guardar la config: {e}");
        eprintln!("[print] {}", msg);
        msg
    })
}

fn save_printer(app: &AppHandle, key: &str, name: &str) -> Result<(), String> {
    let path = config_path(app)?;
    let mut cfg: serde_json::Value = if path.exists() {
        std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    } else {
        serde_json::json!({})
    };
    cfg[key] = serde_json::Value::String(name.to_string());
    write_config_atomic(&path, &cfg)
}

pub fn read_default(app: &AppHandle) -> Result<Option<String>, String> {
    read_printer(app, "default_printer")
}

pub fn save_default(app: &AppHandle, name: &str) -> Result<(), String> {
    save_printer(app, "default_printer", name)
}

fn read_printer_config(app: &AppHandle, key: &str) -> Result<Option<PrinterConfig>, String> {
    let path = config_path(app)?;
    if !path.exists() {
        return Ok(None);
    }
    let contents = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let cfg: serde_json::Value = serde_json::from_str(&contents).unwrap_or_default();
    if let Some(v) = cfg.get(key) {
        // Legacy string config -> USB
        if let Some(s) = v.as_str() {
            if !s.is_empty() {
                return Ok(Some(PrinterConfig::Usb { name: s.to_string() }));
            }
        } else {
            return serde_json::from_value(v.clone()).map_err(|e| e.to_string());
        }
    }
    Ok(None)
}

fn save_printer_config(app: &AppHandle, key: &str, config: &PrinterConfig) -> Result<(), String> {
    let path = config_path(app)?;
    let mut cfg: serde_json::Value = if path.exists() {
        std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    } else {
        serde_json::json!({})
    };
    cfg[key] = serde_json::to_value(config).map_err(|e| e.to_string())?;
    write_config_atomic(&path, &cfg)
}

pub fn read_kitchen_config(app: &AppHandle) -> Result<Option<PrinterConfig>, String> {
    read_printer_config(app, "kitchen_printer")
}

pub fn save_kitchen_config(app: &AppHandle, config: &PrinterConfig) -> Result<(), String> {
    save_printer_config(app, "kitchen_printer", config)
}

#[derive(Serialize, Clone, Debug)]
pub struct PrintResult {
    pub success: bool,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub paper: Option<String>,
}

impl PrintResult {
    pub fn ok(message: impl Into<String>) -> Self {
        Self { success: true, message: message.into(), paper: None }
    }

    pub fn ok_with_paper(message: impl Into<String>, paper: impl Into<String>) -> Self {
        Self { success: true, message: message.into(), paper: Some(paper.into()) }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum PrinterConfig {
    Usb { name: String },
    Tcp { ip: String, port: u16 },
}

#[cfg(windows)]
pub fn list_printers() -> Result<Vec<String>, String> {
    use windows::Win32::Graphics::Printing::{EnumPrintersW, PRINTER_ENUM_LOCAL, PRINTER_INFO_2W};

    unsafe {
        let mut needed: u32 = 0;
        let mut returned: u32 = 0;

        let _ = EnumPrintersW(PRINTER_ENUM_LOCAL, None, 2, Some(&mut []), &mut needed, &mut returned);

        if needed == 0 {
            return Ok(vec![]);
        }

        let mut buffer: Vec<u8> = vec![0; needed as usize];
        let res = EnumPrintersW(
            PRINTER_ENUM_LOCAL,
            None,
            2,
            Some(&mut buffer),
            &mut needed,
            &mut returned,
        );

        if res.is_err() {
            return Err("No se pudieron listar las impresoras".into());
        }

        let printers = std::slice::from_raw_parts(buffer.as_ptr() as *const PRINTER_INFO_2W, returned as usize);
        let mut names = Vec::new();
        for p in printers {
            let name = pwstr_to_string(p.pPrinterName)?;
            if !name.is_empty() {
                names.push(name);
            }
        }
        Ok(names)
    }
}

#[cfg(windows)]
fn pwstr_to_string(pwstr: windows::core::PWSTR) -> Result<String, String> {
    if pwstr.0.is_null() {
        return Ok(String::new());
    }
    let wide: &[u16] = unsafe {
        let mut len = 0;
        while *pwstr.0.add(len) != 0 {
            len += 1;
        }
        std::slice::from_raw_parts(pwstr.0, len)
    };
    String::from_utf16(wide).map_err(|e| e.to_string())
}

#[cfg(not(windows))]
pub fn list_printers() -> Result<Vec<String>, String> {
    Ok(vec![])
}

// --- Printer status helpers ---

#[cfg(windows)]
fn status_message(status: u32) -> Option<String> {
    const PRINTER_STATUS_ERROR: u32 = 0x00000002;
    const PRINTER_STATUS_PAPER_JAM: u32 = 0x00000008;
    const PRINTER_STATUS_PAPER_OUT: u32 = 0x00000010;
    const PRINTER_STATUS_PAPER_PROBLEM: u32 = 0x00000040;
    const PRINTER_STATUS_OFFLINE: u32 = 0x00000080;
    const PRINTER_STATUS_DOOR_OPEN: u32 = 0x00400000;

    if status & PRINTER_STATUS_PAPER_JAM != 0 {
        return Some("La impresora tiene un atasco de papel.".into());
    }
    if status & PRINTER_STATUS_PAPER_OUT != 0 {
        return Some("La impresora no tiene papel. Cargá papel térmico y reintentá.".into());
    }
    if status & PRINTER_STATUS_PAPER_PROBLEM != 0 {
        return Some("La impresora reporta un problema con el papel.".into());
    }
    if status & PRINTER_STATUS_DOOR_OPEN != 0 {
        return Some("La tapa de la impresora está abierta. Cerrala y reintentá.".into());
    }
    if status & PRINTER_STATUS_OFFLINE != 0 {
        return Some("La impresora está apagada o desconectada.".into());
    }
    if status & PRINTER_STATUS_ERROR != 0 {
        return Some("La impresora reporta un error general. Revisá el estado.".into());
    }
    None
}

#[cfg(windows)]
fn check_printer_status(printer_name: &str) -> Result<Option<String>, String> {
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Graphics::Printing::{ClosePrinter, GetPrinterW, OpenPrinterW, PRINTER_INFO_2W};
    use windows::core::PCWSTR;

    let name_wide: Vec<u16> = printer_name.encode_utf16().chain(std::iter::once(0)).collect();

    unsafe {
        let mut hprinter = HANDLE::default();
        let opened = OpenPrinterW(PCWSTR::from_raw(name_wide.as_ptr()), &mut hprinter, None);
        if opened.is_err() {
            return Ok(Some(format!("No se pudo abrir la impresora '{}'. Verificá que esté encendida y conectada.", printer_name)));
        }

        let mut needed: u32 = 0;
        let _ = GetPrinterW(hprinter, 2, Some(&mut []), &mut needed);

        if needed == 0 {
            let _ = ClosePrinter(hprinter);
            return Ok(None);
        }

        let mut buffer: Vec<u8> = vec![0; needed as usize];
        let res = GetPrinterW(hprinter, 2, Some(&mut buffer), &mut needed);
        let _ = ClosePrinter(hprinter);

        if res.is_err() {
            return Ok(None);
        }

        let info = &*(buffer.as_ptr() as *const PRINTER_INFO_2W);
        Ok(status_message(info.Status))
    }
}

#[cfg(not(windows))]
fn check_printer_status(_printer_name: &str) -> Result<Option<String>, String> {
    Ok(None)
}

// --- Low level print ---

#[cfg(windows)]
pub fn print_raw(printer_name: &str, data: &[u8]) -> Result<PrintResult, String> {
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Graphics::Printing::{
        ClosePrinter, EndDocPrinter, EndPagePrinter, OpenPrinterW, StartDocPrinterW,
        StartPagePrinter, WritePrinter, DOC_INFO_1W,
    };
    use windows::core::PCWSTR;

    if let Some(warning) = check_printer_status(printer_name)? {
        return Err(warning);
    }

    let name_wide: Vec<u16> = printer_name.encode_utf16().chain(std::iter::once(0)).collect();

    unsafe {
        let mut hprinter = HANDLE::default();
        let opened = OpenPrinterW(
            PCWSTR::from_raw(name_wide.as_ptr()),
            &mut hprinter,
            None,
        );
        if opened.is_err() {
            eprintln!("[print] ERROR: No se pudo abrir la impresora '{}'", printer_name);
            return Err(format!("No se pudo abrir la impresora '{}'. Verificá que esté encendida y conectada por USB.", printer_name));
        }

        let mut doc_name: Vec<u16> = "Factura".encode_utf16().chain(std::iter::once(0)).collect();
        let mut data_type: Vec<u16> = "RAW".encode_utf16().chain(std::iter::once(0)).collect();

        let doc_info = DOC_INFO_1W {
            pDocName: windows::core::PWSTR(doc_name.as_mut_ptr()),
            pOutputFile: windows::core::PWSTR(std::ptr::null_mut()),
            pDatatype: windows::core::PWSTR(data_type.as_mut_ptr()),
        };

        let job = StartDocPrinterW(hprinter, 1, &doc_info);
        if job == 0 {
            let _ = ClosePrinter(hprinter);
            eprintln!("[print] ERROR: StartDocPrinterW falló para '{}'", printer_name);
            return Err(format!("La impresora '{}' no respondió al iniciar el trabajo. Revisá que esté en línea.", printer_name));
        }

        let page_ok = StartPagePrinter(hprinter);
        if page_ok == false {
            let _ = EndDocPrinter(hprinter);
            let _ = ClosePrinter(hprinter);
            eprintln!("[print] ERROR: StartPagePrinter falló para '{}'", printer_name);
            return Err(format!("La impresora '{}' no pudo iniciar la página. Revisá el estado de la impresora.", printer_name));
        }

        let mut written: u32 = 0;
        let write_ok = WritePrinter(
            hprinter,
            data.as_ptr() as *const _,
            data.len() as u32,
            &mut written,
        );

        if write_ok == false {
            let _ = EndPagePrinter(hprinter);
            let _ = EndDocPrinter(hprinter);
            let _ = ClosePrinter(hprinter);
            eprintln!("[print] ERROR: WritePrinter falló para '{}'", printer_name);
            return Err(format!("No se pudo enviar datos a '{}'. Posiblemente esté desconectada o apagada.", printer_name));
        }

        eprintln!("[print] OK: {} bytes escritos en '{}'", written, printer_name);

        let _ = EndPagePrinter(hprinter);
        let _ = EndDocPrinter(hprinter);
        let _ = ClosePrinter(hprinter);
    }

    Ok(PrintResult::ok("Ticket impreso correctamente"))
}

#[cfg(not(windows))]
pub fn print_raw(_printer_name: &str, _data: &[u8]) -> Result<PrintResult, String> {
    Err("Impresión nativa solo está disponible en Windows".into())
}

pub fn print_raw_tcp(ip: &str, port: u16, data: &[u8]) -> Result<PrintResult, String> {
    use std::io::Write;
    use std::net::TcpStream;
    use std::time::Duration;

    let addr = format!("{}:{}", ip, port);
    eprintln!("[print] Conectando a {} ({} bytes)", addr, data.len());
    let socket_addr = addr.parse().map_err(|e| {
        let msg = format!("Dirección inválida {}: {}", addr, e);
        eprintln!("[print] {}", msg);
        msg
    })?;
    let mut stream = TcpStream::connect_timeout(&socket_addr, Duration::from_secs(5)).map_err(|e| {
        eprintln!("[print] Impresora de cocina apagada o desconectada: {} -> {}", addr, e);
        format!("No se pudo conectar a la impresora de cocina {}. Verificá que esté encendida y conectada a la red ({}).", addr, e)
    })?;
    stream.set_write_timeout(Some(Duration::from_secs(5))).ok();
    stream.write_all(data).map_err(|e| {
        eprintln!("[print] No se pudo enviar la comanda a cocina {}: {}", addr, e);
        "No se pudo enviar la comanda a cocina. Verificar la impresora.".to_string()
    })?;
    stream.flush().map_err(|e| {
        eprintln!("[print] La impresora de cocina no respondió {}: {}", addr, e);
        "La impresora de cocina no respondió".to_string()
    })?;

    // Intentar consultar estado del papel (DLE EOT 4). Si la impresora no responde,
    // devolvemos éxito sin información de papel.
    let paper = check_printer_paper_from_stream(&mut stream, &addr);
    eprintln!("[print] Ticket enviado a {} (papel: {:?})", addr, paper);

    match paper.as_deref() {
        Some("out") => Ok(PrintResult {
            success: true,
            message: "Comanda enviada a cocina".into(),
            paper: Some("out".into()),
        }),
        Some("low") => Ok(PrintResult::ok_with_paper("Comanda enviada a cocina", "low")),
        Some("ok") => Ok(PrintResult::ok_with_paper("Comanda impresa correctamente en cocina", "ok")),
        _ => Ok(PrintResult::ok("Comanda impresa correctamente en cocina")),
    }
}

fn check_printer_paper_from_stream(stream: &mut std::net::TcpStream, addr: &str) -> Option<String> {
    use std::io::{Read, Write};
    use std::time::Duration;

    // DLE EOT 4 — Real-time paper sensor status
    let status_cmd: &[u8] = &[0x10, 0x04, 0x04];
    stream.set_read_timeout(Some(Duration::from_millis(800))).ok();
    if let Err(e) = stream.write_all(status_cmd) {
        eprintln!("[print] No se pudo consultar estado de papel {}: {}", addr, e);
        return None;
    }
    if let Err(e) = stream.flush() {
        eprintln!("[print] No se pudo consultar estado de papel {}: {}", addr, e);
        return None;
    }

    let mut buf = [0u8; 1];
    match stream.read(&mut buf) {
        Ok(1) => {
            let byte = buf[0];
            eprintln!("[print] Estado de papel {}: byte=0x{:02x}", addr, byte);
            // Bits comunes de estado de papel:
            // 0x20 (bit 5) = paper end (sin papel)
            // 0x04 (bit 2) = paper near end (poco papel)
            if byte & 0x20 != 0 {
                Some("out".into())
            } else if byte & 0x04 != 0 {
                Some("low".into())
            } else {
                Some("ok".into())
            }
        }
        Ok(n) => {
            eprintln!("[print] Respuesta inesperada de estado de papel {}: {} bytes", addr, n);
            None
        }
        Err(e) => {
            eprintln!("[print] Timeout consultando estado de papel {}: {}", addr, e);
            None
        }
    }
}

pub fn check_printer_paper_tcp(ip: &str, port: u16) -> Result<Option<String>, String> {
    use std::net::TcpStream;
    use std::time::Duration;

    let addr = format!("{}:{}", ip, port);
    let socket_addr = addr.parse().map_err(|e| format!("Dirección inválida {}: {}", addr, e))?;
    let mut stream = TcpStream::connect_timeout(&socket_addr, Duration::from_secs(2)).map_err(|e| {
        format!("No se pudo conectar a {}: {}", addr, e)
    })?;
    Ok(check_printer_paper_from_stream(&mut stream, &addr))
}

pub fn dispatch_print(config: &PrinterConfig, data: &[u8]) -> Result<PrintResult, String> {
    match config {
        PrinterConfig::Usb { name } => print_raw(name, data),
        PrinterConfig::Tcp { ip, port } => print_raw_tcp(ip, *port, data),
    }
}

pub fn test_printer_config(config: &PrinterConfig) -> Result<PrintResult, String> {
    match config {
        PrinterConfig::Usb { name } => {
            if name.is_empty() {
                return Err("El nombre de la impresora USB no puede estar vacío".into());
            }
            Ok(PrintResult::ok(format!("Impresora USB '{}' seleccionada", name)))
        }
        PrinterConfig::Tcp { ip, port } => {
            use std::net::TcpStream;
            use std::time::Duration;

            let addr = format!("{}:{}", ip, port);
            eprintln!("[print] Probando conexión a {}", addr);
            let socket_addr = addr.parse().map_err(|e| {
                let msg = format!("Dirección inválida {}: {}", addr, e);
                eprintln!("[print] {}", msg);
                msg
            })?;
            let stream = TcpStream::connect_timeout(&socket_addr, Duration::from_secs(3))
                .map_err(|e| {
                    let msg = format!("No se pudo conectar a {}: {}", addr, e);
                    eprintln!("[print] {}", msg);
                    msg
                })?;
            drop(stream);
            eprintln!("[print] Conexión exitosa a {}", addr);
            Ok(PrintResult::ok(format!("Conexión exitosa a {}", addr)))
        }
    }
}

pub fn print_invoice(app: &AppHandle, payload: PrintPayload) -> Result<PrintResult, String> {
    let printer = read_default(app)?.ok_or("No hay impresora configurada. Seleccioná una primero.")?;
    eprintln!("[print] Impresora por defecto: {printer}");
    eprintln!("[print] Payload recibido: {:?}", payload);
    let whatsapp = load_resource_image(app, "whatsapp-icon.png");
    let data = build_escpos(&payload, whatsapp.as_ref());
    eprintln!("[print] Bytes ESC/POS generados: {}", data.len());
    print_raw(&printer, &data)
}

#[derive(Deserialize, Clone, Debug)]
pub struct KitchenItem {
    #[serde(default = "default_product")]
    pub name: String,
    #[serde(default = "default_one")]
    pub quantity: i32,
    pub notes: Option<String>,
    pub principle: Option<String>,
    pub soup: Option<String>,
}

#[derive(Deserialize, Clone, Debug)]
pub struct KitchenPrintPayload {
    pub order_number: String,
    pub created_at: String,
    pub table_number: Option<String>,
    pub customer_name: Option<String>,
    pub notes: Option<String>,
    pub accompaniments: Option<String>,
    #[serde(default = "default_empty_kitchen_items")]
    pub items: Vec<KitchenItem>,
    #[serde(default = "default_width")]
    pub width_chars: Option<u8>,
}

pub fn print_test_page(app: &AppHandle, printer_name: Option<String>) -> Result<PrintResult, String> {
    let printer = match printer_name {
        Some(name) if !name.is_empty() => name,
        _ => read_default(app)?.ok_or("No hay impresora configurada. Seleccioná una primero.")?,
    };
    let data = build_test_escpos(&printer);
    print_raw(&printer, &data)
}

// --- ESC/POS builder ---

const INIT: &[u8] = &[0x1B, 0x40];
const CP1252: &[u8] = &[0x1B, 0x74, 16];
const ALIGN_LEFT: &[u8] = &[0x1B, 0x61, 0];
const ALIGN_CENTER: &[u8] = &[0x1B, 0x61, 1];
const BOLD_ON: &[u8] = &[0x1B, 0x45, 1];
const BOLD_OFF: &[u8] = &[0x1B, 0x45, 0];
const TEXT_LARGE: &[u8] = &[0x1B, 0x21, 0x30]; // ESC ! — doble alto + doble ancho
const TEXT_NORMAL: &[u8] = &[0x1B, 0x21, 0x00]; // ESC ! — tamaño normal
const CUT: &[u8] = &[0x1D, 0x56, 0x01]; // partial cut
const OPEN_DRAWER: &[u8] = &[0x1B, 0x70, 0x00, 0x40, 0x40]; // ESC p m t1 t2 (pin 2)
const LF: u8 = 0x0A;

fn load_resource_image(app: &AppHandle, name: &str) -> Option<DynamicImage> {
    let candidates: Vec<PathBuf> = vec![
        app.path().resource_dir().ok().map(|d| d.join(name)),
        app.path().resource_dir().ok().map(|d| d.join("resources").join(name)),
        std::env::current_exe().ok().and_then(|exe| exe.parent().map(|p| p.join("resources").join(name))),
        std::env::current_exe().ok().and_then(|exe| exe.parent().map(|p| p.join(name))),
        Some(PathBuf::from("src-tauri").join("resources").join(name)),
    ]
    .into_iter()
    .flatten()
    .collect();

    for path in &candidates {
        if path.exists() {
            match image::open(path) {
                Ok(img) => {
                    eprintln!("[print] Imagen cargada: {:?} ({}x{})", path, img.width(), img.height());
                    return Some(img);
                }
                Err(e) => eprintln!("[print] Error cargando {:?}: {}", path, e),
            }
        }
    }
    eprintln!("[print] No se encontró recurso: {}", name);
    None
}

fn append_image(buf: &mut Vec<u8>, img: &DynamicImage, max_width: u32) {
    // Convertir a escala de grises con canal alfa para respetar transparencias.
    let rgba = img.to_rgba8();
    let (orig_w, orig_h) = rgba.dimensions();
    let new_w = max_width.min(orig_w);
    let new_h = ((orig_h as f32) * (new_w as f32 / orig_w as f32)).round() as u32;
    let resized = image::imageops::resize(&rgba, new_w, new_h, image::imageops::FilterType::Lanczos3);

    let mut gray = GrayImage::new(new_w, new_h);
    for (x, y, p) in resized.enumerate_pixels() {
        let alpha = p[3];
        if alpha < 128 {
            gray.put_pixel(x, y, Luma([255]));
        } else {
            let luma = (0.299 * p[0] as f32 + 0.587 * p[1] as f32 + 0.114 * p[2] as f32) as u8;
            // Valores claros (fondos) quedan blancos; el dibujo queda negro.
            gray.put_pixel(x, y, if luma < 180 { Luma([0]) } else { Luma([255]) });
        }
    }

    let bytes_per_row = ((new_w + 7) / 8) as usize;
    cmd(buf, ALIGN_CENTER);
    cmd(buf, &[0x1D, 0x76, 0x30, 0x00]); // GS v 0 modo normal
    cmd(buf, &[
        (bytes_per_row & 0xFF) as u8,
        ((bytes_per_row >> 8) & 0xFF) as u8,
        (new_h & 0xFF) as u8,
        ((new_h >> 8) & 0xFF) as u8,
    ]);

    for y in 0..new_h {
        for x_byte in 0..bytes_per_row {
            let mut byte = 0u8;
            for bit in 0..8 {
                let x = x_byte * 8 + bit;
                if x < new_w as usize && gray.get_pixel(x as u32, y)[0] < 128 {
                    byte |= 0x80 >> bit;
                }
            }
            buf.push(byte);
        }
    }
    cmd(buf, ALIGN_LEFT);
}

fn push_text(buf: &mut Vec<u8>, text: &str) {
    let (encoded, _, _) = encoding_rs::WINDOWS_1252.encode(text);
    buf.extend_from_slice(&encoded);
}

fn line(buf: &mut Vec<u8>, text: &str) {
    push_text(buf, text);
    buf.push(LF);
}

fn cmd(buf: &mut Vec<u8>, bytes: &[u8]) {
    buf.extend_from_slice(bytes);
}

fn fmt_money(value: f64) -> String {
    let rounded = value.round() as i64;
    let negative = rounded < 0;
    let s = rounded.abs().to_string();
    let mut grouped = String::new();
    for (idx, ch) in s.chars().rev().enumerate() {
        if idx > 0 && idx % 3 == 0 {
            grouped.insert(0, '.');
        }
        grouped.insert(0, ch);
    }
    if negative {
        format!("-${}", grouped)
    } else {
        format!("${}", grouped)
    }
}

fn fmt_date(d: &str) -> String {
    if let Ok(date) = chrono::DateTime::parse_from_rfc3339(d) {
        return date.format("%d/%m/%Y %H:%M").to_string();
    }
    if let Ok(date) = chrono::NaiveDateTime::parse_from_str(d, "%Y-%m-%d %H:%M:%S") {
        return date.format("%d/%m/%Y %H:%M").to_string();
    }
    if let Ok(date) = chrono::NaiveDateTime::parse_from_str(d, "%Y-%m-%dT%H:%M:%S") {
        return date.format("%d/%m/%Y %H:%M").to_string();
    }
    d.to_string()
}

fn fmt_time(d: &str) -> String {
    if let Ok(date) = chrono::DateTime::parse_from_rfc3339(d) {
        return date.format("%I:%M %p").to_string();
    }
    if let Ok(date) = chrono::NaiveDateTime::parse_from_str(d, "%Y-%m-%d %H:%M:%S") {
        return date.format("%I:%M %p").to_string();
    }
    if let Ok(date) = chrono::NaiveDateTime::parse_from_str(d, "%Y-%m-%dT%H:%M:%S") {
        return date.format("%I:%M %p").to_string();
    }
    d.to_string()
}

fn wrap(text: &str, width: usize) -> Vec<String> {
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in text.split_whitespace() {
        if current.is_empty() {
            current.push_str(word);
        } else if current.len() + 1 + word.len() <= width {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(current);
            current = word.to_string();
        }
    }
    if !current.is_empty() {
        lines.push(current);
    }
    lines
}

fn pad_right(text: &str, width: usize) -> String {
    let len = text.chars().count();
    if len >= width {
        text.to_string()
    } else {
        format!("{}{}", text, " ".repeat(width - len))
    }
}

fn pad_left(text: &str, width: usize) -> String {
    let len = text.chars().count();
    if len >= width {
        text.to_string()
    } else {
        format!("{}{}", " ".repeat(width - len), text)
    }
}

fn payment_label(t: &str) -> String {
    match t.to_lowercase().as_str() {
        "efectivo" => "Efectivo".into(),
        "tarjeta" => "Tarjeta".into(),
        "transferencia" => "Transferencia".into(),
        "nequi" => "Nequi".into(),
        "daviplata" => "Daviplata".into(),
        "bancolombia" => "Bancolombia".into(),
        "pse" => "PSE".into(),
        _ => t.to_string(),
    }
}

fn build_escpos(payload: &PrintPayload, whatsapp: Option<&DynamicImage>) -> Vec<u8> {
    let width = payload.width_chars.unwrap_or(48) as usize;
    let mut buf = Vec::new();

    let val_width = 10;
    let cant_width = 4;
    let desc_width = width.saturating_sub(val_width + cant_width + 2);

    cmd(&mut buf, INIT);
    cmd(&mut buf, CP1252);

    // Header
    cmd(&mut buf, ALIGN_CENTER);
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, &payload.business_name);
    cmd(&mut buf, BOLD_OFF);
    line(&mut buf, &format!("NIT: {}", payload.nit));
    line(&mut buf, "No responsable del IVA");

    let contact = [payload.address.trim(), payload.phone.trim()]
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" | ");
    if !contact.is_empty() {
        line(&mut buf, &contact);
    }

    line(&mut buf, "");
    cmd(&mut buf, ALIGN_LEFT);
    line(&mut buf, &"=".repeat(width));

    // Invoice info
    cmd(&mut buf, ALIGN_CENTER);
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, &format!("FACTURA {}", payload.invoice_number));
    cmd(&mut buf, BOLD_OFF);
    line(&mut buf, &fmt_date(&payload.created_at));
    line(&mut buf, &format!("Mesa: {}", payload.table_number.map(|n| n.to_string()).unwrap_or_else(|| "—".into())));

    cmd(&mut buf, ALIGN_LEFT);
    line(&mut buf, &format!("Cliente: {}", payload.customer_name.as_deref().unwrap_or("Consumidor Final")));
    line(&mut buf, &format!("NIT/CC: {}", payload.customer_document_number.as_deref().unwrap_or("222222222")));
    line(&mut buf, &"=".repeat(width));

    // Items header
    let header = format!(
        "{} {} {}",
        pad_right("Producto", desc_width),
        pad_right("Cant", cant_width),
        pad_left("Valor", val_width)
    );
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, &header);
    cmd(&mut buf, BOLD_OFF);

    // Items
    for item in &payload.items {
        let qty_col = pad_right(&format!("{} x", item.quantity), cant_width);
        let val_col = pad_left(&fmt_money(item.subtotal), val_width);

        let wrapped = wrap(&item.description, desc_width);
        for (idx, desc_line) in wrapped.iter().enumerate() {
            if idx == 0 {
                line(&mut buf, &format!("{} {} {}", pad_right(desc_line, desc_width), qty_col, val_col));
            } else {
                line(&mut buf, &pad_right(desc_line, desc_width));
            }
        }
    }

    line(&mut buf, &"=".repeat(width));

    // Totals
    line(&mut buf, &format!(
        "{} {}",
        pad_right("Subtotal", width - val_width - 1),
        pad_left(&fmt_money(payload.subtotal), val_width)
    ));
    if payload.iva > 0.0 {
        line(&mut buf, &format!(
            "{} {}",
            pad_right("IVA", width - val_width - 1),
            pad_left(&fmt_money(payload.iva), val_width)
        ));
    }
    if payload.discount > 0.0 {
        line(&mut buf, &format!(
            "{} {}",
            pad_right("Descuento", width - val_width - 1),
            pad_left(&format!("-{}", fmt_money(payload.discount)), val_width)
        ));
    }
    if payload.delivery_fee > 0.0 {
        line(&mut buf, &format!(
            "{} {}",
            pad_right("Domicilio", width - val_width - 1),
            pad_left(&fmt_money(payload.delivery_fee), val_width)
        ));
    }
    if payload.container_fee > 0.0 {
        line(&mut buf, &format!(
            "{} {}",
            pad_right("Recipiente", width - val_width - 1),
            pad_left(&fmt_money(payload.container_fee), val_width)
        ));
    }
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, &format!(
        "{} {}",
        pad_right("TOTAL", width - val_width - 1),
        pad_left(&fmt_money(payload.total), val_width)
    ));
    cmd(&mut buf, BOLD_OFF);

    // Payments
    if !payload.payments.is_empty() {
        line(&mut buf, &"-".repeat(width));
        cmd(&mut buf, ALIGN_CENTER);
        line(&mut buf, "MEDIOS DE PAGO");
        cmd(&mut buf, ALIGN_LEFT);
        for p in &payload.payments {
            let mut label = payment_label(&p.r#type);
            if !p.reference.is_empty() {
                label.push_str(" - ");
                label.push_str(&p.reference);
            }
            let label_width = width - val_width - 1;
            let label_col = pad_right(&label, label_width);
            let val_col = pad_left(&fmt_money(p.amount), val_width);
            line(&mut buf, &format!("{} {}", label_col, val_col));
        }
    }

    // Cambio (siempre, aunque sea cero)
    line(&mut buf, &"-".repeat(width));
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, &format!(
        "{} {}",
        pad_right("Cambio", width - val_width - 1),
        pad_left(&fmt_money(payload.change), val_width)
    ));
    cmd(&mut buf, BOLD_OFF);

    line(&mut buf, &"=".repeat(width));
    cmd(&mut buf, ALIGN_CENTER);
    line(&mut buf, "Gracias por su compra");

    // WhatsApp: icono + numero centrado, luego corte
    if let Some(img) = whatsapp {
        append_image(&mut buf, img, 48);
    }
    cmd(&mut buf, ALIGN_CENTER);
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, "320 7850354");
    cmd(&mut buf, BOLD_OFF);
    cmd(&mut buf, ALIGN_LEFT);

    // Open cash drawer before cutting (RJ11 / pin 2)
    if payload.open_drawer {
        cmd(&mut buf, OPEN_DRAWER);
    }

    // feed extra lines before cut to avoid cutting text
    cmd(&mut buf, &[0x1B, 0x64, 4]); // ESC d n -> feed n lines
    cmd(&mut buf, CUT);

    buf
}

pub fn build_escpos_kitchen(payload: &KitchenPrintPayload) -> Vec<u8> {
    // Letra grande (doble ancho) reduce a la mitad los caracteres por línea.
    let width = (payload.width_chars.unwrap_or(48) as usize) / 2;
    let mut buf = Vec::new();

    cmd(&mut buf, INIT);
    cmd(&mut buf, CP1252);
    cmd(&mut buf, TEXT_LARGE);

    cmd(&mut buf, ALIGN_CENTER);
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, &"*".repeat(width));
    line(&mut buf, "COCINA");
    line(&mut buf, &"*".repeat(width));
    cmd(&mut buf, BOLD_OFF);

    cmd(&mut buf, ALIGN_LEFT);
    line(&mut buf, &format!("Mesa: {}", payload.table_number.as_deref().unwrap_or("—")));
    line(&mut buf, &format!("Pedido: {}", payload.order_number));
    line(&mut buf, &format!("Hora: {}", fmt_time(&payload.created_at)));
    if let Some(customer) = &payload.customer_name {
        if !customer.trim().is_empty() {
            line(&mut buf, &format!("Cliente: {}", customer));
        }
    }
    line(&mut buf, &"-".repeat(width));

    // Items
    for item in &payload.items {
        cmd(&mut buf, BOLD_ON);
        line(&mut buf, &format!("{} x {}", item.quantity, item.name));
        cmd(&mut buf, BOLD_OFF);
        // Print principle and soup for each item
        if let Some(principle) = &item.principle {
            if !principle.trim().is_empty() {
                line(&mut buf, &format!("  P: {}", principle));
            }
        }
        if let Some(soup) = &item.soup {
            if !soup.trim().is_empty() {
                line(&mut buf, &format!("  S: {}", soup));
            }
        }
        if let Some(notes) = &item.notes {
            if !notes.trim().is_empty() {
                for note_line in wrap(notes, width.saturating_sub(2)) {
                    line(&mut buf, &format!("  {}", note_line));
                }
            }
        }
        line(&mut buf, &"-".repeat(width));
    }

    // Accompaniments / sides / soup
    if let Some(accompaniments) = &payload.accompaniments {
        if !accompaniments.trim().is_empty() {
            cmd(&mut buf, BOLD_ON);
            line(&mut buf, "Acompañantes / principio / sopa:");
            cmd(&mut buf, BOLD_OFF);
            for line_text in wrap(accompaniments, width) {
                line(&mut buf, &line_text);
            }
            line(&mut buf, &"-".repeat(width));
        }
    }

    // General notes
    if let Some(notes) = &payload.notes {
        if !notes.trim().is_empty() {
            cmd(&mut buf, BOLD_ON);
            line(&mut buf, "Observaciones:");
            cmd(&mut buf, BOLD_OFF);
            for note_line in wrap(notes, width) {
                line(&mut buf, &note_line);
            }
            line(&mut buf, &"-".repeat(width));
        }
    }

    cmd(&mut buf, ALIGN_CENTER);
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, &"*".repeat(width));
    cmd(&mut buf, BOLD_OFF);

    cmd(&mut buf, TEXT_NORMAL);
    cmd(&mut buf, &[0x1B, 0x64, 5]);
    cmd(&mut buf, CUT);

    buf
}

fn build_test_escpos(printer_name: &str) -> Vec<u8> {
    let width = 48;
    let mut buf = Vec::new();

    cmd(&mut buf, INIT);
    cmd(&mut buf, CP1252);

    cmd(&mut buf, ALIGN_CENTER);
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, "RestoPro - Ticket de prueba");
    cmd(&mut buf, BOLD_OFF);
    line(&mut buf, "");
    cmd(&mut buf, ALIGN_LEFT);
    line(&mut buf, &format!("Impresora: {}", printer_name));
    line(&mut buf, &format!("Fecha: {}", chrono::Local::now().format("%d/%m/%Y %H:%M")));
    line(&mut buf, &"-".repeat(width));
    line(&mut buf, "Producto                        Cant Valor");
    line(&mut buf, "Hamburguesa                     1 x  $15.000");
    line(&mut buf, "Gaseosa                         2 x  $10.000");
    line(&mut buf, &"-".repeat(width));
    line(&mut buf, &format!("{} {}", pad_right("TOTAL", width - 10 - 1), pad_left("$25.000", 10)));
    line(&mut buf, &"=".repeat(width));
    cmd(&mut buf, ALIGN_CENTER);
    line(&mut buf, "Impresion OK");
    cmd(&mut buf, &[0x1B, 0x64, 3]);
    cmd(&mut buf, CUT);

    buf
}

// -- Daily report ESC/POS ------------------------------------------------

#[derive(Deserialize, Clone, Debug)]
pub struct DailyReportPayload {
    pub date: String,
    pub total: f64,
    pub count: i64,
    pub avg_ticket: f64,
    pub cashiers: Vec<DailyCashierRow>,
    pub top_products: Vec<DailyProductRow>,
    pub payment_breakdown: DailyPaymentBreakdown,
    pub business_name: String,
    pub nit: String,
    pub opening_amount: f64,
}

#[derive(Deserialize, Clone, Debug)]
pub struct DailyPaymentBreakdown {
    pub cash: f64,
    pub card: f64,
    pub transfer: f64,
    pub other: f64,
    pub tiquetera: f64,
}

#[derive(Deserialize, Clone, Debug)]
pub struct DailyCashierRow {
    pub name: String,
    pub total: f64,
    pub count: i64,
    pub opening_amount: Option<f64>,
}

#[derive(Deserialize, Clone, Debug)]
pub struct DailyProductRow {
    pub name: String,
    pub quantity: i64,
}

fn line_label_val(buf: &mut Vec<u8>, label: &str, value: &str, width: usize) {
    line(buf, label);
    line(buf, &pad_left(value, width));
}

pub fn build_report_escpos(data: &DailyReportPayload) -> Vec<u8> {
    // 48-column layout. Los valores se imprimen en línea aparte (alineados a la derecha)
    // para que montos grandes como $12.345.678.901 se vean completos en impresora 58mm.
    let width = 48;
    let mut buf = Vec::new();

    cmd(&mut buf, &[LF]);
    cmd(&mut buf, INIT);
    cmd(&mut buf, CP1252);

    cmd(&mut buf, ALIGN_CENTER);
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, &data.business_name);
    cmd(&mut buf, BOLD_OFF);
    line(&mut buf, &format!("NIT: {}", data.nit));
    line(&mut buf, &"=".repeat(width));

    cmd(&mut buf, BOLD_ON);
    line(&mut buf, "REPORTE DE VENTAS");
    cmd(&mut buf, BOLD_OFF);
    if let Ok(d) = chrono::NaiveDate::parse_from_str(&data.date, "%Y-%m-%d") {
        line(&mut buf, &d.format("%d/%m/%Y").to_string());
    } else {
        line(&mut buf, &data.date);
    }
    line(&mut buf, &"=".repeat(width));

    cmd(&mut buf, ALIGN_LEFT);

    // Totals
    if data.total == 0.0 && data.count == 0 {
        line(&mut buf, "NO HAY VENTAS REGISTRADAS");
    } else {
        line_label_val(&mut buf, "Total ventas", &fmt_money(data.total), width);
        line_label_val(&mut buf, "Ordenes", &data.count.to_string(), width);
        if data.count > 0 {
            line_label_val(&mut buf, "Ticket promedio", &fmt_money(data.avg_ticket), width);
        }
    }
    line(&mut buf, &"-".repeat(width));

    // Payment breakdown
    let pm = &data.payment_breakdown;
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, "VENTAS POR METODO DE PAGO");
    cmd(&mut buf, BOLD_OFF);
    line_label_val(&mut buf, "Efectivo", &fmt_money(pm.cash), width);
    line_label_val(&mut buf, "Transferencia", &fmt_money(pm.transfer), width);
    line_label_val(&mut buf, "Tarjeta", &fmt_money(pm.card), width);
    line_label_val(&mut buf, "Otros", &fmt_money(pm.other), width);
    line_label_val(&mut buf, "Tiquetera", &fmt_money(pm.tiquetera), width);
    line(&mut buf, &"-".repeat(width));

    // Opening cash per cashier
    let has_opening = data.cashiers.iter().any(|c| c.opening_amount.unwrap_or(0.0) > 0.0);
    if has_opening || data.opening_amount > 0.0 {
        cmd(&mut buf, BOLD_ON);
        line(&mut buf, "EFECTIVO INICIAL POR CAJERO");
        cmd(&mut buf, BOLD_OFF);
        for c in &data.cashiers {
            let amt = c.opening_amount.unwrap_or(0.0);
            if amt > 0.0 {
                line_label_val(&mut buf, &c.name, &fmt_money(amt), width);
            }
        }
        if data.opening_amount > 0.0 {
            cmd(&mut buf, BOLD_ON);
            line_label_val(&mut buf, "Total inicial", &fmt_money(data.opening_amount), width);
            cmd(&mut buf, BOLD_OFF);
        }
        line(&mut buf, &"-".repeat(width));
    }

    // Cashiers
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, "VENTAS POR CAJERO");
    cmd(&mut buf, BOLD_OFF);
    if data.cashiers.is_empty() {
        line(&mut buf, "Sin ventas por cajero");
    } else {
        for c in &data.cashiers {
            let name = c.name.chars().take(18).collect::<String>();
            let label = format!("{} ({} ord)", name, c.count);
            line_label_val(&mut buf, &label, &fmt_money(c.total), width);
        }
    }
    line(&mut buf, &"-".repeat(width));

    // Top products
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, "TOP PRODUCTOS");
    cmd(&mut buf, BOLD_OFF);
    if data.top_products.is_empty() {
        line(&mut buf, "Sin datos");
    } else {
        for (i, p) in data.top_products.iter().enumerate() {
            let name = p.name.chars().take(30).collect::<String>();
            let label = format!("{}. {}", i + 1, name);
            line_label_val(&mut buf, &label, &format!("x{}", p.quantity), width);
        }
    }
    line(&mut buf, &"-".repeat(width));

    cmd(&mut buf, ALIGN_CENTER);
    line(&mut buf, &format!("Impreso: {}", chrono::Local::now().format("%d/%m/%Y %H:%M")));
    cmd(&mut buf, &[0x1B, 0x64, 3]);
    cmd(&mut buf, CUT);

    if let Ok(mut p) = std::env::current_dir() {
        p.push("report_escpos.bin");
        let _ = std::fs::write(&p, &buf);
        eprintln!("[build_report_escpos] buffer dumped to: {:?} ({} bytes)", p, buf.len());
    }

    buf
}

pub fn build_test_report_escpos() -> Vec<u8> {
    build_report_escpos(&DailyReportPayload {
        date: "2026-07-15".into(),
        total: 1234567.0,
        count: 42,
        avg_ticket: 29394.45,
        cashiers: vec![
            DailyCashierRow { name: "Cajero A".into(), total: 800000.0, count: 25, opening_amount: Some(50000.0) },
            DailyCashierRow { name: "Cajero B".into(), total: 434567.0, count: 17, opening_amount: Some(30000.0) },
        ],
        top_products: vec![
            DailyProductRow { name: "Hamburguesa".into(), quantity: 15 },
            DailyProductRow { name: "Gaseosa".into(), quantity: 42 },
            DailyProductRow { name: "Papas".into(), quantity: 23 },
        ],
        payment_breakdown: DailyPaymentBreakdown {
            cash: 900000.0,
            card: 134567.0,
            transfer: 200000.0,
            other: 0.0,
            tiquetera: 0.0,
        },
        business_name: "RestoPro - TEST".into(),
        nit: "123456789".into(),
        opening_amount: 80000.0,
    })
}
