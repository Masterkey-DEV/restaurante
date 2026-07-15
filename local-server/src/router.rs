use axum::{
    http::Method,
    routing::{get, patch, post, put},
    Router,
};
use tower_http::cors::{Any, CorsLayer};
use tower_http::services::{ServeDir, ServeFile};

use super::auth;
use super::handlers::{
    analytics, audit, backup, cash_register, export, general, kitchen, maintenance, notifications,
    orders, payments, products, reservations, tables, tiquetera, upload,
};
use super::ws;
use super::AppState;

pub fn create_router(state: AppState) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers(Any);

    let upload_dir = std::env::var("UPLOAD_DIR").unwrap_or_else(|_| "uploads".into());

    let mut router = Router::new()
        // Static uploads
        .nest_service("/uploads", ServeDir::new(upload_dir))
        // Upload endpoint
        .route(
            "/api/upload/product-image",
            post(upload::upload_product_image),
        )
        .route(
            "/api/upload/business-logo",
            post(upload::upload_business_logo),
        )
        // Health
        .route("/api/health", get(general::health_check))
        // Backup
        .route("/api/backup", post(backup::create_backup))
        // Auth
        .route("/api/auth/login", post(auth::login))
        .route("/api/auth/me", get(auth::me))
        .route("/api/auth/profile", put(auth::update_profile))
        // Categories
        .route(
            "/api/categories",
            get(products::get_categories).post(products::create_category),
        )
        .route(
            "/api/categories/:id",
            get(products::get_category)
                .put(products::update_category)
                .delete(products::delete_category),
        )
        // Products
        .route(
            "/api/products",
            get(products::get_products).post(products::create_product),
        )
        .route(
            "/api/products/:id",
            get(products::get_product)
                .put(products::update_product)
                .delete(products::delete_product),
        )
        // Tables
        .route(
            "/api/tables",
            get(tables::get_tables).post(tables::create_table),
        )
        .route(
            "/api/tables/:id",
            get(tables::get_table)
                .put(tables::update_table)
                .delete(tables::delete_table),
        )
        .route("/api/tables/status/:id", patch(tables::update_table_status))
        // Reservations
        .route(
            "/api/reservations",
            get(reservations::get_reservations).post(reservations::create_reservation),
        )
        .route(
            "/api/reservations/:id",
            get(reservations::get_reservation)
                .patch(reservations::update_reservation)
                .delete(reservations::delete_reservation),
        )
        // Orders
        .route("/api/orders/pending", get(orders::get_pending_orders))
        .route("/api/orders/merge-tables", post(orders::merge_tables))
        .route("/api/orders/split-bill", post(orders::split_bill))
        .route("/api/orders/status/:id", patch(orders::update_order_status))
        .route(
            "/api/orders/:id/add-items",
            post(orders::add_items_to_order),
        )
        .route(
            "/api/orders/:id",
            get(orders::get_order).put(orders::update_order),
        )
        .route(
            "/api/orders",
            get(orders::get_orders).post(orders::create_order),
        )
        // Kitchen
        .route("/api/kitchen/queue", get(kitchen::get_kitchen_queue))
        .route("/api/kitchen/ready", get(kitchen::get_kitchen_ready))
        .route("/api/kitchen/accept/:id", post(kitchen::accept_order))
        .route(
            "/api/kitchen/mark-ready/:id",
            post(kitchen::mark_order_ready),
        )
        .route(
            "/api/kitchen/item-status/:id",
            post(kitchen::update_item_status),
        )
        .route("/api/kitchen/incident", post(kitchen::create_incident))
        .route("/api/ws/kitchen", get(ws::ws_handler))
        // Payments
        .route("/api/payments/mixed", post(payments::create_mixed_payment))
        .route(
            "/api/payments/order/:order_id",
            get(payments::get_order_payments),
        )
        .route("/api/payments", post(payments::create_payment))
        // Tiquetera (meal subscriptions)
        .route(
            "/api/tiquetera/users",
            get(tiquetera::get_tiquetera_users).post(tiquetera::create_tiquetera_user),
        )
        .route(
            "/api/tiquetera/users/:id",
            get(tiquetera::get_tiquetera_user)
                .put(tiquetera::update_tiquetera_user)
                .delete(tiquetera::delete_tiquetera_user),
        )
        // Cash Register
        .route("/api/cash-register/debug", get(cash_register::get_debug))
        .route(
            "/api/cash-register/current",
            get(cash_register::get_current_register),
        )
        .route(
            "/api/cash-register/history",
            get(cash_register::get_register_history),
        )
        .route(
            "/api/cash-register/open",
            post(cash_register::open_register),
        )
        .route(
            "/api/cash-register/close/:id",
            post(cash_register::close_register),
        )
        .route(
            "/api/cash-register/movement",
            post(cash_register::create_movement),
        )
        .route(
            "/api/cash-register/auto-close",
            post(cash_register::auto_close),
        )
        .route(
            "/api/cash-register/:id/detail",
            get(cash_register::get_register_detail),
        )
        .route("/api/cash-register", get(cash_register::get_all_registers))
        // Invoices
        .route(
            "/api/invoices/credit-note",
            post(general::create_credit_note),
        )
        .route("/api/invoices/credit-notes", get(general::get_credit_notes))
        .route(
            "/api/invoices/resend-email/:id",
            post(general::resend_invoice_email),
        )
        .route("/api/invoices/:id", get(general::get_invoice_by_id))
        .route(
            "/api/invoices",
            get(general::get_invoices).post(general::create_invoice),
        )
        // Inventory
        .route("/api/inventory/low-stock", get(general::get_low_stock))
        .route(
            "/api/inventory/movements",
            get(general::get_inventory_movements),
        )
        .route(
            "/api/inventory/movement",
            post(general::create_inventory_movement),
        )
        .route("/api/inventory/:id", put(general::update_inventory))
        .route(
            "/api/inventory",
            get(general::get_inventory).post(general::create_inventory),
        )
        // Suppliers
        .route(
            "/api/suppliers/:id",
            get(general::get_supplier)
                .put(general::update_supplier)
                .delete(general::delete_supplier),
        )
        .route(
            "/api/suppliers",
            get(general::get_suppliers).post(general::create_supplier),
        )
        // Recipes
        .route(
            "/api/recipes/:id",
            get(general::get_recipes_by_product)
                .put(general::update_recipe)
                .delete(general::delete_recipe),
        )
        .route(
            "/api/recipes",
            get(general::get_recipes).post(general::create_recipe),
        )
        // Reports
        .route("/api/reports/export/csv", get(general::get_reports_csv))
        .route(
            "/api/reports/export/monthly",
            get(export::get_monthly_export),
        )
        .route("/api/reports/sales", get(general::get_reports_sales))
        .route(
            "/api/reports/by-cashier",
            get(general::get_reports_by_cashier),
        )
        .route(
            "/api/reports/top-products",
            get(general::get_reports_top_products),
        )
        .route("/api/reports/profit", get(general::get_reports_profit))
        .route(
            "/api/reports/product-profitability",
            get(general::get_reports_product_profitability),
        )
        .route(
            "/api/reports/product-hour",
            get(general::get_reports_product_hour),
        )
        .route(
            "/api/reports/category-payment",
            get(general::get_reports_category_payment),
        )
        .route(
            "/api/reports/recipe-variance",
            get(general::get_reports_recipe_variance),
        )
        // Notifications
        .route(
            "/api/notifications/unread",
            get(notifications::get_unread_notifications),
        )
        .route(
            "/api/notifications/read/:id",
            patch(notifications::mark_notification_read),
        )
        .route(
            "/api/notifications/read-all",
            patch(notifications::mark_all_read),
        )
        .route("/api/notifications", get(notifications::get_notifications))
        // Audit
        .route("/api/audit", get(audit::get_audit_logs))
        // Users
        .route(
            "/api/users/:id",
            put(general::update_user).delete(general::delete_user),
        )
        .route(
            "/api/users",
            get(general::get_users).post(general::create_user),
        )
        // Config
        .route(
            "/api/config",
            get(general::get_config).put(general::update_config),
        )
        // Dashboard
        .route("/api/dashboard", get(general::get_dashboard))
        // Analytics
        .route("/api/analytics/daily", get(analytics::get_daily_summary))
        .route("/api/analytics/range", get(analytics::get_range))
        .route("/api/analytics/hourly", get(analytics::get_hourly))
        .route("/api/analytics/refresh", post(analytics::refresh_analytics))
        // Maintenance
        .route(
            "/api/maintenance/migrate-recalc",
            post(maintenance::migrate_recalc),
        )
        .with_state(state);

    // Optional: serve the static Next.js frontend (for browser clients / Android).
    // Set FRONTEND_DIST to the absolute path of the `out/` directory.
    if let Ok(frontend_dir) = std::env::var("FRONTEND_DIST") {
        let index = std::path::PathBuf::from(&frontend_dir).join("index.html");
        router = router.nest_service(
            "/",
            ServeDir::new(frontend_dir).fallback(ServeFile::new(index)),
        );
    }

    router.layer(cors)
}
