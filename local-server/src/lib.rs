pub mod auth;
pub mod db;
pub mod handlers;
pub mod models;
pub mod paths;
pub mod router;
pub mod ws;

use db::Database;
use std::sync::Arc;
use tokio::sync::broadcast;

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Database>,
    pub ws_tx: broadcast::Sender<String>,
}
