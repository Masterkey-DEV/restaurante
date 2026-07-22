use axum::{
    extract::{Path, State},
    Json,
};
use serde_json::json;

use super::audit::log_audit;
use super::cash_register::recalc_single;
use super::orders;
use crate::auth::{require_role, AuthUser};
use crate::db::Database;
use crate::models::*;
use crate::ws::{self, broadcast_event};
use crate::AppState;
use chrono::Utc;

pub async fn get_order_payments(
    State(state): State<AppState>,
    Path(order_id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare("SELECT id, order_id, type, amount, reference, user_id, created_at FROM payments WHERE order_id = ?1").map_err(|e| err(&e))?;
    let payments: Vec<Payment> = stmt
        .query_map([&order_id], |row| {
            Ok(Payment {
                id: row.get(0)?,
                order_id: row.get(1)?,
                payment_type: row.get(2)?,
                amount: row.get(3)?,
                reference: row.get(4)?,
                user_id: row.get(5)?,
                created_at: row.get(6)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    Ok(Json(json!(payments)))
}

pub async fn create_payment(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<CreatePaymentRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let mut db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let now = Database::now();

    let is_tiquetera = req.payment_type.to_lowercase() == "tiquetera";
    if req.amount <= 0.0 && !is_tiquetera {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "El monto del pago debe ser mayor a cero".into(),
            }),
        ));
    }

    let tiquetera_user_id = req.reference.clone();
    let mut tiquetera_user_name: Option<String> = None;
    if is_tiquetera {
        tiquetera_user_name = Some(validate_tiquetera_user(&db, tiquetera_user_id.as_deref())?);
    }

    let order_total: f64 = db
        .query_row(
            "SELECT total FROM orders WHERE id = ?1",
            [&req.order_id],
            |r| r.get(0),
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Pedido no encontrado".into(),
                }),
            )
        })?;
    let paid_so_far: f64 = db
        .query_row(
            "SELECT COALESCE(SUM(amount),0) FROM payments WHERE order_id = ?1",
            [&req.order_id],
            |r| r.get(0),
        )
        .unwrap_or(0.0);

    if paid_so_far + req.amount > order_total {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: format!(
                    "El pago excede el total. Pendiente: ${:.0}",
                    order_total - paid_so_far
                ),
            }),
        ));
    }

    let payment_reference = if is_tiquetera {
        tiquetera_user_name
            .clone()
            .or(req.reference.clone())
            .unwrap_or_default()
    } else {
        req.reference.clone().unwrap_or_default()
    };

    // Atomic transaction for payment + tiquetera usage + downstream effects.
    let tx = db.transaction().map_err(|e| err(&e))?;

    tx.execute(
        "INSERT INTO payments (id, order_id, type, amount, reference, user_id, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
        rusqlite::params![id, req.order_id, req.payment_type, req.amount, payment_reference, user.user_id, now],
    ).map_err(|e| err(&e))?;

    if is_tiquetera {
        record_tiquetera_usage(
            &tx,
            tiquetera_user_id.as_deref().unwrap(),
            &req.order_id,
            &now,
        )?;
    }

    let new_paid = paid_so_far + req.amount;
    let mut change = 0.0;
    if new_paid >= order_total {
        orders::recalc_order_total(&tx, &req.order_id);
        let final_order_total: f64 = tx
            .query_row(
                "SELECT total FROM orders WHERE id = ?1",
                [&req.order_id],
                |r| r.get(0),
            )
            .unwrap_or(order_total);
        change = if new_paid > final_order_total {
            ((new_paid - final_order_total) * 100.0).round() / 100.0
        } else {
            0.0
        };
        tx.execute(
            "UPDATE orders SET status = 'LISTO', ready_at = ?1 WHERE id = ?2",
            rusqlite::params![&now, &req.order_id],
        )
        .ok();
        tx.execute(
            "UPDATE order_items SET status = 'listo' WHERE order_id = ?1 AND status NOT IN ('listo','entregado','cancelado')",
            [&req.order_id],
        )
        .ok();
        orders::deduct_stock_for_order(&tx, &req.order_id, &user.user_id);
        set_order_tables_status(&tx, &req.order_id, "pendiente_pago");
        create_invoice(
            &tx,
            &req.order_id,
            &now,
            &req.customer_name,
            &req.customer_document_type,
            &req.customer_document_number,
            &req.customer_email,
            &req.customer_phone,
            &req.customer_address,
        );
    }

    tx.commit().map_err(|e| err(&e))?;

    let new_values = json!({ "order_id": req.order_id, "type": req.payment_type, "amount": req.amount, "reference": payment_reference, "change": change });
    log_audit(
        &db,
        Some(&user.user_id),
        "pago",
        "orden",
        Some(&req.order_id),
        None,
        Some(&new_values.to_string()),
    );

    recalc_single(&db, None);
    ws::broadcast_register(&state, "");
    broadcast_event(&state, "data_changed", "");

    Ok(Json(
        json!({ "id": id, "order_id": req.order_id, "type": req.payment_type, "amount": req.amount, "reference": payment_reference, "user_id": user.user_id, "created_at": now, "change": change }),
    ))
}

