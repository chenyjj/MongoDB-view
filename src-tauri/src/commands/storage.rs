use std::path::PathBuf;
use tauri::{AppHandle, Manager};

use crate::error::AppError;

// 当前应用的数据文件位于 app_data_dir/data.json，
// 由前端把 localStorage 快照镜像到该文件，从而摆脱浏览器缓存 / WebView 分区不稳定的问题。
fn data_file(app: &AppHandle) -> Result<PathBuf, AppError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::DatabaseError(format!("获取数据目录失败: {e}")))?;
    std::fs::create_dir_all(&dir)
        .map_err(|e| AppError::DatabaseError(format!("创建数据目录失败: {e}")))?;
    Ok(dir.join("data.json"))
}

fn read_file(path: &PathBuf) -> Result<Option<String>, AppError> {
    if !path.exists() {
        return Ok(None);
    }
    match std::fs::read_to_string(path) {
        Ok(s) => Ok(Some(s)),
        Err(e) => Err(AppError::DatabaseError(format!("读取文件失败: {e}"))),
    }
}

#[tauri::command]
pub fn fs_load_data(app: AppHandle) -> Result<Option<String>, AppError> {
    read_file(&data_file(&app)?)
}

#[tauri::command]
pub fn fs_save_data(app: AppHandle, content: String) -> Result<(), AppError> {
    let path = data_file(&app)?;
    std::fs::write(&path, content).map_err(|e| AppError::DatabaseError(format!("写入数据失败: {e}")))?;
    Ok(())
}

// 旧版 Electron 的持久化文件（AppData/Roaming/MongoDBViewer/data.json），用于首次启动迁移。
#[tauri::command]
pub fn fs_load_legacy() -> Result<Option<String>, AppError> {
    let apd = match std::env::var("APPDATA") {
        Ok(v) => v,
        Err(_) => return Ok(None),
    };
    let path = PathBuf::from(apd).join("MongoDBViewer").join("data.json");
    read_file(&path)
}