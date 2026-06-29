use serde::Deserialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Deserialize, Clone, Debug)]
pub struct PrintPayment {
    pub r#type: String,
    pub amount: f64,
}

#[derive(Deserialize, Clone, Debug)]
pub struct PrintItem {
    pub description: String,
    pub quantity: i32,
    pub unit_price: f64,
    pub subtotal: f64,
}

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
    pub items: Vec<PrintItem>,
    pub subtotal: f64,
    pub iva: f64,
    pub total: f64,
    pub payments: Vec<PrintPayment>,
    pub change: f64,
    pub width_chars: Option<u8>,
}

const CONFIG_FILE: &str = "printer-config.json";

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("No se pudo obtener config dir: {e}"))?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear config dir: {e}"))?;
    Ok(dir.join(CONFIG_FILE))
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
    std::fs::write(&path, cfg.to_string()).map_err(|e| e.to_string())
}

pub fn read_default(app: &AppHandle) -> Result<Option<String>, String> {
    read_printer(app, "default_printer")
}

pub fn save_default(app: &AppHandle, name: &str) -> Result<(), String> {
    save_printer(app, "default_printer", name)
}

pub fn read_kitchen(app: &AppHandle) -> Result<Option<String>, String> {
    read_printer(app, "kitchen_printer")
}

pub fn save_kitchen(app: &AppHandle, name: &str) -> Result<(), String> {
    save_printer(app, "kitchen_printer", name)
}

