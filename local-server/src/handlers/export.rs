use axum::{
    extract::{Query, State},
    response::Response,
    Json,
};
use rust_xlsxwriter::{Color, Format, Workbook, XlsxError};
use serde::Deserialize;

use crate::auth::{require_role, AuthUser};
use crate::models::ErrorResponse;
use crate::AppState;

#[derive(Deserialize)]
pub struct MonthlyExportQuery {
    pub year: i32,
    pub month: u32,
}

const STATUS_FILTER: &str =
    "o.status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')";

fn make_error(
    status: axum::http::StatusCode,
    message: &str,
) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (
        status,
        Json(ErrorResponse {
            error: message.to_string(),
        }),
    )
}

pub async fn get_monthly_export(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<MonthlyExportQuery>,
) -> Result<Response, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;

    if q.year < 2000 || q.year > 3000 || q.month < 1 || q.month > 12 {
        return Err(make_error(
            axum::http::StatusCode::BAD_REQUEST,
            "Año o mes inválidos",
        ));
    }

    let from = format!("{:04}-{:02}-01T00:00:00Z", q.year, q.month);
    let days_in_month = last_day_of_month(q.year, q.month);
    let to = format!(
        "{:04}-{:02}-{:02}T23:59:59Z",
        q.year, q.month, days_in_month
    );

    let db = state.db.conn.lock().unwrap();
    let mut workbook = Workbook::new();

    write_ventas_sheet(&db, &mut workbook, &from, &to).map_err(|e| {
        make_error(
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            &e.to_string(),
        )
    })?;
    write_clientes_sheet(&db, &mut workbook, &from, &to).map_err(|e| {
        make_error(
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            &e.to_string(),
        )
    })?;
    write_productos_sheet(&db, &mut workbook, &from, &to).map_err(|e| {
        make_error(
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            &e.to_string(),
        )
    })?;
    write_pagos_sheet(&db, &mut workbook, &from, &to).map_err(|e| {
        make_error(
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            &e.to_string(),
        )
    })?;
    write_resumen_sheet(&db, &mut workbook, &from, &to).map_err(|e| {
        make_error(
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            &e.to_string(),
        )
    })?;

    let buf = workbook.save_to_buffer().map_err(|e| {
        make_error(
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            &e.to_string(),
        )
    })?;

    let filename = format!("reporte_{:04}_{:02}.xlsx", q.year, q.month);

    Ok(Response::builder()
        .status(axum::http::StatusCode::OK)
        .header(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        .header(
            "Content-Disposition",
            format!("attachment; filename=\"{}\"", filename),
        )
        .body(axum::body::Body::from(buf))
        .unwrap())
}

fn last_day_of_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0) {
                29
            } else {
                28
            }
        }
        _ => 31,
    }
}

fn header_format() -> Format {
    Format::new()
        .set_bold()
        .set_background_color(Color::RGB(0x4F46E5))
        .set_font_color(Color::White)
}

fn currency_format() -> Format {
    Format::new().set_num_format("$#,##0")
}

fn number_format() -> Format {
    Format::new().set_num_format("#,##0")
}