pub async fn create_mixed_payment(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<MixedPaymentRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let mut db = state.db.conn.lock().unwrap();
    let now = Database::now();

    let order_total: f64 = db
        .query_row(
            "SELECT total FROM orders WHERE id = ?1",
            [&req.order_id],
            |r| r.get(0),
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Pedido no encontrado".into(),
                }),
            )
        })?;
    let paid_so_far: f64 = db
        .query_row(
            "SELECT COALESCE(SUM(amount),0) FROM payments WHERE order_id = ?1",
            [&req.order_id],
            |r| r.get(0),
        )
        .unwrap_or(0.0);

    // Validate splits and tiquetera users
    let mut has_non_zero = false;
    let mut tiquetera_names: std::collections::HashMap<String, String> =
        std::collections::HashMap::new();
    for split in &req.splits {
        let is_tiquetera = split.payment_type.to_lowercase() == "tiquetera";
        if split.amount < 0.0 {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "Los montos de pago no pueden ser negativos".into(),
                }),
            ));
        }
        if is_tiquetera {
            let name = validate_tiquetera_user(&db, split.tiquetera_user_id.as_deref())?;
            if let Some(ref tid) = split.tiquetera_user_id {
                tiquetera_names.insert(tid.clone(), name);
            }
        }
        if split.amount > 0.0 {
            has_non_zero = true;
        }
    }
    if !has_non_zero
        && !req
            .splits
            .iter()
            .any(|s| s.payment_type.to_lowercase() == "tiquetera" && s.amount >= 0.0)
    {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Debe ingresar al menos un pago".into(),
            }),
        ));
    }
    // Pure tiquetera with zero amount is not a valid payment
    if req.splits.iter().all(|s| s.amount == 0.0) {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Debe ingresar al menos un pago con monto mayor a cero".into(),
            }),
        ));
    }

    let split_total: f64 = req.splits.iter().map(|s| s.amount).sum();
    let new_paid = paid_so_far + split_total;

    // Reject incomplete payments
    if new_paid + 1e-6 < order_total {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: format!("Pago incompleto: falta ${:.0}", order_total - new_paid),
            }),
        ));
    }

    // Atomic transaction: payments, tiquetera usages, stock, invoice.
    let tx = db.transaction().map_err(|e| err(&e))?;
    let mut change = 0.0;

    let mut payments = Vec::new();
    for split in &req.splits {
        if split.amount <= 0.0 {
            continue;
        }
        let id = Database::generate_id();
        let is_tiquetera = split.payment_type.to_lowercase() == "tiquetera";
        let reference = if is_tiquetera {
            split
                .reference
                .clone()
                .or(split
                    .tiquetera_user_id
                    .as_ref()
                    .and_then(|tid| tiquetera_names.get(tid).cloned()))
                .unwrap_or_default()
        } else {
            split.reference.clone().unwrap_or_default()
        };
        tx.execute(
            "INSERT INTO payments (id, order_id, type, amount, reference, user_id, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
            rusqlite::params![id, req.order_id, split.payment_type, split.amount, reference, user.user_id, now],
        ).map_err(|e| err(&e))?;
        payments.push(Payment {
            id,
            order_id: req.order_id.clone(),
            payment_type: split.payment_type.clone(),
            amount: split.amount,
            reference: Some(reference),
            user_id: user.user_id.clone(),
            created_at: now.clone(),
        });
    }

    // Record tiquetera usages after successful payment insertions
    for split in &req.splits {
        if split.payment_type.to_lowercase() == "tiquetera" && split.amount > 0.0 {
            if let Some(ref tid) = split.tiquetera_user_id {
                record_tiquetera_usage(&tx, tid, &req.order_id, &now)?;
            }
        }
    }

    if new_paid >= order_total {
        orders::recalc_order_total(&tx, &req.order_id);
        let final_order_total: f64 = tx
            .query_row(
                "SELECT total FROM orders WHERE id = ?1",
                [&req.order_id],
                |r| r.get(0),
            )
            .unwrap_or(order_total);
        change = if new_paid > final_order_total {
            ((new_paid - final_order_total) * 100.0).round() / 100.0
        } else {
            0.0
        };
        tx.execute(
            "UPDATE orders SET status = 'LISTO', ready_at = ?1 WHERE id = ?2",
            rusqlite::params![&now, &req.order_id],
        )
        .ok();
        tx.execute(
            "UPDATE order_items SET status = 'listo' WHERE order_id = ?1 AND status NOT IN ('listo','entregado','cancelado')",
            [&req.order_id],
        )
        .ok();
        orders::deduct_stock_for_order(&tx, &req.order_id, &user.user_id);
        set_order_tables_status(&tx, &req.order_id, "pendiente_pago");
        create_invoice(
            &tx,
            &req.order_id,
            &now,
            &req.customer_name,
            &req.customer_document_type,
            &req.customer_document_number,
            &req.customer_email,
            &req.customer_phone,
            &req.customer_address,
        );
    }

    tx.commit().map_err(|e| err(&e))?;

    let new_values = json!({ "order_id": req.order_id, "change": change, "splits": req.splits });
    log_audit(
        &db,
        Some(&user.user_id),
        "pago",
        "orden",
        Some(&req.order_id),
        None,
        Some(&new_values.to_string()),
    );

    recalc_single(&db, None);
    ws::broadcast_register(&state, "");
    broadcast_event(&state, "data_changed", "");

    Ok(Json(json!({ "payments": payments, "change": change })))
}

