use std::sync::Arc;
use tauri::State;
use crate::error::AppError;
use crate::state::AppState;
use crate::types::ConnectResult;
use crate::utils::validate_connection_string;
use bson::doc;
use mongodb::{Client, options::ClientOptions};

#[tauri::command]
pub async fn db_connect(
    state: State<'_, AppState>,
    connection_string: String,
) -> Result<ConnectResult, AppError> {
    validate_connection_string(&connection_string).map_err(AppError::InvalidConnectionString)?;

    let client_options = ClientOptions::parse(&connection_string)
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;
    let client = Client::with_options(client_options)
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    client
        .database("admin")
        .run_command(doc! { "ping": 1 })
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    let conn_id = format!("{}_{}",
        chrono::Utc::now().timestamp_millis(),
        rand::random::<u32>()
    );

    state.clients.write().await.insert(
        conn_id.clone(),
        Arc::new(client),
    );

    Ok(ConnectResult {
        success: true,
        connection_id: Some(conn_id),
        error: None,
    })
}

#[tauri::command]
pub async fn db_disconnect(
    state: State<'_, AppState>,
    conn_id: String,
) -> Result<ConnectResult, AppError> {
    let mut clients = state.clients.write().await;
    clients.remove(&conn_id);

    state.clear_connection_cache(&conn_id).await;

    Ok(ConnectResult {
        success: true,
        connection_id: None,
        error: None,
    })
}

#[tauri::command]
pub async fn db_ping(
    state: State<'_, AppState>,
    conn_id: String,
) -> Result<bool, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;
    client
        .database("admin")
        .run_command(doc! { "ping": 1 })
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;
    Ok(true)
}