fn write_ventas_sheet(
    db: &rusqlite::Connection,
    workbook: &mut Workbook,
    from: &str,
    to: &str,
) -> Result<(), XlsxError> {
    let header_fmt = header_format();
    let currency_fmt = currency_format();
    let sheet = workbook.add_worksheet();
    sheet.set_name("Ventas")?;

    let headers = vec![
        "ID Orden",
        "Fecha",
        "Mesa",
        "Cliente",
        "Cajero",
        "Subtotal",
        "Descuento",
        "IVA",
        "Domicilio",
        "Recipientes",
        "Total",
        "Estado",
        "Notas",
    ];
    for (i, h) in headers.iter().enumerate() {
        sheet.write_string_with_format(0, i as u16, *h, &header_fmt)?;
    }

    let mut stmt = db.prepare(&format!(
        "SELECT o.id, o.created_at, COALESCE(GROUP_CONCAT(DISTINCT t.table_number), ''), \
         COALESCE(i.customer_name, ''), COALESCE(u.name, o.user_id), o.subtotal, o.discount, o.iva, \
         o.delivery_fee, o.container_fee, o.total, o.status, COALESCE(o.notes, '') \
         FROM orders o \
         LEFT JOIN order_tables ot ON ot.order_id = o.id \
         LEFT JOIN tables t ON t.id = ot.table_id \
         LEFT JOIN users u ON u.id = o.user_id \
         LEFT JOIN invoices i ON i.order_id = o.id \
         WHERE {} AND o.created_at >= ?1 AND o.created_at <= ?2 \
         GROUP BY o.id ORDER BY o.created_at DESC",
        STATUS_FILTER
    )).map_err(|e| XlsxError::ParameterError(e.to_string()))?;

    let rows: Vec<(
        String,
        String,
        String,
        String,
        String,
        f64,
        f64,
        f64,
        f64,
        f64,
        f64,
        String,
        String,
    )> = stmt
        .query_map(rusqlite::params![from, to], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
                row.get(6)?,
                row.get(7)?,
                row.get(8)?,
                row.get(9)?,
                row.get(10)?,
                row.get(11)?,
                row.get(12)?,
            ))
        })
        .map_err(|e| XlsxError::ParameterError(e.to_string()))?
        .filter_map(|r| r.ok())
        .collect();

    for (
        row_idx,
        (
            id,
            created_at,
            mesa,
            cliente,
            cajero,
            subtotal,
            discount,
            iva,
            delivery,
            container,
            total,
            status,
            notes,
        ),
    ) in rows.iter().enumerate()
    {
        let r = (row_idx + 1) as u32;
        sheet.write_string(r, 0, id)?;
        sheet.write_string(r, 1, created_at)?;
        sheet.write_string(r, 2, mesa)?;
        sheet.write_string(r, 3, cliente)?;
        sheet.write_string(r, 4, cajero)?;
        sheet.write_number_with_format(r, 5, *subtotal, &currency_fmt)?;
        sheet.write_number_with_format(r, 6, *discount, &currency_fmt)?;
        sheet.write_number_with_format(r, 7, *iva, &currency_fmt)?;
        sheet.write_number_with_format(r, 8, *delivery, &currency_fmt)?;
        sheet.write_number_with_format(r, 9, *container, &currency_fmt)?;
        sheet.write_number_with_format(r, 10, *total, &currency_fmt)?;
        sheet.write_string(r, 11, status)?;
        sheet.write_string(r, 12, notes)?;
    }

    sheet.set_column_width(0, 22.0)?;
    sheet.set_column_width(1, 20.0)?;
    sheet.set_column_width(2, 10.0)?;
    sheet.set_column_width(3, 24.0)?;
    sheet.set_column_width(4, 18.0)?;
    sheet.set_column_width(5, 14.0)?;
    sheet.set_column_width(6, 12.0)?;
    sheet.set_column_width(7, 12.0)?;
    sheet.set_column_width(8, 12.0)?;
    sheet.set_column_width(9, 12.0)?;
    sheet.set_column_width(10, 14.0)?;
    sheet.set_column_width(11, 14.0)?;
    sheet.set_column_width(12, 30.0)?;

    Ok(())
}