// ── Helpers ──

fn set_order_tables_status(db: &rusqlite::Connection, order_id: &str, status: &str) {
    db.execute(
        "UPDATE tables SET status = ?1 WHERE id IN (SELECT table_id FROM order_tables WHERE order_id = ?2)",
        rusqlite::params![status, order_id],
    ).ok();
}

fn create_invoice(
    db: &rusqlite::Connection,
    order_id: &str,
    now: &str,
    cn: &Option<String>,
    cdt: &Option<String>,
    cdn: &Option<String>,
    ce: &Option<String>,
    cp: &Option<String>,
    ca: &Option<String>,
) {
    let exists: bool = db
        .query_row(
            "SELECT COUNT(*) > 0 FROM invoices WHERE order_id = ?1",
            [order_id],
            |r| r.get(0),
        )
        .unwrap_or(false);
    if exists {
        return;
    }
    let (order_subtotal, order_iva, order_discount, order_delivery_fee, order_container_fee, order_total): (f64, f64, f64, f64, f64, f64) = match db.query_row(
        "SELECT subtotal, iva, discount, delivery_fee, container_fee, total FROM orders WHERE id = ?1",
        [order_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
    ) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("create_invoice: no se pudo leer orden {}: {}", order_id, e);
            return;
        }
    };
    let invoice_id = Database::generate_id();
    let invoice_num = format!("INV-{}", chrono::Utc::now().timestamp_millis());

    db.execute(
        "INSERT INTO invoices (id, order_id, invoice_number, customer_name, customer_document_type, customer_document_number, customer_email, customer_phone, customer_address, subtotal, iva, iva_total, discount, delivery_fee, container_fee, total, status, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,'emitida',?17)",
        rusqlite::params![invoice_id, order_id, invoice_num, cn, cdt, cdn, ce, cp, ca, order_subtotal, order_iva, order_iva, order_discount, order_delivery_fee, order_container_fee, order_total, now],
    ).ok();

    let mut is = db.prepare("SELECT oi.product_id, oi.quantity, oi.unit_price, p.name FROM order_items oi LEFT JOIN products p ON oi.product_id = p.id WHERE oi.order_id = ?1").unwrap();
    let items: Vec<(String, i32, f64, Option<String>)> = is
        .query_map([order_id], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })
        .unwrap()
        .filter_map(|r| r.ok())
        .collect();
    for (pid, qty, price, pname) in &items {
        let ii_id = Database::generate_id();
        let amt = *qty as f64 * price;
        // IVA temporarily disabled until DIAN integration
        let iva_pct: f64 = 0.0;
        db.execute(
            "INSERT INTO invoice_items (id, invoice_id, product_id, description, quantity, unit_price, iva_percentage, iva_amount, subtotal) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            rusqlite::params![ii_id, invoice_id, pid, pname.as_deref().unwrap_or("Producto"), qty, price, iva_pct, 0.0, amt],
        ).ok();
    }
    db.execute(
        "UPDATE invoices SET email_sent = 1, sent_at = ?1 WHERE id = ?2",
        rusqlite::params![now, invoice_id],
    ).ok();
}

