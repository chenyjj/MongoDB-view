use tauri::State;
use crate::error::AppError;
use crate::state::AppState;
use crate::types::{InsertResult, UpdateResult, DeleteResult};
use crate::utils::{json_to_bson_doc, to_bson_id};
use bson::doc;

#[tauri::command]
pub async fn db_insert(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
    collection_name: String,
    doc: serde_json::Value,
) -> Result<InsertResult, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let coll = db.collection::<bson::Document>(&collection_name);

    let bson_doc = json_to_bson_doc(&doc);

    let result = coll.insert_one(bson_doc)
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    let inserted_id = result.inserted_id.as_object_id()
        .map(|oid| oid.to_hex())
        .or_else(|| result.inserted_id.as_str().map(|s| s.to_string()))
        .or_else(|| result.inserted_id.as_i64().map(|i| i.to_string()));

    Ok(InsertResult {
        success: true,
        inserted_id,
        error: None,
    })
}

#[tauri::command]
pub async fn db_update(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
    collection_name: String,
    id: String,
    data: serde_json::Value,
) -> Result<UpdateResult, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let coll = db.collection::<bson::Document>(&collection_name);

    let filter = doc! { "_id": to_bson_id(&id) };
    let update_doc = json_to_bson_doc(&data);
    let update = doc! { "$set": update_doc };

    let result = coll.update_one(filter, update)
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    Ok(UpdateResult {
        success: true,
        modified_count: Some(result.modified_count),
        error: None,
    })
}

#[tauri::command]
pub async fn db_delete(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
    collection_name: String,
    id: String,
) -> Result<DeleteResult, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let coll = db.collection::<bson::Document>(&collection_name);

    let filter = doc! { "_id": to_bson_id(&id) };

    let result = coll.delete_one(filter)
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    Ok(DeleteResult {
        success: true,
        deleted_count: Some(result.deleted_count),
        error: None,
    })
}