fn write_clientes_sheet(
    db: &rusqlite::Connection,
    workbook: &mut Workbook,
    from: &str,
    to: &str,
) -> Result<(), XlsxError> {
    let header_fmt = header_format();
    let currency_fmt = currency_format();
    let sheet = workbook.add_worksheet();
    sheet.set_name("Clientes")?;

    let headers = vec![
        "Nombre",
        "Tipo Doc.",
        "Nro Doc.",
        "Email",
        "Teléfono",
        "Dirección",
        "Visitas",
        "Total Compras",
        "Última Compra",
    ];
    for (i, h) in headers.iter().enumerate() {
        sheet.write_string_with_format(0, i as u16, *h, &header_fmt)?;
    }

    let mut stmt = db.prepare(
        "SELECT customer_name, customer_document_type, customer_document_number, customer_email, customer_phone, customer_address, \
         COUNT(*) as visits, COALESCE(SUM(total), 0) as total, MAX(created_at) as last_purchase \
         FROM invoices \
         WHERE created_at >= ?1 AND created_at <= ?2 AND status != 'anulada' \
         AND (customer_name IS NOT NULL AND customer_name != '') \
         GROUP BY customer_document_number, customer_name \
         ORDER BY total DESC"
    ).map_err(|e| XlsxError::ParameterError(e.to_string()))?;

    let rows: Vec<(
        Option<String>,
        Option<String>,
        Option<String>,
        Option<String>,
        Option<String>,
        Option<String>,
        i64,
        f64,
        String,
    )> = stmt
        .query_map(rusqlite::params![from, to], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
                row.get(6)?,
                row.get(7)?,
                row.get(8)?,
            ))
        })
        .map_err(|e| XlsxError::ParameterError(e.to_string()))?
        .filter_map(|r| r.ok())
        .collect();

    for (row_idx, (name, doc_type, doc_num, email, phone, address, visits, total, last)) in
        rows.iter().enumerate()
    {
        let r = (row_idx + 1) as u32;
        sheet.write_string(r, 0, name.as_deref().unwrap_or(""))?;
        sheet.write_string(r, 1, doc_type.as_deref().unwrap_or(""))?;
        sheet.write_string(r, 2, doc_num.as_deref().unwrap_or(""))?;
        sheet.write_string(r, 3, email.as_deref().unwrap_or(""))?;
        sheet.write_string(r, 4, phone.as_deref().unwrap_or(""))?;
        sheet.write_string(r, 5, address.as_deref().unwrap_or(""))?;
        sheet.write_number(r, 6, *visits as f64)?;
        sheet.write_number_with_format(r, 7, *total, &currency_fmt)?;
        sheet.write_string(r, 8, last)?;
    }

    sheet.set_column_width(0, 26.0)?;
    sheet.set_column_width(1, 10.0)?;
    sheet.set_column_width(2, 16.0)?;
    sheet.set_column_width(3, 24.0)?;
    sheet.set_column_width(4, 14.0)?;
    sheet.set_column_width(5, 24.0)?;
    sheet.set_column_width(6, 10.0)?;
    sheet.set_column_width(7, 16.0)?;
    sheet.set_column_width(8, 18.0)?;

    Ok(())
}

fn write_productos_sheet(
    db: &rusqlite::Connection,
    workbook: &mut Workbook,
    from: &str,
    to: &str,
) -> Result<(), XlsxError> {
    let header_fmt = header_format();
    let currency_fmt = currency_format();
    let number_fmt = number_format();
    let sheet = workbook.add_worksheet();
    sheet.set_name("Productos")?;

    let headers = vec![
        "Producto",
        "Categoría",
        "Cantidad Vendida",
        "Total Ingresos",
    ];
    for (i, h) in headers.iter().enumerate() {
        sheet.write_string_with_format(0, i as u16, *h, &header_fmt)?;
    }

    let mut stmt = db.prepare(&format!(
        "SELECT p.name, COALESCE(c.name, 'General'), SUM(oi.quantity), SUM(oi.quantity * oi.unit_price - oi.discount) \
         FROM order_items oi \
         JOIN products p ON p.id = oi.product_id \
         LEFT JOIN categories c ON c.id = p.category_id \
         JOIN orders o ON o.id = oi.order_id \
         WHERE {} AND o.created_at >= ?1 AND o.created_at <= ?2 \
         GROUP BY oi.product_id ORDER BY SUM(oi.quantity) DESC",
        STATUS_FILTER
    )).map_err(|e| XlsxError::ParameterError(e.to_string()))?;

    let rows: Vec<(String, String, f64, f64)> = stmt
        .query_map(rusqlite::params![from, to], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })
        .map_err(|e| XlsxError::ParameterError(e.to_string()))?
        .filter_map(|r| r.ok())
        .collect();

    for (row_idx, (name, category, qty, revenue)) in rows.iter().enumerate() {
        let r = (row_idx + 1) as u32;
        sheet.write_string(r, 0, name)?;
        sheet.write_string(r, 1, category)?;
        sheet.write_number_with_format(r, 2, *qty, &number_fmt)?;
        sheet.write_number_with_format(r, 3, *revenue, &currency_fmt)?;
    }

    sheet.set_column_width(0, 30.0)?;
    sheet.set_column_width(1, 18.0)?;
    sheet.set_column_width(2, 18.0)?;
    sheet.set_column_width(3, 18.0)?;

    Ok(())
}

