use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::Deserialize;
use serde_json::json;

use super::audit::log_audit;
use super::cash_register::recalc_single;
use super::notifications;
use crate::auth::{require_role, AuthUser};
use crate::db::Database;
use crate::models::*;
use crate::ws::{broadcast_event, broadcast_kitchen};
use crate::AppState;

#[derive(Deserialize)]
pub struct OrderQuery {
    pub page: Option<i64>,
    pub status: Option<String>,
    pub table_id: Option<String>,
}

pub async fn get_orders(
    State(state): State<AppState>,
    Query(q): Query<OrderQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut sql = String::from(
        "SELECT o.id, o.user_id, o.status, o.subtotal, o.discount, o.iva, o.delivery_fee, o.container_fee, o.total, o.notes, o.created_at \
         FROM orders o WHERE 1=1"
    );
    let mut params: Vec<Box<dyn rusqlite::types::ToSql>> = Vec::new();
    if let Some(ref s) = q.status {
        sql.push_str(" AND o.status = ?");
        params.push(Box::new(s.clone()));
    }
    if let Some(ref tid) = q.table_id {
        sql.push_str(" AND EXISTS (SELECT 1 FROM order_tables ot WHERE ot.order_id = o.id AND ot.table_id = ?)");
        params.push(Box::new(tid.clone()));
    }
    sql.push_str(" ORDER BY o.created_at DESC LIMIT 100");

    let mut stmt = db.prepare(&sql).map_err(|e| err(&e))?;
    let param_refs: Vec<&dyn rusqlite::types::ToSql> = params.iter().map(|p| p.as_ref()).collect();
    let orders: Vec<Order> = stmt
        .query_map(param_refs.as_slice(), |row| {
            Ok(Order {
                id: row.get(0)?,
                user_id: row.get(1)?,
                status: row.get(2)?,
                subtotal: row.get(3)?,
                discount: row.get(4)?,
                iva: row.get(5)?,
                delivery_fee: row.get(6)?,
                container_fee: row.get(7)?,
                total: row.get(8)?,
                notes: row.get(9)?,
                created_at: row.get(10)?,
                table_id: None,
                table_ids: None,
                waiter_name: None,
                table_number: None,
                items: None,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let count = orders.len();
    Ok(Json(
        json!({ "data": orders, "count": count, "page": q.page }),
    ))
}

pub async fn get_order(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let order = db.query_row(
        "SELECT o.id, o.user_id, o.status, o.subtotal, o.discount, o.iva, o.delivery_fee, o.container_fee, o.total, o.notes, o.created_at \
         FROM orders o WHERE o.id = ?1",
        [&id], |row| Ok(Order {
            id: row.get(0)?, user_id: row.get(1)?, status: row.get(2)?, subtotal: row.get(3)?,
            discount: row.get(4)?, iva: row.get(5)?, delivery_fee: row.get(6)?, container_fee: row.get(7)?, total: row.get(8)?, notes: row.get(9)?,
            created_at: row.get(10)?, table_id: None, table_ids: None,
            waiter_name: None, table_number: None, items: None,
        }),
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Pedido no encontrado".into() })))?;

    let mut is = db.prepare(
        "SELECT oi.id, oi.order_id, oi.product_id, oi.quantity, oi.unit_price, oi.discount, oi.notes, oi.status, p.name, oi.principle, oi.soup \
         FROM order_items oi LEFT JOIN products p ON oi.product_id = p.id WHERE oi.order_id = ?1"
    ).map_err(|e| err(&e))?;
    let items: Vec<OrderItem> = is
        .query_map([&id], |row| {
            let product_name: Option<String> = row.get(8)?;
            Ok(OrderItem {
                id: row.get(0)?,
                order_id: row.get(1)?,
                product_id: row.get(2)?,
                quantity: row.get(3)?,
                unit_price: row.get(4)?,
                discount: row.get(5)?,
                notes: row.get(6)?,
                status: row.get(7)?,
                principle: row.get(9)?,
                soup: row.get(10)?,
                product_name: product_name.clone(),
                products: product_name.map(|n| crate::models::ProductNameRef { name: n }),
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let tn: Option<i32> = db.query_row(
        "SELECT t.table_number FROM order_tables ot JOIN tables t ON ot.table_id = t.id WHERE ot.order_id = ?1 LIMIT 1",
        [&id], |row| row.get(0),
    ).ok();

    let mut ps = db.prepare("SELECT id, order_id, type, amount, reference, user_id, created_at FROM payments WHERE order_id = ?1").map_err(|e| err(&e))?;
    let payments: Vec<Payment> = ps
        .query_map([&id], |row| {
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

    let inv = db.query_row(
        "SELECT id, order_id, invoice_number, customer_name, customer_document_type, customer_document_number, customer_email, customer_phone, customer_address, subtotal, iva, iva_total, discount, delivery_fee, container_fee, total, status, created_at FROM invoices WHERE order_id = ?1",
        [&id], |row| Ok(Invoice {
            id: row.get(0)?, order_id: row.get(1)?, invoice_number: row.get(2)?, customer_name: row.get(3)?,
            customer_document_type: row.get(4)?, customer_document_number: row.get(5)?, customer_email: row.get(6)?,
            customer_phone: row.get(7)?, customer_address: row.get(8)?, subtotal: row.get(9)?,
            iva: row.get(10)?, iva_total: row.get(11)?, discount: row.get(12)?, delivery_fee: row.get(13)?, container_fee: row.get(14)?, total: row.get(15)?, status: row.get(16)?, created_at: row.get(17)?,
            invoice_items: None,
        }),
    ).ok();

    Ok(Json(json!({
        "id": order.id, "user_id": order.user_id, "status": order.status,
        "subtotal": order.subtotal, "discount": order.discount, "iva": order.iva, "total": order.total,
        "notes": order.notes, "created_at": order.created_at,
        "order_items": items, "payments": payments, "invoices": inv,
        "tables": { "table_number": tn }
    })))
}

pub async fn get_pending_orders(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db.prepare(
        "SELECT o.id, o.status, o.total, o.subtotal, o.iva, o.created_at, o.notes \
         FROM orders o WHERE o.status NOT IN ('FINALIZADO','CANCELADO','REEMBOLSADO') ORDER BY o.created_at DESC LIMIT 100"
    ).map_err(|e| err(&e))?;

    let mut result = Vec::new();
    let rows: Vec<(String, String, f64, f64, f64, String, Option<String>)> = stmt
        .query_map([], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
                row.get(6)?,
            ))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    for (oid, status, total, subtotal, iva, created_at, notes) in &rows {
        let tn: Option<i32> = db.query_row(
            "SELECT t.table_number FROM order_tables ot JOIN tables t ON ot.table_id = t.id WHERE ot.order_id = ?1 LIMIT 1",
            [oid], |row| row.get(0),
        ).ok();

        let mut is = db.prepare(
            "SELECT oi.id, oi.product_id, oi.quantity, oi.unit_price, oi.notes, p.name \
             FROM order_items oi LEFT JOIN products p ON oi.product_id = p.id WHERE oi.order_id = ?1"
        ).map_err(|e| err(&e))?;
        let items: Vec<serde_json::Value> = is.query_map([oid], |row| Ok(json!({
            "id": row.get::<_, String>(0)?, "product_id": row.get::<_, String>(1)?,
            "quantity": row.get::<_, i32>(2)?, "unit_price": row.get::<_, f64>(3)?,
            "notes": row.get::<_, Option<String>>(4)?, "products": { "name": row.get::<_, Option<String>>(5)? }
        }))).map_err(|e| err(&e))?.filter_map(|r| r.ok()).collect();

        result.push(json!({
            "id": oid, "status": status, "total": total, "subtotal": subtotal,
            "iva": iva, "created_at": created_at, "notes": notes,
            "tables": { "table_number": tn },
            "order_tables": if tn.is_some() { json!([{ "table_id": "", "tables": { "table_number": tn } }]) } else { json!([]) },
            "order_items": items
        }));
    }

    Ok(Json(json!(result)))
}

pub async fn create_order(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<CreateOrderRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let order_id = Database::generate_id();
    let now = Database::now();

    // Check cash register is open
    let reg_open: bool = db
        .query_row(
            "SELECT COUNT(*) > 0 FROM cash_registers WHERE status = 'abierta'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(false);
    if !reg_open && req.items.as_ref().map_or(false, |i| !i.is_empty()) {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "No hay caja abierta. Debe abrir caja primero.".into(),
            }),
        ));
    }

    // Validate stock only for products with inventory tracking
    if let Some(items) = &req.items {
        for item in items {
            if let Ok(stock) = db.query_row(
                "SELECT stock_current FROM inventory WHERE product_id = ?1",
                [&item.product_id],
                |r| r.get::<_, f64>(0),
            ) {
                if stock < item.quantity as f64 {
                    return Err((
                        axum::http::StatusCode::BAD_REQUEST,
                        Json(ErrorResponse {
                            error: format!(
                                "Stock insuficiente para {}: disponible {:.0}, necesita {}",
                                item.product_id, stock, item.quantity
                            ),
                        }),
                    ));
                }
            }
        }
    }

    let status = req.status.unwrap_or_else(|| "GENERADO".into());
    let subtotal = req.subtotal.unwrap_or(0.0);
    let discount = req.discount.unwrap_or(0.0);
    let iva = req.iva.unwrap_or(0.0);
    let delivery_fee = req.delivery_fee.unwrap_or(0.0);
    let container_fee = req.container_fee.unwrap_or(0.0);
    let total = req.total.unwrap_or(0.0);

    db.execute(
        "INSERT INTO orders (id, user_id, status, subtotal, discount, iva, delivery_fee, container_fee, total, notes, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
        rusqlite::params![order_id, user.user_id, status, subtotal, discount, iva, delivery_fee, container_fee, total, req.notes, now],
    ).map_err(|e| err(&e))?;

    // Link tables
    if let Some(table_ids) = &req.table_ids {
        if !table_ids.is_empty() {
            for tid in table_ids {
                let ot_id = Database::generate_id();
                db.execute(
                    "INSERT INTO order_tables (id, order_id, table_id) VALUES (?1,?2,?3)",
                    rusqlite::params![ot_id, order_id, tid],
                )
                .ok();
                db.execute("UPDATE tables SET status = 'ocupada' WHERE id = ?1", [tid])
                    .ok();
            }
        }
    } else if let Some(table_id) = &req.table_id {
        let ot_id = Database::generate_id();
        db.execute(
            "INSERT INTO order_tables (id, order_id, table_id) VALUES (?1,?2,?3)",
            rusqlite::params![ot_id, order_id, table_id],
        )
        .ok();
        db.execute(
            "UPDATE tables SET status = 'ocupada' WHERE id = ?1",
            [table_id],
        )
        .ok();
    }

    // Insert items and calculate real totals
    if let Some(items) = &req.items {
        // IVA temporarily disabled until DIAN integration
        let include_iva: bool = false;
        let product_ids: Vec<String> = items.iter().map(|i| i.product_id.clone()).collect();
        let iva_map = get_iva_map(&db, &product_ids);

        let mut real_subtotal = 0.0;
        let mut real_iva = 0.0;
        for item in items {
            if item.quantity <= 0 {
                return Err((
                    axum::http::StatusCode::BAD_REQUEST,
                    Json(ErrorResponse {
                        error: "La cantidad debe ser mayor a cero".into(),
                    }),
                ));
            }
            if item.unit_price < 0.0 {
                return Err((
                    axum::http::StatusCode::BAD_REQUEST,
                    Json(ErrorResponse {
                        error: "El precio unitario no puede ser negativo".into(),
                    }),
                ));
            }
            let iid = Database::generate_id();
            db.execute(
                "INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, discount, notes, status, principle, soup, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,'pendiente',?8,?9,?10)",
                rusqlite::params![iid, order_id, item.product_id, item.quantity, item.unit_price, item.discount.unwrap_or(0.0), item.notes, item.principle, item.soup, now],
            ).ok();
            let item_sub = item.quantity as f64 * item.unit_price - item.discount.unwrap_or(0.0);
            real_subtotal += item_sub;
            let pct = if include_iva {
                iva_map.get(&item.product_id).copied().unwrap_or(0.0)
            } else {
                0.0
            };
            real_iva += item_sub * (pct / 100.0);
        }
        let real_subtotal = round_money(real_subtotal);
        let real_iva = round_money(real_iva);
        let real_total =
            round_money(real_subtotal + real_iva - discount + delivery_fee + container_fee);
        db.execute("UPDATE orders SET subtotal = ?1, iva = ?2, delivery_fee = ?3, container_fee = ?4, total = ?5 WHERE id = ?6",
            rusqlite::params![real_subtotal, real_iva, delivery_fee, container_fee, real_total, order_id]).map_err(|e| err(&e))?;
    }

    broadcast_kitchen(&state, &format!("new_order:{}", order_id));
    broadcast_event(&state, "data_changed", "");

    let order = db.query_row(
        "SELECT o.id, o.user_id, o.status, o.subtotal, o.discount, o.iva, o.delivery_fee, o.container_fee, o.total, o.notes, o.created_at FROM orders o WHERE o.id = ?1",
        [&order_id], |row| Ok(Order {
            id: row.get(0)?, user_id: row.get(1)?, status: row.get(2)?, subtotal: row.get(3)?,
            discount: row.get(4)?, iva: row.get(5)?, delivery_fee: row.get(6)?, container_fee: row.get(7)?, total: row.get(8)?, notes: row.get(9)?,
            created_at: row.get(10)?, table_id: None, table_ids: None,
            waiter_name: None, table_number: None, items: None,
        }),
    ).map_err(|e| err(&e))?;

    Ok(Json(json!(order)))
}

pub async fn merge_tables(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<MergeTablesRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    if req.table_ids.len() < 2 {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Se requieren al menos 2 mesas para unir".into(),
            }),
        ));
    }

    let reg_open: bool = db
        .query_row(
            "SELECT COUNT(*) > 0 FROM cash_registers WHERE status = 'abierta'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(false);
    if !reg_open {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "No hay caja abierta".into(),
            }),
        ));
    }

    let mut table_numbers = Vec::new();
    let mut table_map = serde_json::Map::new();
    for tid in &req.table_ids {
        let (tn, status): (i32, String) = db
            .query_row(
                "SELECT table_number, status FROM tables WHERE id = ?1",
                [tid],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| {
                (
                    axum::http::StatusCode::BAD_REQUEST,
                    Json(ErrorResponse {
                        error: "Una o más mesas no existen".into(),
                    }),
                )
            })?;
        if status != "libre" {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: format!("La mesa #{} no está libre", tn),
                }),
            ));
        }
        table_numbers.push(tn);
        table_map.insert(tn.to_string(), json!(tid));
    }

    let order_id = Database::generate_id();
    let now = Database::now();

    db.execute(
        "INSERT INTO orders (id, user_id, status, created_at) VALUES (?1,?2,'GENERADO',?3)",
        rusqlite::params![order_id, user.user_id, now],
    )
    .map_err(|e| err(&e))?;

    for tid in &req.table_ids {
        let ot_id = Database::generate_id();
        db.execute(
            "INSERT INTO order_tables (id, order_id, table_id) VALUES (?1,?2,?3)",
            rusqlite::params![ot_id, order_id, tid],
        )
        .ok();
        db.execute("UPDATE tables SET status = 'ocupada' WHERE id = ?1", [tid])
            .ok();
    }

    Ok(Json(json!({
        "order_id": order_id, "table_ids": req.table_ids,
        "table_numbers": table_numbers, "table_map": table_map
    })))
}

