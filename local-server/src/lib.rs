pub mod models;
pub mod db;
pub mod handlers;
pub mod router;
pub mod ws;
pub mod auth;
pub mod paths;

use std::sync::Arc;
use tokio::sync::broadcast;
use db::Database;

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Database>,
    pub ws_tx: broadcast::Sender<String>,
}