#[cfg(windows)]
pub fn list_printers() -> Result<Vec<String>, String> {
    use windows::Win32::Graphics::Printing::{EnumPrintersW, PRINTER_ENUM_LOCAL, PRINTER_INFO_2W};

    unsafe {
        let mut needed: u32 = 0;
        let mut returned: u32 = 0;

        // First call to get buffer size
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

#[cfg(windows)]
pub fn print_raw(printer_name: &str, data: &[u8]) -> Result<(), String> {
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Graphics::Printing::{
        ClosePrinter, EndDocPrinter, EndPagePrinter, OpenPrinterW, StartDocPrinterW,
        StartPagePrinter, WritePrinter, DOC_INFO_1W,
    };
    use windows::core::PCWSTR;

    let name_wide: Vec<u16> = printer_name.encode_utf16().chain(std::iter::once(0)).collect();

    unsafe {
        let mut hprinter = HANDLE::default();
        let opened = OpenPrinterW(
            PCWSTR::from_raw(name_wide.as_ptr()),
            &mut hprinter,
            None,
        );
        if opened.is_err() {
            return Err(format!("No se pudo abrir la impresora {}", printer_name));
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
            return Err("No se pudo iniciar el trabajo de impresión".into());
        }

        let page_ok = StartPagePrinter(hprinter);
        if page_ok == false {
            let _ = EndDocPrinter(hprinter);
            let _ = ClosePrinter(hprinter);
            return Err("No se pudo iniciar la página".into());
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
            return Err("No se pudo escribir en la impresora".into());
        }

        let _ = EndPagePrinter(hprinter);
        let _ = EndDocPrinter(hprinter);
        let _ = ClosePrinter(hprinter);
    }

    Ok(())
}

#[cfg(not(windows))]
pub fn print_raw(_printer_name: &str, _data: &[u8]) -> Result<(), String> {
    Err("Impresión nativa solo está disponible en Windows".into())
}

pub fn print_invoice(app: &AppHandle, payload: PrintPayload) -> Result<(), String> {
    let printer = read_default(app)?.ok_or("No hay impresora configurada. Seleccioná una primero.")?;
    let data = build_escpos(&payload);
    print_raw(&printer, &data)
}

#[derive(Deserialize, Clone, Debug)]
pub struct KitchenItem {
    pub name: String,
    pub quantity: i32,
    pub notes: Option<String>,
}

#[derive(Deserialize, Clone, Debug)]
pub struct KitchenPrintPayload {
    pub business_name: String,
    pub nit: String,
    pub address: String,
    pub phone: String,
    pub order_number: String,
    pub created_at: String,
    pub table_number: Option<String>,
    pub notes: Option<String>,
    pub items: Vec<KitchenItem>,
    pub width_chars: Option<u8>,
}

pub fn print_kitchen_order(app: &AppHandle, payload: KitchenPrintPayload) -> Result<(), String> {
    let printer = read_kitchen(app)?.ok_or("No hay impresora de cocina configurada.")?;
    let data = build_escpos_kitchen(&payload);
    print_raw(&printer, &data)
}

// --- ESC/POS builder ---

const INIT: &[u8] = &[0x1B, 0x40];
const CP1252: &[u8] = &[0x1B, 0x74, 16];
const ALIGN_LEFT: &[u8] = &[0x1B, 0x61, 0];
const ALIGN_CENTER: &[u8] = &[0x1B, 0x61, 1];
const BOLD_ON: &[u8] = &[0x1B, 0x45, 1];
const BOLD_OFF: &[u8] = &[0x1B, 0x45, 0];
const CUT: &[u8] = &[0x1D, 0x56, 0x00];
const LF: u8 = 0x0A;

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

fn two_cols(left: &str, right: &str, width: usize) -> String {
    let right_len = right.chars().count();
    let left_len = left.chars().count();
    let spaces = if left_len + right_len >= width {
        1
    } else {
        width - left_len - right_len
    };
    format!("{}{}{}", left, " ".repeat(spaces), right)
}

fn build_escpos(payload: &PrintPayload) -> Vec<u8> {
    let width = payload.width_chars.unwrap_or(48) as usize;
    let mut buf = Vec::new();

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

    // Items
    for item in &payload.items {
        for desc_line in wrap(&item.description, width) {
            line(&mut buf, &desc_line);
        }
        let qty_line = format!("{} x {}", item.quantity, fmt_money(item.unit_price));
        line(&mut buf, &two_cols(&qty_line, &fmt_money(item.subtotal), width));
        line(&mut buf, "");
    }

    line(&mut buf, &"=".repeat(width));

    // Totals
    line(&mut buf, &two_cols("Subtotal", &fmt_money(payload.subtotal), width));
    if payload.iva > 0.0 {
        line(&mut buf, &two_cols("IVA", &fmt_money(payload.iva), width));
    }
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, &two_cols("TOTAL", &fmt_money(payload.total), width));
    cmd(&mut buf, BOLD_OFF);

    // Payments
    if !payload.payments.is_empty() {
        line(&mut buf, &"-".repeat(width));
        line(&mut buf, "MEDIOS DE PAGO");
        for p in &payload.payments {
            line(&mut buf, &two_cols(&p.r#type, &fmt_money(p.amount), width));
        }
        if payload.change > 0.0 {
            cmd(&mut buf, BOLD_ON);
            line(&mut buf, &two_cols("Cambio", &fmt_money(payload.change), width));
            cmd(&mut buf, BOLD_OFF);
        }
    }

    line(&mut buf, &"=".repeat(width));
    cmd(&mut buf, ALIGN_CENTER);
    line(&mut buf, "Gracias por su compra");
    line(&mut buf, "");
    cmd(&mut buf, CUT);

    buf
}

fn build_escpos_kitchen(payload: &KitchenPrintPayload) -> Vec<u8> {
    let width = payload.width_chars.unwrap_or(48) as usize;
    let mut buf = Vec::new();

    cmd(&mut buf, INIT);
    cmd(&mut buf, CP1252);

    // Header
    cmd(&mut buf, ALIGN_CENTER);
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, &payload.business_name);
    cmd(&mut buf, BOLD_OFF);
    if !payload.nit.is_empty() {
        line(&mut buf, &format!("NIT: {}", payload.nit));
    }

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

    // Title
    cmd(&mut buf, ALIGN_CENTER);
    cmd(&mut buf, BOLD_ON);
    line(&mut buf, "COMANDO DE COCINA");
    cmd(&mut buf, BOLD_OFF);
    line(&mut buf, &fmt_date(&payload.created_at));
    line(&mut buf, &format!("Mesa: {}", payload.table_number.as_deref().unwrap_or("—")));
    line(&mut buf, &format!("Pedido: {}", payload.order_number));
    line(&mut buf, &"=".repeat(width));

    // Items
    cmd(&mut buf, ALIGN_LEFT);
    for item in &payload.items {
        cmd(&mut buf, BOLD_ON);
        line(&mut buf, &format!("{} x {}", item.quantity, item.name));
        cmd(&mut buf, BOLD_OFF);
        if let Some(notes) = &item.notes {
            if !notes.trim().is_empty() {
                for note_line in wrap(&format!("-> {}", notes), width) {
                    line(&mut buf, &note_line);
                }
            }
        }
        line(&mut buf, "");
    }

    // General notes
    if let Some(notes) = &payload.notes {
        if !notes.trim().is_empty() {
            line(&mut buf, &"-".repeat(width));
            cmd(&mut buf, BOLD_ON);
            line(&mut buf, "NOTAS:");
            cmd(&mut buf, BOLD_OFF);
            for note_line in wrap(notes, width) {
                line(&mut buf, &note_line);
            }
        }
    }

    line(&mut buf, &"=".repeat(width));
    cmd(&mut buf, ALIGN_CENTER);
    line(&mut buf, "Gracias");
    line(&mut buf, "");
    cmd(&mut buf, CUT);

    buf
}