pub async fn split_bill(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<SplitBillRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    if req.groups.len() < 2 {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "Se requiere al menos 2 grupos de ítems".into(),
            }),
        ));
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

    let mut all_payments = Vec::new();
    let now = Database::now();

    for group in &req.groups {
        let _group_total: f64 = group.payments.iter().map(|p| p.amount).sum();
        for pmt in &group.payments {
            let pid = Database::generate_id();
            db.execute(
                "INSERT INTO payments (id, order_id, type, amount, reference, user_id, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
                rusqlite::params![pid, req.order_id, pmt.payment_type, pmt.amount, pmt.reference, user.user_id, now],
            ).map_err(|e| err(&e))?;
            all_payments.push(json!({ "id": pid, "order_id": req.order_id, "type": pmt.payment_type, "amount": pmt.amount }));
        }
    }

    let total_paid: f64 = db
        .query_row(
            "SELECT COALESCE(SUM(amount),0) FROM payments WHERE order_id = ?1",
            [&req.order_id],
            |r| r.get(0),
        )
        .unwrap_or(0.0);
    if total_paid >= order_total - 50.0 {
        recalc_order_total(&db, &req.order_id);
        db.execute(
            "UPDATE orders SET status = 'LISTO', ready_at = ?1 WHERE id = ?2",
            rusqlite::params![&now, &req.order_id],
        )
        .ok();
        db.execute(
            "UPDATE order_items SET status = 'listo' WHERE order_id = ?1 AND status NOT IN ('listo','entregado','cancelado')",
            [&req.order_id],
        )
        .ok();
        deduct_stock_for_order(&db, &req.order_id, &user.user_id);
        create_auto_invoice(
            &db,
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

    recalc_single(&db, None);

    Ok(Json(
        json!({ "groups": req.groups.iter().map(|g| g.label.clone().unwrap_or_default()).collect::<Vec<_>>(), "payments": all_payments }),
    ))
}

pub async fn add_items_to_order(
    State(state): State<AppState>,
    user: AuthUser,
    Path(order_id): Path<String>,
    Json(req): Json<AddItemsRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    let order_status: String = db
        .query_row(
            "SELECT status FROM orders WHERE id = ?1",
            [&order_id],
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

    if !["GENERADO", "EN_COLA_COCINA", "EN_PREPARACION"].contains(&order_status.as_str()) {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "El pedido no está activo".into(),
            }),
        ));
    }

    // Validate stock only for products with inventory tracking
    for item in &req.items {
        if let Ok(stock) = db.query_row(
            "SELECT stock_current FROM inventory WHERE product_id = ?1",
            [&item.product_id],
            |r| r.get::<_, f64>(0),
        ) {
            if stock < item.quantity as f64 {
                return Err((
                    axum::http::StatusCode::BAD_REQUEST,
                    Json(ErrorResponse {
                        error: format!(
                            "Stock insuficiente para {}: disponible {:.0}, necesita {}",
                            item.product_id, stock, item.quantity
                        ),
                    }),
                ));
            }
        }
    }

    let now = Database::now();
    for item in &req.items {
        if item.quantity <= 0 {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "La cantidad debe ser mayor a cero".into(),
                }),
            ));
        }
        if item.unit_price < 0.0 {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "El precio unitario no puede ser negativo".into(),
                }),
            ));
        }
        let iid = Database::generate_id();
        db.execute(
            "INSERT INTO order_items (id, order_id, product_id, quantity, unit_price, discount, notes, status, principle, soup, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,'pendiente',?8,?9,?10)",
            rusqlite::params![iid, order_id, item.product_id, item.quantity, item.unit_price, item.discount.unwrap_or(0.0), item.notes, item.principle, item.soup, now],
        ).map_err(|e| err(&e))?;
    }

    // Recalculate totals (IVA temporarily disabled until DIAN integration)
    let include_iva: bool = false;
    let mut is = db.prepare("SELECT oi.product_id, oi.quantity, oi.unit_price, oi.discount FROM order_items oi WHERE oi.order_id = ?1").map_err(|e| err(&e))?;
    let items_data: Vec<(String, i32, f64, f64)> = is
        .query_map([&order_id], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let product_ids: Vec<String> = items_data
        .iter()
        .map(|(pid, _, _, _)| pid.clone())
        .collect();
    let iva_map = get_iva_map(&db, &product_ids);

    let mut subtotal = 0.0;
    let mut iva = 0.0;
    for (pid, qty, price, disc) in &items_data {
        let item_sub = *qty as f64 * price - disc;
        subtotal += item_sub;
        let pct = if include_iva {
            iva_map.get(pid).copied().unwrap_or(0.0)
        } else {
            0.0
        };
        iva += item_sub * (pct / 100.0);
    }
    let subtotal = round_money(subtotal);
    let iva = round_money(iva);

    // Preserve existing discount, delivery_fee and container_fee when recalculating total.
    let (discount, delivery_fee, container_fee): (f64, f64, f64) = db
        .query_row(
            "SELECT discount, delivery_fee, container_fee FROM orders WHERE id = ?1",
            [&order_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap_or((0.0, 0.0, 0.0));
    let total = round_money(subtotal + iva - discount + delivery_fee + container_fee);

    db.execute(
        "UPDATE orders SET subtotal = ?1, iva = ?2, total = ?3 WHERE id = ?4",
        rusqlite::params![subtotal, iva, total, order_id],
    )
    .map_err(|e| err(&e))?;

    broadcast_kitchen(&state, &format!("order_updated:{}", order_id));
    broadcast_event(&state, "data_changed", "");
    Ok(Json(
        json!({ "success": true, "subtotal": subtotal, "iva": iva, "total": total }),
    ))
}

// Recalculate an order's total from its actual items + fees. Call this
// right before completing payment so o.total always matches reality.
pub fn recalc_order_total(db: &rusqlite::Connection, order_id: &str) {
    let include_iva: bool = false;
    let mut is = match db.prepare(
        "SELECT oi.product_id, oi.quantity, oi.unit_price, oi.discount FROM order_items oi WHERE oi.order_id = ?1"
    ) {
        Ok(s) => s,
        Err(_) => return,
    };
    let items_data: Vec<(String, i32, f64, f64)> = match is.query_map([&order_id], |row| {
        Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
    }) {
        Ok(rows) => rows.filter_map(|r| r.ok()).collect(),
        Err(_) => return,
    };

    let product_ids: Vec<String> = items_data.iter().map(|(pid, _, _, _)| pid.clone()).collect();
    let iva_map = get_iva_map(db, &product_ids);

    let mut subtotal = 0.0;
    let mut iva = 0.0;
    for (pid, qty, price, disc) in &items_data {
        let item_sub = *qty as f64 * price - disc;
        subtotal += item_sub;
        let pct = if include_iva { iva_map.get(pid).copied().unwrap_or(0.0) } else { 0.0 };
        iva += item_sub * (pct / 100.0);
    }
    let subtotal = round_money(subtotal);
    let iva = round_money(iva);

    let (discount, delivery_fee, container_fee): (f64, f64, f64) = db
        .query_row(
            "SELECT discount, delivery_fee, container_fee FROM orders WHERE id = ?1",
            [&order_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap_or((0.0, 0.0, 0.0));
    let total = round_money(subtotal + iva - discount + delivery_fee + container_fee);

    db.execute(
        "UPDATE orders SET subtotal = ?1, iva = ?2, total = ?3 WHERE id = ?4",
        rusqlite::params![subtotal, iva, total, order_id],
    ).ok();
}

pub async fn update_order(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero"])?;
    let db = state.db.conn.lock().unwrap();
    if let Some(v) = body.get("notes").and_then(|s| s.as_str()) {
        db.execute("UPDATE orders SET notes = ?1 WHERE id = ?2", [v, &id])
            .ok();
    }
    let order = db.query_row("SELECT o.id, o.user_id, o.status, o.subtotal, o.discount, o.iva, o.delivery_fee, o.container_fee, o.total, o.notes, o.created_at FROM orders o WHERE o.id = ?1",
        [&id], |row| Ok(Order {
            id: row.get(0)?, user_id: row.get(1)?, status: row.get(2)?, subtotal: row.get(3)?,
            discount: row.get(4)?, iva: row.get(5)?, delivery_fee: row.get(6)?, container_fee: row.get(7)?, total: row.get(8)?, notes: row.get(9)?,
            created_at: row.get(10)?, table_id: None, table_ids: None, waiter_name: None, table_number: None, items: None,
        }),
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Pedido no encontrado".into() })))?;
    Ok(Json(json!(order)))
}

pub async fn update_order_status(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<OrderStatusRequest>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente", "cajero", "cocinero"])?;
    let db = state.db.conn.lock().unwrap();

    let current: String = db
        .query_row("SELECT status FROM orders WHERE id = ?1", [&id], |r| {
            r.get(0)
        })
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Pedido no encontrado".into(),
                }),
            )
        })?;

    if !is_valid_status_transition(&current, &req.status) {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: format!(
                    "Transición de estado inválida: {} → {}",
                    current, req.status
                ),
            }),
        ));
    }

    db.execute(
        "UPDATE orders SET status = ?1, notes = COALESCE(?2, notes) WHERE id = ?3",
        rusqlite::params![req.status, req.notes, id],
    )
    .map_err(|e| err(&e))?;

    let new_values = json!({ "status": req.status, "notes": req.notes });
    log_audit(
        &db,
        Some(&user.user_id),
        "cambiar_estado",
        "orden",
        Some(&id),
        None,
        Some(&new_values.to_string()),
    );

    let order = db.query_row("SELECT o.id, o.user_id, o.status, o.subtotal, o.discount, o.iva, o.delivery_fee, o.container_fee, o.total, o.notes, o.created_at FROM orders o WHERE o.id = ?1",
        [&id], |row| Ok(Order {
            id: row.get(0)?, user_id: row.get(1)?, status: row.get(2)?, subtotal: row.get(3)?,
            discount: row.get(4)?, iva: row.get(5)?, delivery_fee: row.get(6)?, container_fee: row.get(7)?, total: row.get(8)?, notes: row.get(9)?,
            created_at: row.get(10)?, table_id: None, table_ids: None, waiter_name: None, table_number: None, items: None,
        }),
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Pedido no encontrado".into() })))?;

    broadcast_kitchen(&state, &format!("order_updated:{}", id));
    broadcast_event(&state, "data_changed", "");
    Ok(Json(json!(order)))
}

