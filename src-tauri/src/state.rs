use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};
use mongodb::Client;
use tokio::sync::RwLock;

const CACHE_TTL_SECS: u64 = 300;

struct CachedFields {
    fields: Vec<String>,
    inserted_at: Instant,
}

/// 字段缓存的键，使用结构化字段避免字符串拼接带来的歧义
#[derive(Hash, Eq, PartialEq, Clone, Debug)]
pub struct FieldCacheKey {
    pub conn_id: String,
    pub db_name: String,
    pub collection_name: String,
}

impl FieldCacheKey {
    pub fn new(conn_id: &str, db_name: &str, collection_name: &str) -> Self {
        Self {
            conn_id: conn_id.to_string(),
            db_name: db_name.to_string(),
            collection_name: collection_name.to_string(),
        }
    }

    pub fn conn_id(&self) -> &str {
        &self.conn_id
    }
}

pub struct AppState {
    pub clients: RwLock<HashMap<String, Arc<Client>>>,
    fields_cache: RwLock<HashMap<FieldCacheKey, CachedFields>>,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            clients: RwLock::new(HashMap::new()),
            fields_cache: RwLock::new(HashMap::new()),
        }
    }

    pub async fn get_cached_fields(&self, key: &FieldCacheKey) -> Option<Vec<String>> {
        let cache = self.fields_cache.read().await;
        cache.get(key).and_then(|cached| {
            if cached.inserted_at.elapsed() < Duration::from_secs(CACHE_TTL_SECS) {
                Some(cached.fields.clone())
            } else {
                None
            }
        })
    }

    pub async fn set_cached_fields(&self, key: FieldCacheKey, fields: Vec<String>) {
        let mut cache = self.fields_cache.write().await;
        cache.insert(
            key,
            CachedFields {
                fields,
                inserted_at: Instant::now(),
            },
        );
    }

    pub async fn remove_cached_fields(&self, key: &FieldCacheKey) {
        let mut cache = self.fields_cache.write().await;
        cache.remove(key);
    }

    /// 清除指定连接的所有缓存
    pub async fn clear_connection_cache(&self, conn_id: &str) {
        let mut cache = self.fields_cache.write().await;
        cache.retain(|k, _| k.conn_id() != conn_id);
    }
}
