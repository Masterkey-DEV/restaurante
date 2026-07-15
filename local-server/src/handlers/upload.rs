use axum::{
    extract::{Multipart, State},
    Json,
};
use serde_json::json;
use std::io::Cursor;
use std::path::PathBuf;

use crate::auth::{require_role, AuthUser};
use crate::models::*;
use crate::AppState;

const ALLOWED_MIME: [&str; 3] = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE: usize = 5 * 1024 * 1024; // 5MB
const TARGET_WIDTH: u32 = 600;
const TARGET_HEIGHT: u32 = 450; // 4:3 aspect ratio

pub async fn upload_product_image(
    State(_state): State<AppState>,
    user: AuthUser,
    mut multipart: Multipart,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;

    let upload_dir = std::env::var("UPLOAD_DIR").unwrap_or_else(|_| "uploads".into());
    let base_path = PathBuf::from(&upload_dir);
    tokio::fs::create_dir_all(&base_path).await.map_err(|e| {
        (
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: format!("No se pudo crear directorio de uploads: {}", e),
            }),
        )
    })?;

    let mut saved_file: Option<String> = None;

    while let Some(field) = multipart.next_field().await.map_err(|e| {
        (
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: format!("Error leyendo multipart: {}", e),
            }),
        )
    })? {
        let name = field.name().unwrap_or_default().to_string();
        if name != "image" {
            continue;
        }

        let content_type = field.content_type().unwrap_or_default().to_string();
        if !ALLOWED_MIME.contains(&content_type.as_str()) {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: format!(
                        "Tipo de archivo no permitido: {}. Use jpeg, png o webp.",
                        content_type
                    ),
                }),
            ));
        }

        let data = field.bytes().await.map_err(|e| {
            (
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: format!("Error leyendo archivo: {}", e),
                }),
            )
        })?;

        if data.len() > MAX_SIZE {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "Archivo demasiado grande. Máximo 5MB.".into(),
                }),
            ));
        }

        let processed = process_image(&data).map_err(|e| {
            (
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: format!("Error procesando imagen: {}", e),
                }),
            )
        })?;

        let filename = format!(
            "{}.{}.jpg",
            uuid::Uuid::new_v4(),
            chrono::Utc::now().timestamp_millis()
        );
        let file_path = base_path.join(&filename);

        tokio::fs::write(&file_path, &processed)
            .await
            .map_err(|e| {
                (
                    axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                    Json(ErrorResponse {
                        error: format!("Error guardando archivo: {}", e),
                    }),
                )
            })?;

        saved_file = Some(filename);
        break;
    }

    let filename = saved_file.ok_or((
        axum::http::StatusCode::BAD_REQUEST,
        Json(ErrorResponse {
            error: "No se recibió ninguna imagen".into(),
        }),
    ))?;

    let public_url = format!("/uploads/{}", filename);
    Ok(Json(
        json!({ "success": true, "filename": filename, "url": public_url }),
    ))
}

fn process_image(data: &[u8]) -> Result<Vec<u8>, String> {
    let img = image::load_from_memory(data)
        .map_err(|e| format!("No se pudo decodificar la imagen: {}", e))?;

    let (orig_width, orig_height) = (img.width() as f64, img.height() as f64);

    // Resize so the image fully covers the target dimensions (object-cover behavior).
    let scale = f64::max(
        TARGET_WIDTH as f64 / orig_width,
        TARGET_HEIGHT as f64 / orig_height,
    );

    let resized_width = ((orig_width * scale).round() as u32).max(TARGET_WIDTH);
    let resized_height = ((orig_height * scale).round() as u32).max(TARGET_HEIGHT);

    let resized = img.resize(
        resized_width,
        resized_height,
        image::imageops::FilterType::Lanczos3,
    );

    // Crop from the center to exact target size.
    let crop_x = (resized.width() - TARGET_WIDTH) / 2;
    let crop_y = (resized.height() - TARGET_HEIGHT) / 2;
    let cropped = resized.crop_imm(crop_x, crop_y, TARGET_WIDTH, TARGET_HEIGHT);

    let rgb = cropped.to_rgb8();
    let mut output = Cursor::new(Vec::new());
    rgb.write_to(&mut output, image::ImageFormat::Jpeg)
        .map_err(|e| format!("No se pudo codificar la imagen: {}", e))?;

    Ok(output.into_inner())
}