// ── Helpers ──

fn round_money(v: f64) -> f64 {
    // Round to 2 decimal places (centavos) for monetary precision.
    (v * 100.0).round() / 100.0
}

fn is_valid_status_transition(current: &str, next: &str) -> bool {
    // Terminal statuses cannot change.
    if matches!(current, "FINALIZADO" | "CANCELADO" | "REEMBOLSADO") {
        return false;
    }
    match (current, next) {
        ("GENERADO", "EN_COLA_COCINA" | "CANCELADO") => true,
        ("EN_COLA_COCINA", "EN_PREPARACION" | "CANCELADO" | "REEMBOLSADO") => true,
        ("EN_PREPARACION", "LISTO" | "CANCELADO" | "REEMBOLSADO") => true,
        ("LISTO", "ENTREGADO" | "CANCELADO" | "REEMBOLSADO") => true,
        ("ENTREGADO", "FINALIZADO" | "CANCELADO" | "REEMBOLSADO") => true,
        (
            "PAGADO",
            "EN_COLA_COCINA" | "EN_PREPARACION" | "LISTO" | "ENTREGADO" | "FINALIZADO"
            | "CANCELADO" | "REEMBOLSADO",
        ) => true,
        // Allow transitioning back to a previous active state for correction purposes (gerente only).
        ("EN_PREPARACION", "EN_COLA_COCINA") => true,
        ("LISTO", "EN_PREPARACION" | "EN_COLA_COCINA") => true,
        ("ENTREGADO", "LISTO" | "EN_PREPARACION" | "EN_COLA_COCINA") => true,
        _ => false,
    }
}

