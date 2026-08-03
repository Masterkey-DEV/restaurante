use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Category {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Product {
    pub id: String,
    pub code: String,
    pub name: String,
    pub description: Option<String>,
    pub price: f64,
    pub category_id: String,
    pub category_name: Option<String>,
    pub image_url: Option<String>,
    pub image_path: Option<String>,
    pub iva_percentage: f64,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Table {
    pub id: String,
    pub table_number: i32,
    pub capacity: i32,
    pub status: String,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Reservation {
    pub id: String,
    pub table_id: String,
    pub customer_name: String,
    pub customer_phone: Option<String>,
    pub reservation_date: String,
    pub reservation_time: String,
    pub guest_count: i32,
    pub status: String,
    pub notes: Option<String>,
    pub created_by: Option<String>,
    pub created_at: String,
    pub table_number: Option<i32>,
    pub table_capacity: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppUser {
    pub id: String,
    pub email: String,
    pub name: String,
    pub role: String,
    pub active: bool,
    pub password_hash: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProductNameRef {
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderItem {
    pub id: String,
    pub order_id: String,
    pub product_id: String,
    pub quantity: i32,
    pub unit_price: f64,
    pub discount: f64,
    pub notes: Option<String>,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub principle: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub soup: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub product_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub products: Option<ProductNameRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Order {
    pub id: String,
    pub table_id: Option<String>,
    pub table_ids: Option<Vec<String>>,
    pub user_id: String,
    pub status: String,
    pub subtotal: f64,
    pub discount: f64,
    pub iva: f64,
    pub delivery_fee: f64,
    pub container_fee: f64,
    pub total: f64,
    pub notes: Option<String>,
    pub created_at: String,
    pub waiter_name: Option<String>,
    pub table_number: Option<i32>,
    pub items: Option<Vec<OrderItem>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Payment {
    pub id: String,
    pub order_id: String,
    pub payment_type: String,
    pub amount: f64,
    pub reference: Option<String>,
    pub user_id: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TiqueteraUser {
    pub id: String,
    pub name: String,
    pub document: Option<String>,
    pub monthly_fee: f64,
    pub meals_total: i32,
    pub meals_used: i32,
    pub meal_max_price: f64,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub active: bool,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TiqueteraUsage {
    pub id: String,
    pub tiquetera_user_id: String,
    pub order_id: Option<String>,
    pub meal_date: String,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateTiqueteraUserRequest {
    pub name: String,
    pub document: Option<String>,
    pub monthly_fee: Option<f64>,
    pub meals_total: Option<i32>,
    pub meal_max_price: Option<f64>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateTiqueteraUserRequest {
    pub name: Option<String>,
    pub document: Option<String>,
    pub monthly_fee: Option<f64>,
    pub meals_total: Option<i32>,
    pub meals_used: Option<i32>,
    pub meal_max_price: Option<f64>,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub active: Option<bool>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CashRegister {
    pub id: String,
    pub user_id: String,
    pub initial_amount: f64,
    pub total_sales: f64,
    pub total_manual_expenses: f64,
    pub total_manual_income: f64,
    pub expected_cash: f64,
    pub counted_cash: Option<f64>,
    pub difference: Option<f64>,
    pub status: String,
    pub opened_at: String,
    pub closed_at: Option<String>,
    pub observations: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CashRegisterMovement {
    pub id: String,
    pub cash_register_id: String,
    pub user_id: String,
    #[serde(rename = "type")]
    pub movement_type: String,
    pub amount: f64,
    pub description: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Invoice {
    pub id: String,
    pub order_id: String,
    pub invoice_number: String,
    pub customer_name: Option<String>,
    pub customer_document_type: Option<String>,
    pub customer_document_number: Option<String>,
    pub customer_email: Option<String>,
    pub customer_phone: Option<String>,
    pub customer_address: Option<String>,
    pub subtotal: f64,
    pub iva: f64,
    pub iva_total: f64,
    pub discount: f64,
    pub delivery_fee: f64,
    pub container_fee: f64,
    pub total: f64,
    pub status: String,
    pub created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub invoice_items: Option<Vec<InvoiceItem>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InvoiceItem {
    pub id: String,
    pub invoice_id: String,
    pub product_id: Option<String>,
    pub description: Option<String>,
    pub quantity: i32,
    pub unit_price: f64,
    pub iva_percentage: f64,
    pub iva_amount: f64,
    pub subtotal: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditNote {
    pub id: String,
    pub invoice_id: String,
    pub credit_note_number: String,
    pub reason: Option<String>,
    pub total: f64,
    pub user_id: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RestaurantConfig {
    pub id: String,
    pub business_name: String,
    pub nit: String,
    pub address: String,
    pub phone: String,
    pub iva_percentage: f64,
    pub include_iva: bool,
    pub suggested_tip: f64,
    pub invoice_prefix: String,
    pub logo_path: Option<String>,
    pub kitchen_printer_ip: Option<String>,
    pub kitchen_printer_port: Option<i32>,
    pub principio_options: Option<String>,
    pub sopa_options: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InventoryItem {
    pub id: String,
    pub product_id: String,
    pub stock_current: f64,
    pub stock_minimum: f64,
    pub cost: f64,
    pub unit_of_measure: String,
    pub supplier_id: Option<String>,
    pub product_name: Option<String>,
    pub product_code: Option<String>,
    pub supplier_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InventoryMovement {
    pub id: String,
    pub inventory_id: Option<String>,
    pub product_id: String,
    #[serde(rename = "type")]
    pub movement_type: String,
    pub quantity: f64,
    pub stock_before: f64,
    pub stock_after: f64,
    pub user_id: String,
    pub observation: Option<String>,
    pub created_at: String,
    pub product_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Supplier {
    pub id: String,
    pub name: String,
    pub contact_name: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecipeIngredient {
    pub id: String,
    pub product_id: String,
    pub inventory_id: String,
    pub quantity: f64,
    pub unit_of_measure: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Notification {
    pub id: String,
    #[serde(rename = "type")]
    pub notification_type: String,
    pub message: Option<String>,
    pub read: bool,
    pub reference_id: Option<String>,
    pub reference_type: Option<String>,
    pub user_id: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditLog {
    pub id: String,
    pub user_id: Option<String>,
    pub action: String,
    pub entity: String,
    pub entity_id: Option<String>,
    pub old_values: Option<String>,
    pub new_values: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnalyticsDailySummary {
    pub id: String,
    pub summary_date: String,
    pub total_sales: f64,
    pub total_orders: i64,
    pub avg_ticket: f64,
    pub total_iva: f64,
    pub total_discount: f64,
    pub cash_orders: i64,
    pub card_orders: i64,
    pub transfer_orders: i64,
    pub other_payment_orders: i64,
    pub cash_total: f64,
    pub card_total: f64,
    pub transfer_total: f64,
    pub other_payment_total: f64,
    pub total_expenses: f64,
    pub total_manual_income: f64,
    pub peak_hour: Option<i32>,
    pub peak_hour_sales: f64,
    pub active_cash_registers: i64,
    pub closed_cash_registers: i64,
    pub total_counted_cash: f64,
    pub total_expected_cash: f64,
    pub cash_difference: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnalyticsHourlySales {
    pub id: String,
    pub hour: i32,
    pub sales_date: String,
    pub total: f64,
    pub order_count: i64,
    pub avg_ticket: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardData {
    pub total_sales: f64,
    pub order_count: i64,
    pub total_expenses: f64,
    pub total_manual_income: f64,
    pub free_tables: i64,
    pub occupied_tables: i64,
    pub total_tables: i64,
    pub low_stock: Vec<InventoryItem>,
    pub pending_invoices: Vec<Invoice>,
    pub from: String,
    pub to: String,
}

// ── Request/Response types ──────────────────────────

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Serialize)]
pub struct LoginResponse {
    #[serde(rename = "accessToken")]
    pub access_token: String,
    pub user: UserProfile,
}

#[derive(Debug, Serialize)]
pub struct UserProfile {
    pub id: String,
    pub email: String,
    pub name: String,
    pub role: String,
}

#[derive(Debug, Deserialize)]
pub struct ProfileUpdateRequest {
    pub name: Option<String>,
    pub role: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateOrderRequest {
    pub table_id: Option<String>,
    pub table_ids: Option<Vec<String>>,
    pub status: Option<String>,
    pub subtotal: Option<f64>,
    pub discount: Option<f64>,
    pub iva: Option<f64>,
    pub delivery_fee: Option<f64>,
    pub container_fee: Option<f64>,
    pub total: Option<f64>,
    pub notes: Option<String>,
    pub items: Option<Vec<CreateOrderItem>>,
}

#[derive(Debug, Deserialize)]
pub struct CreateOrderItem {
    pub product_id: String,
    pub quantity: i32,
    pub unit_price: f64,
    pub notes: Option<String>,
    pub discount: Option<f64>,
    #[serde(default)]
    pub principle: Option<String>,
    #[serde(default)]
    pub soup: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AddItemsRequest {
    pub items: Vec<CreateOrderItem>,
}

#[derive(Debug, Deserialize)]
pub struct MergeTablesRequest {
    pub table_ids: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct SplitBillRequest {
    pub order_id: String,
    pub groups: Vec<SplitBillGroup>,
    pub customer_name: Option<String>,
    pub customer_document_type: Option<String>,
    pub customer_document_number: Option<String>,
    pub customer_email: Option<String>,
    pub customer_phone: Option<String>,
    pub customer_address: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SplitBillGroup {
    pub label: Option<String>,
    pub item_ids: Vec<String>,
    pub payments: Vec<PaymentSplit>,
}

#[derive(Debug, Deserialize)]
pub struct OrderStatusRequest {
    pub status: String,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateTableStatusRequest {
    pub status: String,
}

#[derive(Debug, Deserialize)]
pub struct MixedPaymentRequest {
    pub order_id: String,
    pub splits: Vec<PaymentSplit>,
    pub customer_name: Option<String>,
    pub customer_document_type: Option<String>,
    pub customer_document_number: Option<String>,
    pub customer_email: Option<String>,
    pub customer_phone: Option<String>,
    pub customer_address: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PaymentSplit {
    #[serde(rename = "type")]
    pub payment_type: String,
    pub amount: f64,
    pub reference: Option<String>,
    pub tiquetera_user_id: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct MixedPaymentResponse {
    pub payments: Vec<Payment>,
    pub change: f64,
}

#[derive(Debug, Deserialize)]
pub struct CreatePaymentRequest {
    pub order_id: String,
    #[serde(rename = "type")]
    pub payment_type: String,
    pub amount: f64,
    pub reference: Option<String>,
    pub customer_name: Option<String>,
    pub customer_document_type: Option<String>,
    pub customer_document_number: Option<String>,
    pub customer_email: Option<String>,
    pub customer_phone: Option<String>,
    pub customer_address: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct OpenRegisterRequest {
    pub initial_amount: f64,
    pub observations: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CloseRegisterRequest {
    pub counted_cash: f64,
    pub observations: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CashMovementRequest {
    #[serde(rename = "type")]
    pub movement_type: String,
    pub amount: f64,
    pub description: Option<String>,
    pub cash_register_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateInvoiceRequest {
    pub order_id: String,
    pub customer_name: Option<String>,
    pub customer_document_type: Option<String>,
    pub customer_document_number: Option<String>,
    pub customer_email: Option<String>,
    pub customer_phone: Option<String>,
    pub customer_address: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreditNoteRequest {
    pub invoice_id: String,
    pub reason: Option<String>,
    pub total: f64,
}

#[derive(Debug, Deserialize)]
pub struct CreateUserRequest {
    pub email: String,
    pub password: String,
    pub name: String,
    pub role: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateUserRequest {
    pub name: Option<String>,
    pub role: Option<String>,
    pub active: Option<bool>,
    pub password: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct InventoryCreateRequest {
    pub product_id: String,
    pub stock_current: f64,
    pub stock_minimum: f64,
    pub cost: f64,
    pub unit_of_measure: String,
    pub supplier_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct InventoryUpdateRequest {
    pub stock_current: Option<f64>,
    pub stock_minimum: Option<f64>,
    pub cost: Option<f64>,
    pub unit_of_measure: Option<String>,
    pub supplier_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct InventoryMovementRequest {
    pub product_id: String,
    #[serde(rename = "type")]
    pub movement_type: String,
    pub quantity: f64,
    pub observation: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ConfigUpdateRequest {
    pub business_name: Option<String>,
    pub nit: Option<String>,
    pub address: Option<String>,
    pub phone: Option<String>,
    pub iva_percentage: Option<f64>,
    pub include_iva: Option<bool>,
    pub suggested_tip: Option<f64>,
    pub invoice_prefix: Option<String>,
    pub logo_path: Option<String>,
    pub kitchen_printer_ip: Option<String>,
    pub kitchen_printer_port: Option<i32>,
    pub principio_options: Option<String>,
    pub sopa_options: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ReservationRequest {
    pub table_id: String,
    pub customer_name: String,
    pub customer_phone: Option<String>,
    pub reservation_date: String,
    pub reservation_time: String,
    pub guest_count: i32,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ReservationStatusRequest {
    pub status: String,
}

#[derive(Debug, Deserialize)]
pub struct KitchenIncidentRequest {
    pub order_id: String,
    pub message: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateNotificationRequest {
    #[serde(rename = "type")]
    pub notification_type: String,
    pub message: String,
    pub reference_id: Option<String>,
    pub reference_type: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ApiListResponse<T: Serialize> {
    pub data: Vec<T>,
    pub count: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page_size: Option<usize>,
}

#[derive(Debug, Serialize)]
pub struct ErrorResponse {
    pub error: String,
}

#[derive(Debug, Serialize)]
pub struct SalesReport {
    pub orders: Vec<Order>,
    pub total: f64,
    pub count: i64,
    pub from: Option<String>,
    pub to: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TopProduct {
    pub name: String,
    pub quantity: i64,
}

#[derive(Debug, Serialize)]
pub struct ProfitReport {
    pub total_sales: f64,
    pub cost_of_sales: f64,
    pub gross_profit: f64,
    pub total_expenses: f64,
    pub net_profit: f64,
}