pub async fn upload_business_logo(
    State(_state): State<AppState>,
    user: AuthUser,
    mut multipart: Multipart,
) -> Result<Json<serde_json::Value>, (axum::http::StatusCode, Json<ErrorResponse>)> {
    require_role(&user, &["gerente"])?;

    let upload_dir = std::env::var("UPLOAD_DIR").unwrap_or_else(|_| "uploads".into());
    let logos_dir = PathBuf::from(&upload_dir).join("logos");
    tokio::fs::create_dir_all(&logos_dir).await.map_err(|e| {
        (
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            Json(ErrorResponse {
                error: format!("No se pudo crear directorio de logos: {}", e),
            }),
        )
    })?;

    let mut saved_file: Option<String> = None;

    while let Some(field) = multipart.next_field().await.map_err(|e| {
        (
            axum::http::StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: format!("Error leyendo multipart: {}", e),
            }),
        )
    })? {
        let name = field.name().unwrap_or_default().to_string();
        if name != "image" {
            continue;
        }

        let content_type = field.content_type().unwrap_or_default().to_string();
        if !ALLOWED_MIME.contains(&content_type.as_str()) {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: format!(
                        "Tipo de archivo no permitido: {}. Use jpeg, png o webp.",
                        content_type
                    ),
                }),
            ));
        }

        let data = field.bytes().await.map_err(|e| {
            (
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: format!("Error leyendo archivo: {}", e),
                }),
            )
        })?;

        if data.len() > MAX_SIZE {
            return Err((
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: "Archivo demasiado grande. Máximo 5MB.".into(),
                }),
            ));
        }

        let processed = process_logo(&data).map_err(|e| {
            (
                axum::http::StatusCode::BAD_REQUEST,
                Json(ErrorResponse {
                    error: format!("Error procesando imagen: {}", e),
                }),
            )
        })?;

        let filename = format!("logo.{}.png", uuid::Uuid::new_v4());
        let file_path = logos_dir.join(&filename);

        tokio::fs::write(&file_path, &processed)
            .await
            .map_err(|e| {
                (
                    axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                    Json(ErrorResponse {
                        error: format!("Error guardando archivo: {}", e),
                    }),
                )
            })?;

        saved_file = Some(filename);
        break;
    }

    let filename = saved_file.ok_or((
        axum::http::StatusCode::BAD_REQUEST,
        Json(ErrorResponse {
            error: "No se recibió ninguna imagen".into(),
        }),
    ))?;

    let public_url = format!("/uploads/logos/{}", filename);
    Ok(Json(
        json!({ "success": true, "filename": filename, "url": public_url }),
    ))
}

fn process_logo(data: &[u8]) -> Result<Vec<u8>, String> {
    let img = image::load_from_memory(data)
        .map_err(|e| format!("No se pudo decodificar la imagen: {}", e))?;

    const MAX_WIDTH: u32 = 800;
    const MAX_HEIGHT: u32 = 800;

    let (orig_width, orig_height) = (img.width(), img.height());

    let scale = f64::min(
        MAX_WIDTH as f64 / orig_width as f64,
        MAX_HEIGHT as f64 / orig_height as f64,
    );

    let (resized_width, resized_height) = if scale < 1.0 {
        (
            (orig_width as f64 * scale).round() as u32,
            (orig_height as f64 * scale).round() as u32,
        )
    } else {
        (orig_width, orig_height)
    };

    let resized = img.resize(
        resized_width,
        resized_height,
        image::imageops::FilterType::Lanczos3,
    );

    let rgba = resized.to_rgba8();
    let mut output = Cursor::new(Vec::new());
    rgba.write_to(&mut output, image::ImageFormat::Png)
        .map_err(|e| format!("No se pudo codificar la imagen: {}", e))?;

    Ok(output.into_inner())
}