fn get_iva_map(
    db: &rusqlite::Connection,
    product_ids: &[String],
) -> std::collections::HashMap<String, f64> {
    let mut map = std::collections::HashMap::new();
    for pid in product_ids {
        let iva: f64 = db
            .query_row(
                "SELECT iva_percentage FROM products WHERE id = ?1",
                [pid],
                |r| r.get(0),
            )
            .unwrap_or(0.0);
        map.insert(pid.clone(), iva);
    }
    map
}

pub fn deduct_stock_for_order(db: &rusqlite::Connection, order_id: &str, user_id: &str) {
    let mut stmt = db
        .prepare("SELECT product_id, quantity FROM order_items WHERE order_id = ?1")
        .unwrap();
    let items: Vec<(String, i32)> = stmt
        .query_map([order_id], |row| Ok((row.get(0)?, row.get(1)?)))
        .unwrap()
        .filter_map(|r| r.ok())
        .collect();

    for (product_id, quantity) in &items {
        // Guard against double deduction: skip if a sale movement already exists for this order/product.
        let already_deducted: bool = db.query_row(
            "SELECT 1 FROM inventory_movements WHERE order_id = ?1 AND product_id = ?2 AND type = 'venta'",
            [order_id, product_id.as_str()],
            |_| Ok(true),
        ).unwrap_or(false);
        if already_deducted {
            continue;
        }

        // Only track stock for products that have an inventory record
        let inv_exists: bool = db
            .query_row(
                "SELECT 1 FROM inventory WHERE product_id = ?1",
                [product_id.as_str()],
                |_| Ok(true),
            )
            .unwrap_or(false);
        if !inv_exists {
            continue;
        }

        // Atomically read and update stock in a single statement.
        let before: f64 = db
            .query_row(
                "SELECT stock_current FROM inventory WHERE product_id = ?1",
                [product_id.as_str()],
                |r| r.get(0),
            )
            .unwrap_or(0.0);
        let after = (before - *quantity as f64).max(0.0);
        db.execute(
            "UPDATE inventory SET stock_current = ?1 WHERE product_id = ?2",
            rusqlite::params![after, product_id.as_str()],
        )
        .ok();

        // Record inventory movement with the cost at time of sale for accurate COGS reversal.
        let unit_cost: f64 = db
            .query_row(
                "SELECT COALESCE(cost,0) FROM inventory WHERE product_id = ?1",
                [product_id.as_str()],
                |r| r.get(0),
            )
            .unwrap_or(0.0);
        let mid = Database::generate_id();
        let now = Database::now();
        db.execute(
            "INSERT INTO inventory_movements (id, product_id, type, quantity, stock_before, stock_after, unit_cost, user_id, observation, order_id, created_at) VALUES (?1,?2,'venta',?3,?4,?5,?6,?7,?8,?9,?10)",
            rusqlite::params![mid, product_id, *quantity as f64, before, after, unit_cost, user_id, format!("Venta orden #{}", &order_id[..8.min(order_id.len())]), order_id, now],
        ).ok();

        // Low stock notification
        let after_stock: f64 = db
            .query_row(
                "SELECT stock_current FROM inventory WHERE product_id = ?1",
                [product_id.as_str()],
                |r| r.get(0),
            )
            .unwrap_or(0.0);
        let min_stock: f64 = db
            .query_row(
                "SELECT stock_minimum FROM inventory WHERE product_id = ?1",
                [product_id.as_str()],
                |r| r.get(0),
            )
            .unwrap_or(0.0);
        if after_stock <= min_stock {
            notifications::create_notification(
                db,
                "STOCK_BAJO",
                &format!("Stock bajo para producto {}", product_id),
                Some(product_id),
                Some("product"),
            );
        }
    }
}