fn write_pagos_sheet(
    db: &rusqlite::Connection,
    workbook: &mut Workbook,
    from: &str,
    to: &str,
) -> Result<(), XlsxError> {
    let header_fmt = header_format();
    let currency_fmt = currency_format();
    let sheet = workbook.add_worksheet();
    sheet.set_name("Pagos")?;

    let headers = vec![
        "Fecha",
        "Orden ID",
        "Método",
        "Monto",
        "Referencia",
        "Cajero",
    ];
    for (i, h) in headers.iter().enumerate() {
        sheet.write_string_with_format(0, i as u16, *h, &header_fmt)?;
    }

    let mut stmt = db.prepare(&format!(
        "SELECT p.created_at, p.order_id, p.type, p.amount, COALESCE(p.reference, ''), COALESCE(u.name, p.user_id) \
         FROM payments p \
         JOIN orders o ON o.id = p.order_id \
         LEFT JOIN users u ON u.id = p.user_id \
         WHERE {} AND o.created_at >= ?1 AND o.created_at <= ?2 \
         ORDER BY p.created_at DESC",
        STATUS_FILTER
    )).map_err(|e| XlsxError::ParameterError(e.to_string()))?;

    let rows: Vec<(String, String, String, f64, String, String)> = stmt
        .query_map(rusqlite::params![from, to], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
            ))
        })
        .map_err(|e| XlsxError::ParameterError(e.to_string()))?
        .filter_map(|r| r.ok())
        .collect();

    for (row_idx, (created_at, order_id, payment_type, amount, reference, cashier)) in
        rows.iter().enumerate()
    {
        let r = (row_idx + 1) as u32;
        sheet.write_string(r, 0, created_at)?;
        sheet.write_string(r, 1, order_id)?;
        sheet.write_string(r, 2, payment_type)?;
        sheet.write_number_with_format(r, 3, *amount, &currency_fmt)?;
        sheet.write_string(r, 4, reference)?;
        sheet.write_string(r, 5, cashier)?;
    }

    sheet.set_column_width(0, 20.0)?;
    sheet.set_column_width(1, 22.0)?;
    sheet.set_column_width(2, 16.0)?;
    sheet.set_column_width(3, 14.0)?;
    sheet.set_column_width(4, 20.0)?;
    sheet.set_column_width(5, 18.0)?;

    Ok(())
}