fn validate_tiquetera_user(
    db: &rusqlite::Connection,
    tiquetera_user_id: Option<&str>,
) -> Result<String, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let tid = tiquetera_user_id.ok_or((
        axum::http::StatusCode::BAD_REQUEST,
        Json(ErrorResponse {
            error: "Debe seleccionar un usuario de tiquetera".into(),
        }),
    ))?;

    let user: (String, i32, i32, i32) = db
        .query_row(
            "SELECT name, meals_total, meals_used, active FROM tiquetera_users WHERE id = ?1",
            [tid],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "Usuario de tiquetera no encontrado".into(),
                }),
            )
        })?;

    if user.3 == 0 {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: format!("El usuario de tiquetera '{}' está inactivo", user.0),
            }),
        ));
    }
    if user.1 <= 0 {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: format!(
                    "El usuario de tiquetera '{}' no tiene un plan activo",
                    user.0
                ),
            }),
        ));
    }
    if user.2 >= user.1 {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: format!(
                    "El usuario de tiquetera '{}' ya consumió todos sus almuerzos ({} / {})",
                    user.0, user.2, user.1
                ),
            }),
        ));
    }
    Ok(user.0)
}

fn record_tiquetera_usage(
    db: &rusqlite::Connection,
    tiquetera_user_id: &str,
    order_id: &str,
    now: &str,
) -> Result<(), (axum::http::StatusCode, Json<ErrorResponse>)> {
    let usage_id = Database::generate_id();
    let meal_date = Utc::now().to_rfc3339();
    db.execute(
        "UPDATE tiquetera_users SET meals_used = meals_used + 1 WHERE id = ?1",
        [tiquetera_user_id],
    )
    .map_err(|e| err(&e))?;
    db.execute(
        "INSERT INTO tiquetera_usages (id, tiquetera_user_id, order_id, meal_date, created_at) VALUES (?1,?2,?3,?4,?5)",
        rusqlite::params![usage_id, tiquetera_user_id, order_id, meal_date, now],
    ).map_err(|e| err(&e))?;
    Ok(())
}

fn err(e: &rusqlite::Error) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (
        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
        Json(ErrorResponse {
            error: e.to_string(),
        }),
    )
}
