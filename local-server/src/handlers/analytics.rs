use axum::{
    extract::{Query, State},
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::auth::{require_role, AuthUser};
use crate::db::Database;
use crate::models::*;
use crate::AppState;

const STATUS_FILTER: &str =
    "status IN ('PAGADO','EN_COLA_COCINA','EN_PREPARACION','LISTO','ENTREGADO','FINALIZADO')";
const TIQ_ONLY: &str = "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type = 'tiquetera') AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.type != 'tiquetera')";

#[derive(Deserialize)]
pub struct AnalyticsQuery {
    pub date: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
}

pub async fn get_daily_summary(
    State(state): State<AppState>,
    Query(q): Query<AnalyticsQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let date = q
        .date
        .unwrap_or_else(|| chrono::Utc::now().format("%Y-%m-%d").to_string());

    let summary = db.query_row(
        "SELECT id, summary_date, total_sales, total_orders, avg_ticket, total_iva, total_discount, \
         cash_orders, card_orders, transfer_orders, other_payment_orders, \
         cash_total, card_total, transfer_total, other_payment_total, \
         total_expenses, total_manual_income, peak_hour, peak_hour_sales, \
         active_cash_registers, closed_cash_registers, total_counted_cash, total_expected_cash, cash_difference \
         FROM analytics_daily_summary WHERE summary_date = ?1",
        [&date], |row| Ok(AnalyticsDailySummary {
            id: row.get(0)?, summary_date: row.get(1)?, total_sales: row.get(2)?, total_orders: row.get(3)?,
            avg_ticket: row.get(4)?, total_iva: row.get(5)?, total_discount: row.get(6)?,
            cash_orders: row.get(7)?, card_orders: row.get(8)?, transfer_orders: row.get(9)?,
            other_payment_orders: row.get(10)?, cash_total: row.get(11)?, card_total: row.get(12)?,
            transfer_total: row.get(13)?, other_payment_total: row.get(14)?,
            total_expenses: row.get(15)?, total_manual_income: row.get(16)?,
            peak_hour: row.get(17)?, peak_hour_sales: row.get(18)?,
            active_cash_registers: row.get(19)?, closed_cash_registers: row.get(20)?,
            total_counted_cash: row.get(21)?, total_expected_cash: row.get(22)?, cash_difference: row.get(23)?,
        }),
    ).ok();

    Ok(Json(json!(summary)))
}

pub async fn get_range(
    State(state): State<AppState>,
    Query(q): Query<AnalyticsQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let from = q.from.as_deref().unwrap_or("");
    let to = q.to.as_deref().unwrap_or("");

    if from.is_empty() || to.is_empty() {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "from y to requeridos".into(),
            }),
        ));
    }

    let mut stmt = db.prepare(
        "SELECT id, summary_date, total_sales, total_orders, avg_ticket, total_iva, total_discount, \
         cash_orders, card_orders, transfer_orders, other_payment_orders, \
         cash_total, card_total, transfer_total, other_payment_total, \
         total_expenses, total_manual_income, peak_hour, peak_hour_sales, \
         active_cash_registers, closed_cash_registers, total_counted_cash, total_expected_cash, cash_difference \
         FROM analytics_daily_summary WHERE summary_date >= ?1 AND summary_date <= ?2 ORDER BY summary_date ASC"
    ).map_err(|e| err(&e))?;

    let summaries: Vec<AnalyticsDailySummary> = stmt
        .query_map([from, to], |row| {
            Ok(AnalyticsDailySummary {
                id: row.get(0)?,
                summary_date: row.get(1)?,
                total_sales: row.get(2)?,
                total_orders: row.get(3)?,
                avg_ticket: row.get(4)?,
                total_iva: row.get(5)?,
                total_discount: row.get(6)?,
                cash_orders: row.get(7)?,
                card_orders: row.get(8)?,
                transfer_orders: row.get(9)?,
                other_payment_orders: row.get(10)?,
                cash_total: row.get(11)?,
                card_total: row.get(12)?,
                transfer_total: row.get(13)?,
                other_payment_total: row.get(14)?,
                total_expenses: row.get(15)?,
                total_manual_income: row.get(16)?,
                peak_hour: row.get(17)?,
                peak_hour_sales: row.get(18)?,
                active_cash_registers: row.get(19)?,
                closed_cash_registers: row.get(20)?,
                total_counted_cash: row.get(21)?,
                total_expected_cash: row.get(22)?,
                cash_difference: row.get(23)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(Json(json!(summaries)))
}

pub async fn get_hourly(
    State(state): State<AppState>,
    Query(q): Query<AnalyticsQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let date = q
        .date
        .unwrap_or_else(|| chrono::Utc::now().format("%Y-%m-%d").to_string());

    let mut stmt = db
        .prepare(
            "SELECT id, hour, sales_date, total, order_count, avg_ticket \
         FROM analytics_hourly_sales WHERE sales_date = ?1 ORDER BY hour ASC",
        )
        .map_err(|e| err(&e))?;

    let sales: Vec<AnalyticsHourlySales> = stmt
        .query_map([&date], |row| {
            Ok(AnalyticsHourlySales {
                id: row.get(0)?,
                hour: row.get(1)?,
                sales_date: row.get(2)?,
                total: row.get(3)?,
                order_count: row.get(4)?,
                avg_ticket: row.get(5)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(Json(json!(sales)))
}

pub async fn refresh_analytics(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<AnalyticsQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    let date = q
        .date
        .unwrap_or_else(|| chrono::Utc::now().format("%Y-%m-%d").to_string());

    // Compute daily summary
    // Use orders.created_at and orders.total as single source of truth (same as reports).
    // Exclude tiquetera-only (prepaid meal plans) and non-valid statuses.
    let total_sales: f64 = db.query_row(
        &format!("SELECT COALESCE(SUM(o.total),0) FROM orders o WHERE date(o.created_at) = ?1 AND {} AND NOT ({})", STATUS_FILTER, TIQ_ONLY),
        [&date], |r| r.get(0),
    ).unwrap_or(0.0);

    let total_orders: i64 = db.query_row(
        &format!("SELECT COUNT(DISTINCT o.id) FROM orders o WHERE date(o.created_at) = ?1 AND {} AND NOT ({})", STATUS_FILTER, TIQ_ONLY),
        [&date], |r| r.get(0),
    ).unwrap_or(0);

    let avg_ticket = if total_orders > 0 {
        total_sales / total_orders as f64
    } else {
        0.0
    };

    // Payment-method breakdowns: allocate the actual sale amount per order to each payment
    // method, subtracting the change (vuelto) proportionally so totals match sales.
    let payment_method_sql = |method_filter: &str| {
        format!(
            "WITH order_payment_totals AS ( \
             SELECT o.id AS order_id, o.total AS order_total, SUM(p.amount) AS paid_total \
             FROM orders o JOIN payments p ON p.order_id = o.id \
             WHERE date(o.created_at) = ?1 AND o.{} AND NOT ({}) \
             GROUP BY o.id), \
             effective_payments AS ( \
             SELECT p.id, p.type, \
             CASE WHEN opt.paid_total > opt.order_total THEN p.amount * opt.order_total / opt.paid_total ELSE p.amount END AS effective_amount \
             FROM payments p JOIN order_payment_totals opt ON opt.order_id = p.order_id \
             WHERE {method_filter}) \
             SELECT COUNT(DISTINCT id), COALESCE(SUM(effective_amount),0) FROM effective_payments",
            STATUS_FILTER, TIQ_ONLY
        )
    };

    let cash_data: (i64, f64) = db
        .query_row(
            &payment_method_sql("p.type = 'efectivo'"),
            [&date],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap_or((0, 0.0));

    let card_data: (i64, f64) = db.query_row(
        &payment_method_sql("p.type IN ('tarjeta_debito','tarjeta_credito')"),
        [&date], |r| Ok((r.get(0)?, r.get(1)?)),
    ).unwrap_or((0, 0.0));

    let transfer_data: (i64, f64) = db.query_row(
        &payment_method_sql("p.type = 'transferencia'"),
        [&date], |r| Ok((r.get(0)?, r.get(1)?)),
    ).unwrap_or((0, 0.0));

    let other_data: (i64, f64) = db.query_row(
        &payment_method_sql("p.type NOT IN ('efectivo','tarjeta_debito','tarjeta_credito','transferencia','tiquetera')"),
        [&date], |r| Ok((r.get(0)?, r.get(1)?)),
    ).unwrap_or((0, 0.0));

    let total_expenses: f64 = db.query_row(
        "SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE type = 'egreso_manual' AND date(created_at) = ?1",
        [&date], |r| r.get(0),
    ).unwrap_or(0.0);

    let total_manual_income: f64 = db.query_row(
        "SELECT COALESCE(SUM(amount),0) FROM cash_register_movements WHERE type = 'ingreso_manual' AND date(created_at) = ?1",
        [&date], |r| r.get(0),
    ).unwrap_or(0.0);

    // IVA is intentionally disabled; keep column at 0 but record discount.
    let total_iva: f64 = 0.0;
    let total_discount: f64 = db.query_row(
        &format!("SELECT COALESCE(SUM(o.discount),0) FROM orders o WHERE date(o.created_at) = ?1 AND {} AND NOT ({})", STATUS_FILTER, TIQ_ONLY),
        [&date], |r| r.get(0),
    ).unwrap_or(0.0);

    // Peak hour from the hourly sales we are about to store.
    let peak_hour: Option<i32> = db.query_row(
        &format!("SELECT strftime('%H', o.created_at) AS h, COALESCE(SUM(o.total),0) AS s FROM orders o WHERE date(o.created_at) = ?1 AND {} AND NOT ({}) GROUP BY h ORDER BY s DESC LIMIT 1", STATUS_FILTER, TIQ_ONLY),
        [&date], |r| {
            let h: String = r.get(0)?;
            Ok(h.parse::<i32>().unwrap_or(0))
        },
    ).ok();
    let peak_hour_sales: f64 = db.query_row(
        &format!("SELECT COALESCE(SUM(o.total),0) FROM orders o WHERE date(o.created_at) = ?1 AND {} AND NOT ({}) AND strftime('%H', o.created_at) = ?2", STATUS_FILTER, TIQ_ONLY),
        [&date, &format!("{:02}", peak_hour.unwrap_or(0))], |r| r.get(0),
    ).unwrap_or(0.0);

    // Cash register statistics for the day.
    let (active_regs, closed_regs, total_counted, total_expected, total_diff): (i64, i64, f64, f64, f64) = db.query_row(
        "SELECT COUNT(CASE WHEN status = 'abierta' THEN 1 END), COUNT(CASE WHEN status = 'cerrada' THEN 1 END), COALESCE(SUM(counted_cash),0), COALESCE(SUM(expected_cash),0), COALESCE(SUM(difference),0) FROM cash_registers WHERE date(opened_at) = ?1",
        [&date], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    ).unwrap_or((0, 0, 0.0, 0.0, 0.0));

    // UPSERT daily summary
    db.execute(
        "INSERT OR REPLACE INTO analytics_daily_summary \
         (id, summary_date, total_sales, total_orders, avg_ticket, total_iva, total_discount, \
          cash_orders, card_orders, transfer_orders, other_payment_orders, \
          cash_total, card_total, transfer_total, other_payment_total, \
          total_expenses, total_manual_income, peak_hour, peak_hour_sales, \
          active_cash_registers, closed_cash_registers, total_counted_cash, total_expected_cash, cash_difference) \
          VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24)",
        rusqlite::params![
            Database::generate_id(), date, total_sales, total_orders, avg_ticket,
            total_iva, total_discount,
            cash_data.0, card_data.0, transfer_data.0, other_data.0,
            cash_data.1, card_data.1, transfer_data.1, other_data.1,
            total_expenses, total_manual_income,
            peak_hour, peak_hour_sales,
            active_regs, closed_regs, total_counted, total_expected, total_diff,
        ],
    ).ok();

    // Compute hourly sales using orders as single source of truth
    for hour in 0..24 {
        let h_str = format!("{:02}", hour);
        let hour_sales: f64 = db.query_row(
            &format!("SELECT COALESCE(SUM(o.total),0) FROM orders o WHERE date(o.created_at) = ?1 AND {} AND NOT ({}) AND strftime('%H', o.created_at) = ?2", STATUS_FILTER, TIQ_ONLY),
            [&date, &h_str], |r| r.get(0),
        ).unwrap_or(0.0);

        let hour_count: i64 = db.query_row(
            &format!("SELECT COUNT(DISTINCT o.id) FROM orders o WHERE date(o.created_at) = ?1 AND {} AND NOT ({}) AND strftime('%H', o.created_at) = ?2", STATUS_FILTER, TIQ_ONLY),
            [&date, &h_str], |r| r.get(0),
        ).unwrap_or(0);

        let hour_avg = if hour_count > 0 {
            hour_sales / hour_count as f64
        } else {
            0.0
        };

        db.execute(
            "INSERT OR REPLACE INTO analytics_hourly_sales (id, hour, sales_date, total, order_count, avg_ticket) VALUES (?1,?2,?3,?4,?5,?6)",
            rusqlite::params![Database::generate_id(), hour, date, hour_sales, hour_count, hour_avg],
        ).ok();
    }

    Ok(Json(json!({ "success": true })))
}

fn err(e: &rusqlite::Error) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (
        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
        Json(ErrorResponse {
            error: e.to_string(),
        }),
    )
}
