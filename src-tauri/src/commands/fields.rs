use futures_util::StreamExt;
use tauri::State;
use crate::error::AppError;
use crate::state::{AppState, FieldCacheKey};
use crate::types::FieldsResult;
use crate::utils::json_to_bson_doc;
use bson::doc;

#[tauri::command]
pub async fn db_get_fields(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
    collection_name: String,
    force: Option<bool>,
) -> Result<FieldsResult, AppError> {
    let cache_key = FieldCacheKey::new(&conn_id, &db_name, &collection_name);

    if force != Some(true) {
        if let Some(fields) = state.get_cached_fields(&cache_key).await {
            return Ok(FieldsResult {
                success: true,
                fields: Some(fields),
                error: None,
            });
        }
    }

    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let coll = db.collection::<bson::Document>(&collection_name);

    // Use $sample to sample up to 500 documents, then recursively discover all fields
    let pipeline = vec![
        doc! { "$sample": { "size": 500 } },
    ];
    let mut cursor = coll.aggregate(pipeline)
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    let mut all_fields = std::collections::HashSet::new();
    while let Some(result) = cursor.next().await {
        let doc = result.map_err(|e| AppError::DatabaseError(e.to_string()))?;
        collect_fields_from_doc(&doc, "", &mut all_fields);
    }

    let mut fields: Vec<String> = all_fields.into_iter().collect();
    if let Some(pos) = fields.iter().position(|f| f == "_id") {
        fields.remove(pos);
        fields.insert(0, "_id".to_string());
    }

    fields.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));

    state.set_cached_fields(cache_key, fields.clone()).await;

    Ok(FieldsResult {
        success: true,
        fields: Some(fields),
        error: None,
    })
}

#[tauri::command]
pub async fn db_delete_field(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
    collection_name: String,
    field: String,
    confirm: Option<bool>,
) -> Result<crate::types::UpdateResult, AppError> {
    if confirm != Some(true) {
        let clients = state.clients.read().await;
        let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;
        let db = client.database(&db_name);
        let coll = db.collection::<bson::Document>(&collection_name);

        let count = coll.count_documents(doc! {}).await.map_err(|e| AppError::DatabaseError(e.to_string()))?;

        return Ok(crate::types::UpdateResult {
            success: false,
            modified_count: None,
            error: Some(format!("About to delete field '{}' from collection '{}', affecting {} documents. Set confirm=true to proceed.", collection_name, field, count)),
        });
    }

    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let coll = db.collection::<bson::Document>(&collection_name);

    let result = coll.update_many(
        doc! {},
        doc! { "$unset": { &field: "" } },
    ).await.map_err(|e| AppError::DatabaseError(e.to_string()))?;

    let cache_key = FieldCacheKey::new(&conn_id, &db_name, &collection_name);
    state.remove_cached_fields(&cache_key).await;

    Ok(crate::types::UpdateResult {
        success: true,
        modified_count: Some(result.modified_count),
        error: None,
    })
}

#[tauri::command]
pub async fn db_clear_field(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
    collection_name: String,
    field: String,
    filter: Option<serde_json::Value>,
) -> Result<crate::types::UpdateResult, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let coll = db.collection::<bson::Document>(&collection_name);

    let bson_filter = filter
        .as_ref()
        .filter(|f| !f.is_null())
        .map(|f| json_to_bson_doc(f))
        .unwrap_or_default();

    let result = coll.update_many(
        bson_filter,
        doc! { "$set": { &field: null } },
    ).await.map_err(|e| AppError::DatabaseError(e.to_string()))?;

    Ok(crate::types::UpdateResult {
        success: true,
        modified_count: Some(result.modified_count),
        error: None,
    })
}

fn collect_fields_from_doc(
    doc: &bson::Document,
    prefix: &str,
    field_set: &mut std::collections::HashSet<String>,
) {
    for (key, value) in doc {
        let field_path = if prefix.is_empty() {
            key.clone()
        } else {
            format!("{}.{}", prefix, key)
        };

        match value {
            bson::Bson::Array(arr) => {
                field_set.insert(format!("{}[]", field_path));
                if let Some(first) = arr.first() {
                    if let bson::Bson::Document(d) = first {
                        collect_fields_from_doc(d, &format!("{}[]", field_path), field_set);
                    }
                }
            }
            bson::Bson::Document(d) => {
                field_set.insert(field_path.clone());
                collect_fields_from_doc(d, &field_path, field_set);
            }
            _ => {
                field_set.insert(field_path);
            }
        }
    }
}
