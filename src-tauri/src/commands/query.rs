use futures_util::StreamExt;
use tauri::State;
use crate::error::AppError;
use crate::state::AppState;
use crate::types::{ListResult, QueryResult, CountResult};
use crate::utils::{json_to_bson_doc, bson_doc_to_json};
use bson::doc;

#[tauri::command]
pub async fn db_list_databases(
    state: State<'_, AppState>,
    conn_id: String,
) -> Result<ListResult, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let admin_db = client.database("admin");
    let result = admin_db.run_command(doc! { "listDatabases": 1 }).await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    let databases: Vec<String> = result.get_array("databases")
        .unwrap_or(&vec![])
        .iter()
        .filter_map(|db| {
            if let bson::Bson::Document(d) = db {
                d.get_str("name").ok().map(|s| s.to_string())
            } else {
                None
            }
        })
        .filter(|name| !["admin", "local", "config"].contains(&name.as_str()))
        .collect();

    Ok(ListResult {
        success: true,
        databases: Some(databases),
        collections: None,
        error: None,
    })
}

#[tauri::command]
pub async fn db_list_collections(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
) -> Result<ListResult, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let collections = db.list_collection_names()
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    Ok(ListResult {
        success: true,
        databases: None,
        collections: Some(collections),
        error: None,
    })
}

#[tauri::command]
pub async fn db_query(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
    collection_name: String,
    filter: Option<serde_json::Value>,
    projection: Option<serde_json::Value>,
    skip: Option<u64>,
    limit: Option<i64>,
    sort: Option<serde_json::Value>,
) -> Result<QueryResult, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let coll = db.collection::<bson::Document>(&collection_name);

    let bson_filter = filter.as_ref().filter(|f| !f.is_null()).map(|f| json_to_bson_doc(f)).unwrap_or_default();

    let mut find_opt = mongodb::options::FindOptions::default();
    if let Some(s) = skip {
        find_opt.skip = Some(s);
    }
    if let Some(l) = limit {
        if l > 0 {
            find_opt.limit = Some(l);
        }
    }
    if let Some(p) = projection {
        let proj_doc = json_to_bson_doc(&p);
        if !proj_doc.is_empty() {
            find_opt.projection = Some(proj_doc);
        }
    }
    if let Some(s) = sort {
        let sort_doc = json_to_bson_doc(&s);
        if !sort_doc.is_empty() {
            let mut doc_sort = bson::Document::new();
            for (k, v) in sort_doc {
                doc_sort.insert(k, v);
            }
            find_opt.sort = Some(doc_sort);
        }
    }

    let mut cursor = coll.find(bson_filter)
        .with_options(find_opt)
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    let mut docs = Vec::new();
    while let Some(result) = cursor.next().await {
        let doc = result.map_err(|e| AppError::DatabaseError(e.to_string()))?;
        let json_val = bson_doc_to_json(&doc);
        docs.push(json_val);
    }

    Ok(QueryResult {
        success: true,
        docs: Some(docs),
        error: None,
    })
}

#[tauri::command]
pub async fn db_count(
    state: State<'_, AppState>,
    conn_id: String,
    db_name: String,
    collection_name: String,
    filter: Option<serde_json::Value>,
) -> Result<CountResult, AppError> {
    let clients = state.clients.read().await;
    let client = clients.get(&conn_id).ok_or(AppError::ConnectionNotFound)?;

    let db = client.database(&db_name);
    let coll = db.collection::<bson::Document>(&collection_name);

    let bson_filter = filter.as_ref().filter(|f| !f.is_null()).map(|f| json_to_bson_doc(f)).unwrap_or_default();

    let count = coll.count_documents(bson_filter)
        .await
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;

    Ok(CountResult {
        success: true,
        count: Some(count),
        error: None,
    })
}

