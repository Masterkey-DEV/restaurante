use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::auth::{require_role, AuthUser};
use crate::db::Database;
use crate::handlers::audit::log_audit;
use crate::models::*;
use crate::AppState;

#[derive(Deserialize)]
pub struct ProductQuery {
    pub page: Option<i64>,
    pub category_id: Option<String>,
    pub active: Option<bool>,
    pub search: Option<String>,
}

// ── Products ──

pub async fn get_products(
    State(state): State<AppState>,
    Query(q): Query<ProductQuery>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut sql = String::from(
        "SELECT p.id, p.code, p.name, p.description, p.price, p.category_id, c.name as cat_name, p.image_url, p.image_path, p.iva_percentage, p.active \
         FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE 1=1"
    );
    if q.active.unwrap_or(true) {
        sql.push_str(" AND p.active = 1");
    }
    if let Some(ref cat_id) = q.category_id {
        sql.push_str(&format!(" AND p.category_id = '{}'", cat_id));
    }
    if let Some(ref s) = q.search {
        sql.push_str(&format!(
            " AND (p.name LIKE '%{}%' OR p.code LIKE '%{}%')",
            s, s
        ));
    }
    sql.push_str(" ORDER BY p.name");

    let mut stmt = db.prepare(&sql).map_err(|e| err(&e))?;
    let products: Vec<Product> = stmt
        .query_map([], |row| {
            Ok(Product {
                id: row.get(0)?,
                code: row.get(1)?,
                name: row.get(2)?,
                description: row.get(3)?,
                price: row.get(4)?,
                category_id: row.get(5)?,
                category_name: row.get(6)?,
                image_url: row.get(7)?,
                image_path: row.get(8)?,
                iva_percentage: row.get(9)?,
                active: row.get(10)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    let data: Vec<serde_json::Value> = products
        .iter()
        .map(|p| {
            json!({
                "id": p.id,
                "code": p.code,
                "name": p.name,
                "description": p.description,
                "price": p.price,
                "category_id": p.category_id,
                "categories": { "name": p.category_name },
                "image_url": p.image_url,
                "image_path": p.image_path,
                "iva_percentage": p.iva_percentage,
                "active": p.active,
            })
        })
        .collect();

    let count = data.len();
    Ok(Json(
        json!({ "data": data, "count": count, "page": q.page }),
    ))
}

pub async fn get_product(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let product = db.query_row(
        "SELECT p.id, p.code, p.name, p.description, p.price, p.category_id, c.name, p.image_url, p.image_path, p.iva_percentage, p.active \
         FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?1",
        [&id], |row| Ok(Product {
            id: row.get(0)?, code: row.get(1)?, name: row.get(2)?, description: row.get(3)?,
            price: row.get(4)?, category_id: row.get(5)?, category_name: row.get(6)?,
            image_url: row.get(7)?, image_path: row.get(8)?, iva_percentage: row.get(9)?, active: row.get(10)?,
        }),
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Producto no encontrado".into() })))?;

    // Also fetch inventory
    let inventory = db.query_row(
        "SELECT id, product_id, stock_current, stock_minimum, cost, unit_of_measure, supplier_id FROM inventory WHERE product_id = ?1",
        [&id], |row| Ok(InventoryItem {
            id: row.get(0)?, product_id: row.get(1)?, stock_current: row.get(2)?, stock_minimum: row.get(3)?,
            cost: row.get(4)?, unit_of_measure: row.get(5)?, supplier_id: row.get(6)?,
            product_name: None, product_code: None, supplier_name: None,
        }),
    ).ok();

    Ok(Json(json!({
        "id": product.id, "code": product.code, "name": product.name,
        "description": product.description, "price": product.price,
        "category_id": product.category_id, "categories": { "name": product.category_name },
        "image_url": product.image_url, "image_path": product.image_path, "iva_percentage": product.iva_percentage,
        "active": product.active, "inventory": inventory
    })))
}

pub async fn create_product(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let name = body["name"].as_str().ok_or((
        axum::http::StatusCode::BAD_REQUEST,
        Json(ErrorResponse {
            error: "El nombre del producto es requerido".into(),
        }),
    ))?;
    let price = body["price"].as_f64().unwrap_or(0.0);
    if price < 0.0 {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "El precio debe ser un número positivo".into(),
            }),
        ));
    }

    let code = body["code"].as_str().unwrap_or(&id[..8]);
    let desc = body["description"].as_str();
    let cat_id = body["category_id"].as_str().unwrap_or("");
    let img = body["image_url"].as_str();
    let iva = body["iva_percentage"].as_f64().unwrap_or(19.0);

    db.execute(
        "INSERT INTO products (id, code, name, description, price, category_id, image_url, image_path, iva_percentage) VALUES (?1,?2,?3,?4,?5,?6,?7,NULL,?8)",
        rusqlite::params![id, code, name, desc, price, cat_id, img, iva],
    ).map_err(|e| err(&e))?;

    let product = db.query_row("SELECT p.id, p.code, p.name, p.description, p.price, p.category_id, c.name, p.image_url, p.image_path, p.iva_percentage, p.active FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?1",
        [&id], |row|         Ok(Product { id: row.get(0)?, code: row.get(1)?, name: row.get(2)?, description: row.get(3)?,
            price: row.get(4)?, category_id: row.get(5)?, category_name: row.get(6)?,
            image_url: row.get(7)?, image_path: row.get(8)?, iva_percentage: row.get(9)?, active: row.get(10)? }),
    ).map_err(|e| err(&e))?;

    log_audit(
        &db,
        Some(&user.user_id),
        "crear",
        "producto",
        Some(&id),
        None,
        Some(&body.to_string()),
    );

    Ok(Json(json!({
        "id": product.id,
        "code": product.code,
        "name": product.name,
        "description": product.description,
        "price": product.price,
        "category_id": product.category_id,
        "categories": { "name": product.category_name },
        "image_url": product.image_url,
        "image_path": product.image_path,
        "iva_percentage": product.iva_percentage,
        "active": product.active,
    })))
}

pub async fn update_product(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();

    if let Some(v) = body.get("name").and_then(|s| s.as_str()) {
        db.execute("UPDATE products SET name = ?1 WHERE id = ?2", [v, &id])
            .ok();
    }
    if let Some(v) = body.get("code").and_then(|s| s.as_str()) {
        db.execute("UPDATE products SET code = ?1 WHERE id = ?2", [v, &id])
            .ok();
    }
    if let Some(v) = body.get("description").and_then(|s| s.as_str()) {
        db.execute(
            "UPDATE products SET description = ?1 WHERE id = ?2",
            [v, &id],
        )
        .ok();
    }
    if let Some(v) = body.get("price").and_then(|s| s.as_f64()) {
        if v < 0.0 {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "El precio no puede ser negativo".into(),
                }),
            ));
        }
        db.execute(
            "UPDATE products SET price = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = body.get("category_id").and_then(|s| s.as_str()) {
        db.execute(
            "UPDATE products SET category_id = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = body.get("image_url").and_then(|s| s.as_str()) {
        db.execute(
            "UPDATE products SET image_url = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = body.get("image_path").and_then(|s| s.as_str()) {
        db.execute(
            "UPDATE products SET image_path = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }
    if let Some(v) = body.get("iva_percentage").and_then(|s| s.as_f64()) {
        if v < 0.0 {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "El porcentaje de IVA no puede ser negativo".into(),
                }),
            ));
        }
        db.execute(
            "UPDATE products SET iva_percentage = ?1 WHERE id = ?2",
            rusqlite::params![v, &id],
        )
        .ok();
    }

    let product = db.query_row("SELECT p.id, p.code, p.name, p.description, p.price, p.category_id, c.name, p.image_url, p.image_path, p.iva_percentage, p.active FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?1",
        [&id], |row|         Ok(Product { id: row.get(0)?, code: row.get(1)?, name: row.get(2)?, description: row.get(3)?,
            price: row.get(4)?, category_id: row.get(5)?, category_name: row.get(6)?,
            image_url: row.get(7)?, image_path: row.get(8)?, iva_percentage: row.get(9)?, active: row.get(10)? }),
    ).map_err(|_| (axum::http::StatusCode::NOT_FOUND, Json(ErrorResponse { error: "Producto no encontrado".into() })))?;

    log_audit(
        &db,
        Some(&user.user_id),
        "editar",
        "producto",
        Some(&id),
        None,
        Some(&body.to_string()),
    );

    Ok(Json(json!({
        "id": product.id,
        "code": product.code,
        "name": product.name,
        "description": product.description,
        "price": product.price,
        "category_id": product.category_id,
        "categories": { "name": product.category_name },
        "image_url": product.image_url,
        "image_path": product.image_path,
        "iva_percentage": product.iva_percentage,
        "active": product.active,
    })))
}

