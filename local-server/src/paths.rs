use std::path::{Path, PathBuf};

/// Resolves the directory where RestoPro keeps its persistent data:
/// database, uploads, backups, etc.
///
/// Order of precedence:
/// 1. `RESTOPRO_DATA_DIR` environment variable.
/// 2. `C:\RestoProData` on Windows (created if it does not exist).
/// 3. `restopro-data` inside the current working directory as a fallback.
pub fn data_dir() -> PathBuf {
    if let Ok(dir) = std::env::var("RESTOPRO_DATA_DIR") {
        let path = PathBuf::from(dir);
        ensure_dir(&path);
        return path;
    }

    #[cfg(target_os = "windows")]
    let default = PathBuf::from(r"C:\RestoProData");
    #[cfg(not(target_os = "windows"))]
    let default = std::env::current_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("restopro-data");

    ensure_dir(&default);
    default
}

pub fn db_path() -> PathBuf {
    data_dir().join("restopro.db")
}

pub fn uploads_dir() -> PathBuf {
    data_dir().join("uploads")
}

pub fn backups_dir() -> PathBuf {
    data_dir().join("backups")
}

pub fn ensure_dir<P: AsRef<Path>>(path: P) {
    let path = path.as_ref();
    if !path.exists() {
        if let Err(e) = std::fs::create_dir_all(path) {
            eprintln!(
                "[RestoPro] No se pudo crear el directorio {}: {}",
                path.display(),
                e
            );
        }
    }
}
