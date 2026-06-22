use axum::{extract::{State, Multipart}, Json};
use serde_json::json;
use std::path::PathBuf;

use crate::auth::{AuthUser, require_role};
use crate::models::*;
use crate::AppState;

const ALLOWED_MIME: [&str; 3] = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE: usize = 5 * 1024 * 1024; // 5MB

pub async fn upload_product_image(
    State(_state): State<AppState>,
    user: AuthUser,
    mut multipart: Multipart,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;

    let upload_dir = std::env::var("UPLOAD_DIR").unwrap_or_else(|_| "uploads".into());
    let base_path = PathBuf::from(&upload_dir);
    tokio::fs::create_dir_all(&base_path).await.map_err(|e| (
        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
        Json(ErrorResponse { error: format!("No se pudo crear directorio de uploads: {}", e) }),
    ))?;

    let mut saved_file: Option<String> = None;

    while let Some(field) = multipart.next_field().await.map_err(|e| (
        axum::http::StatusCode::BAD_REQUEST,
        Json(ErrorResponse { error: format!("Error leyendo multipart: {}", e) }),
    ))? {
        let name = field.name().unwrap_or_default().to_string();
        if name != "image" {
            continue;
        }

        let content_type = field.content_type().unwrap_or_default().to_string();
        if !ALLOWED_MIME.contains(&content_type.as_str()) {
            return Err((axum::http::StatusCode::BAD_REQUEST, Json(ErrorResponse {
                error: format!("Tipo de archivo no permitido: {}. Use jpeg, png o webp.", content_type),
            })));
        }

        let data = field.bytes().await.map_err(|e| (
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse { error: format!("Error leyendo archivo: {}", e) }),
        ))?;

        if data.len() > MAX_SIZE {
            return Err((axum::http::StatusCode::BAD_REQUEST, Json(ErrorResponse {
                error: "Archivo demasiado grande. Máximo 5MB.".into(),
            })));
        }

        let ext = match content_type.as_str() {
            "image/png" => "png",
            "image/webp" => "webp",
            _ => "jpg",
        };
        let filename = format!("{}.{}.{}", uuid::Uuid::new_v4(), chrono::Utc::now().timestamp_millis(), ext);
        let file_path = base_path.join(&filename);

        tokio::fs::write(&file_path, &data).await.map_err(|e| (
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse { error: format!("Error guardando archivo: {}", e) }),
        ))?;

        saved_file = Some(filename);
        break;
    }

    let filename = saved_file.ok_or((axum::http::StatusCode::BAD_REQUEST, Json(ErrorResponse {
        error: "No se recibió ninguna imagen".into(),
    })))?;

    let public_url = format!("/uploads/{}", filename);
    Ok(Json(json!({ "success": true, "filename": filename, "url": public_url })))
}