pub async fn delete_product(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    db.execute("UPDATE products SET active = 0 WHERE id = ?1", [&id])
        .map_err(|e| err(&e))?;
    log_audit(
        &db,
        Some(&user.user_id),
        "eliminar",
        "producto",
        Some(&id),
        None,
        None,
    );
    Ok(Json(json!({ "success": true })))
}

// ── Categories ──

pub async fn get_categories(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let mut stmt = db
        .prepare("SELECT id, name, description, active FROM categories ORDER BY name")
        .map_err(|e| err(&e))?;
    let cats: Vec<Category> = stmt
        .query_map([], |row| {
            Ok(Category {
                id: row.get(0)?,
                name: row.get(1)?,
                description: row.get(2)?,
                active: row.get(3)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    Ok(Json(json!({ "data": cats, "count": cats.len() })))
}

pub async fn get_category(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let cat = db
        .query_row(
            "SELECT id, name, description, active FROM categories WHERE id = ?1",
            [&id],
            |row| {
                Ok(Category {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    description: row.get(2)?,
                    active: row.get(3)?,
                })
            },
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Categoría no encontrada".into(),
                }),
            )
        })?;

    let mut stmt = db.prepare("SELECT p.id, p.code, p.name, p.description, p.price, p.category_id, c.name, p.image_url, p.image_path, p.iva_percentage, p.active FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.category_id = ?1").map_err(|e| err(&e))?;
    let products: Vec<Product> = stmt
        .query_map([&id], |row| {
            Ok(Product {
                id: row.get(0)?,
                code: row.get(1)?,
                name: row.get(2)?,
                description: row.get(3)?,
                price: row.get(4)?,
                category_id: row.get(5)?,
                category_name: row.get(6)?,
                image_url: row.get(7)?,
                image_path: row.get(8)?,
                iva_percentage: row.get(9)?,
                active: row.get(10)?,
            })
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(Json(
        json!({ "id": cat.id, "name": cat.name, "description": cat.description, "active": cat.active, "products": products }),
    ))
}

pub async fn create_category(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    let id = Database::generate_id();
    let name = body["name"]
        .as_str()
        .ok_or((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "El nombre es requerido".into(),
            }),
        ))?
        .trim();
    if name.is_empty() {
        return Err((
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "El nombre es requerido".into(),
            }),
        ));
    }

    let desc = body["description"].as_str();
    db.execute(
        "INSERT INTO categories (id, name, description) VALUES (?1,?2,?3)",
        rusqlite::params![id, name, desc],
    )
    .map_err(|e| err(&e))?;

    let cat = db
        .query_row(
            "SELECT id, name, description, active FROM categories WHERE id = ?1",
            [&id],
            |row| {
                Ok(Category {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    description: row.get(2)?,
                    active: row.get(3)?,
                })
            },
        )
        .map_err(|e| err(&e))?;

    log_audit(
        &db,
        Some(&user.user_id),
        "crear",
        "categoria",
        Some(&id),
        None,
        Some(&body.to_string()),
    );

    Ok(Json(json!(cat)))
}

