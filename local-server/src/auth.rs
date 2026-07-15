use async_trait::async_trait;
use axum::{
    extract::{FromRequestParts, State},
    http::{request::Parts, HeaderMap, StatusCode},
    Json,
};
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::models::*;
use crate::AppState;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AuthClaims {
    pub sub: String,
    pub role: String,
    pub exp: usize,
    pub iat: usize,
}

pub fn jwt_secret() -> String {
    std::env::var("JWT_SECRET").unwrap_or_else(|_| "restopro-local-secret-change-me".into())
}

pub fn generate_token(user_id: &str, role: &str) -> String {
    let now = chrono::Utc::now().timestamp() as usize;
    let exp = now + 60 * 60 * 24 * 7; // 7 days
    let claims = AuthClaims {
        sub: user_id.to_string(),
        role: role.to_string(),
        exp,
        iat: now,
    };
    let header = Header::new(Algorithm::HS256);
    let key = EncodingKey::from_secret(jwt_secret().as_bytes());
    encode(&header, &claims, &key).expect("JWT encode should not fail")
}

pub fn validate_token(token: &str) -> Result<AuthClaims, jsonwebtoken::errors::Error> {
    let key = DecodingKey::from_secret(jwt_secret().as_bytes());
    decode::<AuthClaims>(token, &key, &Validation::new(Algorithm::HS256)).map(|data| data.claims)
}

fn extract_bearer_token(headers: &HeaderMap) -> Option<String> {
    headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(|s| s.to_string())
}

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: String,
    pub role: String,
}

#[async_trait]
impl<S> FromRequestParts<S> for AuthUser
where
    S: Send + Sync,
{
    type Rejection = (StatusCode, Json<ErrorResponse>);

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let token = extract_bearer_token(&parts.headers).ok_or_else(|| {
            (
                StatusCode::UNAUTHORIZED,
                Json(ErrorResponse {
                    error: "Token requerido".into(),
                }),
            )
        })?;

        let claims = validate_token(&token).map_err(|_| {
            (
                StatusCode::UNAUTHORIZED,
                Json(ErrorResponse {
                    error: "Token inválido o expirado".into(),
                }),
            )
        })?;

        Ok(AuthUser {
            user_id: claims.sub,
            role: claims.role,
        })
    }
}

pub fn require_role(
    user: &AuthUser,
    allowed: &[&str],
) -> Result<(), (StatusCode, Json<ErrorResponse>)> {
    if allowed.contains(&user.role.as_str()) {
        Ok(())
    } else {
        Err((
            StatusCode::FORBIDDEN,
            Json(ErrorResponse {
                error: "No tiene permisos para realizar esta acción".into(),
            }),
        ))
    }
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Result<Json<serde_json::Value>, (StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();

    let user = db.query_row(
        "SELECT id, email, name, role, active, password_hash FROM users WHERE email = ?1",
        [&req.email],
        |row| {
            Ok(AppUser {
                id: row.get(0)?,
                email: row.get(1)?,
                name: row.get(2)?,
                role: row.get(3)?,
                active: row.get(4)?,
                password_hash: row.get(5)?,
            })
        },
    );

    match user {
        Ok(u) => {
            if !u.active {
                return Err((
                    StatusCode::FORBIDDEN,
                    Json(ErrorResponse {
                        error: "Usuario inactivo".into(),
                    }),
                ));
            }

            let valid = if let Some(ref hash) = u.password_hash {
                bcrypt::verify(&req.password, hash).unwrap_or(false)
            } else {
                false
            };

            if !valid {
                return Err((
                    StatusCode::UNAUTHORIZED,
                    Json(ErrorResponse {
                        error: "Credenciales inválidas".into(),
                    }),
                ));
            }

            let token = generate_token(&u.id, &u.role);
            Ok(Json(json!({
                "accessToken": token,
                "user": { "id": u.id, "email": u.email, "name": u.name, "role": u.role }
            })))
        }
        Err(_) => Err((
            StatusCode::UNAUTHORIZED,
            Json(ErrorResponse {
                error: "Credenciales inválidas".into(),
            }),
        )),
    }
}

pub async fn me(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<UserProfile>, (StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();
    let profile = db
        .query_row(
            "SELECT id, email, name, role FROM users WHERE id = ?1 AND active = 1",
            [&user.user_id],
            |row| {
                Ok(UserProfile {
                    id: row.get(0)?,
                    email: row.get(1)?,
                    name: row.get(2)?,
                    role: row.get(3)?,
                })
            },
        )
        .map_err(|_| {
            (
                StatusCode::UNAUTHORIZED,
                Json(ErrorResponse {
                    error: "No autenticado".into(),
                }),
            )
        })?;

    Ok(Json(profile))
}

pub async fn update_profile(
    State(state): State<AppState>,
    user: AuthUser,
    Json(req): Json<ProfileUpdateRequest>,
) -> Result<Json<UserProfile>, (StatusCode, Json<ErrorResponse>)> {
    let db = state.db.conn.lock().unwrap();

    if let Some(ref name) = req.name {
        db.execute(
            "UPDATE users SET name = ?1 WHERE id = ?2",
            [name.as_str(), &user.user_id],
        )
        .map_err(|e| err(&e))?;
    }
    if let Some(ref role) = req.role {
        require_role(&user, &["gerente"])?;
        db.execute(
            "UPDATE users SET role = ?1 WHERE id = ?2",
            [role.as_str(), &user.user_id],
        )
        .map_err(|e| err(&e))?;
    }

    let profile = db
        .query_row(
            "SELECT id, email, name, role FROM users WHERE id = ?1",
            [&user.user_id],
            |row| {
                Ok(UserProfile {
                    id: row.get(0)?,
                    email: row.get(1)?,
                    name: row.get(2)?,
                    role: row.get(3)?,
                })
            },
        )
        .map_err(|_| {
            (
                StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "Usuario no encontrado".into(),
                }),
            )
        })?;

    Ok(Json(profile))
}

fn err(e: &rusqlite::Error) -> (StatusCode, Json<ErrorResponse>) {
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(ErrorResponse {
            error: e.to_string(),
        }),
    )
}