fn create_auto_invoice(
    db: &rusqlite::Connection,
    order_id: &str,
    now: &str,
    customer_name: &Option<String>,
    customer_document_type: &Option<String>,
    customer_document_number: &Option<String>,
    customer_email: &Option<String>,
    customer_phone: &Option<String>,
    customer_address: &Option<String>,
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
            eprintln!("create_auto_invoice: no se pudo leer orden {}: {}", order_id, e);
            return;
        }
    };
    let invoice_id = Database::generate_id();
    let invoice_num = format!("INV-{}", chrono::Utc::now().timestamp_millis());

    db.execute(
        "INSERT INTO invoices (id, order_id, invoice_number, customer_name, customer_document_type, customer_document_number, customer_email, customer_phone, customer_address, subtotal, iva, iva_total, discount, delivery_fee, container_fee, total, status, created_at) \
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,'emitida',?17)",
        rusqlite::params![invoice_id, order_id, invoice_num, customer_name, customer_document_type, customer_document_number, customer_email, customer_phone, customer_address, order_subtotal, order_iva, order_iva, order_discount, order_delivery_fee, order_container_fee, order_total, now],
    ).ok();

    // Create invoice items
    let mut is = db.prepare("SELECT oi.product_id, oi.quantity, oi.unit_price, p.name, p.iva_percentage FROM order_items oi LEFT JOIN products p ON oi.product_id = p.id WHERE oi.order_id = ?1").unwrap();
    let items: Vec<(String, i32, f64, Option<String>, f64)> = is
        .query_map([order_id], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        })
        .unwrap()
        .filter_map(|r| r.ok())
        .collect();

    for (pid, qty, price, pname, iva_pct) in &items {
        let ii_id = Database::generate_id();
        let amt = *qty as f64 * price;
        db.execute(
            "INSERT INTO invoice_items (id, invoice_id, product_id, description, quantity, unit_price, iva_percentage, iva_amount, subtotal) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            rusqlite::params![ii_id, invoice_id, pid, pname.as_deref().unwrap_or("Producto"), qty, price, iva_pct, amt * (*iva_pct / 100.0), amt],
        ).ok();
    }
    db.execute(
        "UPDATE invoices SET email_sent = 1, sent_at = ?1 WHERE id = ?2",
        rusqlite::params![now, invoice_id],
    ).ok();
}

fn err(e: &rusqlite::Error) -> (axum::http::StatusCode, Json<ErrorResponse>) {
    (
        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
        Json(ErrorResponse {
            error: e.to_string(),
        }),
    )
}