pub async fn update_category(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
    Json(body): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let db = state.db.conn.lock().unwrap();
    if let Some(v) = body.get("name").and_then(|s| s.as_str()) {
        db.execute(
            "UPDATE categories SET name = ?1 WHERE id = ?2",
            [v.trim(), &id],
        )
        .ok();
    }
    if let Some(v) = body.get("description").and_then(|s| s.as_str()) {
        db.execute(
            "UPDATE categories SET description = ?1 WHERE id = ?2",
            [v, &id],
        )
        .ok();
    }

    let cat = db
        .query_row(
            "SELECT id, name, description, active FROM categories WHERE id = ?1",
            [&id],
            |row| {
                Ok(Category {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    description: row.get(2)?,
                    active: row.get(3)?,
                })
            },
        )
        .map_err(|_| {
            (
                axum::http::StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Categoría no encontrada".into(),
                }),
            )
        })?;

    log_audit(
        &db,
        Some(&user.user_id),
        "editar",
        "categoria",
        Some(&id),
        None,
        Some(&body.to_string()),
    );

    Ok(Json(json!(cat)))
}

pub async fn delete_category(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;
    let mut db = state.db.conn.lock().unwrap();
    let tx = db.transaction().map_err(|e| err(&e))?;

    // Find all products in this category and their local image paths.
    let mut stmt = tx
        .prepare("SELECT id, image_path FROM products WHERE category_id = ?1")
        .map_err(|e| err(&e))?;
    let products: Vec<(String, Option<String>)> = stmt
        .query_map([&id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
        })
        .map_err(|e| err(&e))?
        .filter_map(|r| r.ok())
        .collect();
    stmt.finalize().map_err(|e| err(&e))?;

    // Cascade delete dependent rows and the products themselves.
    for (pid, image_path) in products {
        tx.execute(
            "DELETE FROM recipe_ingredients WHERE product_id = ?1",
            [&pid],
        )
        .ok();
        tx.execute(
            "DELETE FROM inventory_movements WHERE product_id = ?1",
            [&pid],
        )
        .ok();
        tx.execute("DELETE FROM inventory WHERE product_id = ?1", [&pid])
            .ok();
        tx.execute("DELETE FROM order_items WHERE product_id = ?1", [&pid])
            .ok();
        tx.execute(
            "UPDATE invoice_items SET product_id = NULL WHERE product_id = ?1",
            [&pid],
        )
        .ok();
        tx.execute("DELETE FROM products WHERE id = ?1", [&pid])
            .map_err(|e| err(&e))?;
        if let Some(path) = image_path {
            let _ = std::fs::remove_file(std::path::Path::new(&path));
        }
    }

    tx.execute("DELETE FROM categories WHERE id = ?1", [&id])
        .map_err(|e| err(&e))?;
    tx.commit().map_err(|e| err(&e))?;

    log_audit(
        &db,
        Some(&user.user_id),
        "eliminar",
        "categoria",
        Some(&id),
        None,
        None,
    );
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