fn write_resumen_sheet(
    db: &rusqlite::Connection,
    workbook: &mut Workbook,
    from: &str,
    to: &str,
) -> Result<(), XlsxError> {
    let header_fmt = header_format();
    let currency_fmt = currency_format();
    let number_fmt = number_format();
    let sheet = workbook.add_worksheet();
    sheet.set_name("Resumen")?;

    let headers = vec!["Métrica", "Valor"];
    for (i, h) in headers.iter().enumerate() {
        sheet.write_string_with_format(0, i as u16, *h, &header_fmt)?;
    }

    const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";

    let total_sales: f64 = db.query_row(
        &format!("SELECT COALESCE(SUM(CASE WHEN NOT ({}) THEN o.total ELSE 0 END), 0) FROM orders o WHERE {} AND o.created_at >= ?1 AND o.created_at <= ?2", TIQ_ONLY, STATUS_FILTER),
        rusqlite::params![from, to],
        |r| r.get(0)
    ).unwrap_or(0.0);

    let order_count: i64 = db.query_row(
        &format!("SELECT COUNT(*) FROM orders o WHERE {} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2", STATUS_FILTER, TIQ_ONLY),
        rusqlite::params![from, to],
        |r| r.get(0)
    ).unwrap_or(0);

    let tiquetera_total: f64 = db.query_row(
        &format!("SELECT COALESCE(SUM(CASE WHEN {} THEN o.total ELSE 0 END), 0) FROM orders o WHERE {} AND o.created_at >= ?1 AND o.created_at <= ?2", TIQ_ONLY, STATUS_FILTER),
        rusqlite::params![from, to],
        |r| r.get(0)
    ).unwrap_or(0.0);

    let tiquetera_count: i64 = db.query_row(
        &format!("SELECT COUNT(*) FROM orders o WHERE {} AND {} AND o.created_at >= ?1 AND o.created_at <= ?2", TIQ_ONLY, STATUS_FILTER),
        rusqlite::params![from, to],
        |r| r.get(0)
    ).unwrap_or(0);

    let total_delivery: f64 = db.query_row(
        &format!("SELECT COALESCE(SUM(delivery_fee), 0) FROM orders o WHERE {} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2", STATUS_FILTER, TIQ_ONLY),
        rusqlite::params![from, to],
        |r| r.get(0)
    ).unwrap_or(0.0);

    let total_containers: f64 = db.query_row(
        &format!("SELECT COALESCE(SUM(container_fee), 0) FROM orders o WHERE {} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2", STATUS_FILTER, TIQ_ONLY),
        rusqlite::params![from, to],
        |r| r.get(0)
    ).unwrap_or(0.0);

    let total_discount: f64 = db.query_row(
        &format!("SELECT COALESCE(SUM(discount), 0) FROM orders o WHERE {} AND NOT ({}) AND o.created_at >= ?1 AND o.created_at <= ?2", STATUS_FILTER, TIQ_ONLY),
        rusqlite::params![from, to],
        |r| r.get(0)
    ).unwrap_or(0.0);

    // IVA is disabled; kept at 0 explicitly for consistency.
    let total_iva: f64 = 0.0;

    let (cash, card, transfer, other): (f64, f64, f64, f64) = db.query_row(
        &format!("WITH order_payment_totals AS ( \
         SELECT o.id AS order_id, o.total AS order_total, SUM(p.amount) AS paid_total \
         FROM orders o JOIN payments p ON p.order_id = o.id \
         WHERE o.{} AND o.created_at >= ?1 AND o.created_at <= ?2 \
         GROUP BY o.id), \
         effective_payments AS ( \
         SELECT p.type, \
         CASE WHEN opt.paid_total > opt.order_total THEN p.amount * opt.order_total / opt.paid_total ELSE p.amount END AS effective_amount \
         FROM payments p JOIN order_payment_totals opt ON opt.order_id = p.order_id \
         WHERE p.type NOT IN ('tiquetera')) \
         SELECT COALESCE(SUM(CASE WHEN type = 'efectivo' THEN effective_amount ELSE 0 END),0), \
         COALESCE(SUM(CASE WHEN type IN ('tarjeta_debito','tarjeta_credito') THEN effective_amount ELSE 0 END),0), \
         COALESCE(SUM(CASE WHEN type = 'transferencia' THEN effective_amount ELSE 0 END),0), \
         COALESCE(SUM(CASE WHEN type NOT IN ('efectivo','tarjeta_debito','tarjeta_credito','transferencia','tiquetera') THEN effective_amount ELSE 0 END),0) \
         FROM effective_payments", STATUS_FILTER),
        rusqlite::params![from, to],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
    ).unwrap_or((0.0, 0.0, 0.0, 0.0));

    let total_expenses: f64 = db.query_row(
        "SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE type = 'egreso_manual' AND created_at >= ?1 AND created_at <= ?2",
        rusqlite::params![from, to],
        |r| r.get(0)
    ).unwrap_or(0.0);

    let total_manual_income: f64 = db.query_row(
        "SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE type = 'ingreso_manual' AND created_at >= ?1 AND created_at <= ?2",
        rusqlite::params![from, to],
        |r| r.get(0)
    ).unwrap_or(0.0);

    let rows: Vec<(&str, f64, bool)> = vec![
        ("Total Ventas", total_sales, true),
        ("Nro. Órdenes", order_count as f64, false),
        (
            "Ticket Promedio",
            if order_count > 0 {
                total_sales / order_count as f64
            } else {
                0.0
            },
            true,
        ),
        ("Total IVA", total_iva, true),
        ("Total Descuentos", total_discount, true),
        ("Total Domicilios", total_delivery, true),
        ("Total Recipientes", total_containers, true),
        ("Ventas Tiquetera", tiquetera_total, true),
        ("Órdenes Tiquetera", tiquetera_count as f64, false),
        ("Efectivo", cash, true),
        ("Tarjetas", card, true),
        ("Transferencias", transfer, true),
        ("Otros Pagos", other, true),
        ("Gastos Manuales", total_expenses, true),
        ("Ingresos Manuales", total_manual_income, true),
    ];

    for (row_idx, (label, value, is_currency)) in rows.iter().enumerate() {
        let r = (row_idx + 1) as u32;
        sheet.write_string(r, 0, *label)?;
        if *is_currency {
            sheet.write_number_with_format(r, 1, *value, &currency_fmt)?;
        } else {
            sheet.write_number_with_format(r, 1, *value, &number_fmt)?;
        }
    }

    sheet.set_column_width(0, 24.0)?;
    sheet.set_column_width(1, 18.0)?;

    Ok(())
}
