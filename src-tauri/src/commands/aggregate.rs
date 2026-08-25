use futures_util::StreamExt;
use tauri::State;
use crate::error::AppError;
use crate::state::AppState;
use crate::types::{AggregateResult, FieldValueDoc, FieldValuesResult};
use crate::utils::json_to_bson_doc;
use bson::doc;

#[tauri::command]
pub async fn db_aggregate_sum(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
    collection_name: String,
    field: String,
    filter: Option<serde_json::Value>,
) -> Result<AggregateResult, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let coll = db.collection::<bson::Document>(&collection_name);

    let mut pipeline = Vec::new();

    if let Some(f) = filter {
        let bson_f = json_to_bson_doc(&f);
        if !bson_f.is_empty() {
            pipeline.push(doc! { "$match": bson_f });
        }
    }

    pipeline.push(doc! {
        "$group": {
            "_id": null,
            "total": {
                "$sum": {
                    "$convert": {
                        "input": format!("${}", field),
                        "to": "double",
                        "onError": 0,
                        "onNull": 0
                    }
                }
            }
        }
    });

    let mut cursor = coll.aggregate(pipeline)
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    let total = if let Some(result) = cursor.next().await {
        let doc = result.map_err(|e| AppError::DatabaseError(e.to_string()))?;
        doc.get_f64("total").unwrap_or(0.0)
    } else {
        0.0
    };

    Ok(AggregateResult {
        success: true,
        total: Some(total),
        error: None,
    })
}

#[tauri::command]
pub async fn db_list_field_values(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
    collection_name: String,
    field: String,
    filter: Option<serde_json::Value>,
) -> Result<FieldValuesResult, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let coll = db.collection::<bson::Document>(&collection_name);

    let mut pipeline = Vec::new();

    if let Some(f) = filter {
        let bson_f = json_to_bson_doc(&f);
        if !bson_f.is_empty() {
            pipeline.push(doc! { "$match": bson_f });
        }
    }

    pipeline.push(doc! {
        "$project": {
            "_id": 1,
            "val": {
                "$convert": {
                    "input": format!("${}", field),
                    "to": "double",
                    "onError": 0,
                    "onNull": 0
                }
            }
        }
    });

    let mut cursor = coll.aggregate(pipeline)
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    let mut docs = Vec::new();
    while let Some(result) = cursor.next().await {
        let doc = result.map_err(|e| AppError::DatabaseError(e.to_string()))?;
        let id = doc.get("_id")
            .and_then(|v| v.as_object_id())
            .map(|oid| oid.to_hex())
            .unwrap_or_default();
        let val = doc.get_f64("val").unwrap_or(0.0);
        docs.push(FieldValueDoc { id, val });
    }

    Ok(FieldValuesResult {
        success: true,
        docs: Some(docs),
        error: None,
    })
}
