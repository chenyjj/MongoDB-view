use serde_json;

pub fn json_to_bson_doc(val: &serde_json::Value) -> bson::Document {
    match val {
        serde_json::Value::Object(map) => {
            let mut doc = bson::Document::new();
            for (k, v) in map {
                doc.insert(k.clone(), json_to_bson(v));
            }
            doc
        }
        _ => bson::Document::new(),
    }
}

pub fn json_to_bson(val: &serde_json::Value) -> bson::Bson {
    match val {
        serde_json::Value::Null => bson::Bson::Null,
        serde_json::Value::Bool(b) => bson::Bson::Boolean(*b),
        serde_json::Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                bson::Bson::Int64(i)
            } else if let Some(f) = n.as_f64() {
                bson::Bson::Double(f)
            } else {
                bson::Bson::Null
            }
        }
        serde_json::Value::String(s) => bson::Bson::String(s.clone()),
        serde_json::Value::Array(arr) => {
            bson::Bson::Array(arr.iter().map(json_to_bson).collect())
        }
        serde_json::Value::Object(map) => {
            let mut doc = bson::Document::new();
            for (k, v) in map {
                doc.insert(k.clone(), json_to_bson(v));
            }
            bson::Bson::Document(doc)
        }
    }
}

pub fn bson_doc_to_json(doc: &bson::Document) -> serde_json::Value {
    let mut map = serde_json::Map::new();
    for (k, v) in doc {
        map.insert(k.clone(), bson_to_json(v));
    }
    serde_json::Value::Object(map)
}

pub fn bson_to_json(val: &bson::Bson) -> serde_json::Value {
    match val {
        bson::Bson::Null => serde_json::Value::Null,
        bson::Bson::Boolean(b) => serde_json::Value::Bool(*b),
        bson::Bson::Int32(i) => serde_json::json!(*i),
        bson::Bson::Int64(i) => serde_json::json!(*i),
        bson::Bson::Double(f) => serde_json::json!(*f),
        bson::Bson::String(s) => serde_json::Value::String(s.clone()),
        bson::Bson::ObjectId(oid) => serde_json::Value::String(oid.to_hex()),
        bson::Bson::DateTime(dt) => {
            let secs = dt.timestamp_millis() / 1000;
            let nanos = ((dt.timestamp_millis() % 1000) * 1_000_000) as u32;
            match chrono::DateTime::from_timestamp(secs, nanos) {
                Some(dt) => serde_json::Value::String(dt.to_rfc3339()),
                None => serde_json::Value::Null,
            }
        }
        bson::Bson::Array(arr) => {
            serde_json::Value::Array(arr.iter().map(bson_to_json).collect())
        }
        bson::Bson::Document(doc) => bson_doc_to_json(doc),
        _ => serde_json::Value::String(val.to_string()),
    }
}

pub fn to_bson_id(id: &str) -> bson::Bson {
    if id.len() == 24 && id.chars().all(|c| c.is_ascii_hexdigit()) {
        if let Ok(oid) = bson::oid::ObjectId::parse_str(id) {
            return bson::Bson::ObjectId(oid);
        }
    }
    if let Ok(i) = id.parse::<i64>() {
        if id.len() < 16 {
            return bson::Bson::Int64(i);
        }
    }
    bson::Bson::String(id.to_string())
}

pub fn validate_connection_string(s: &str) -> Result<(), String> {
    if !s.starts_with("mongodb://") && !s.starts_with("mongodb+srv://") {
        return Err("连接字符串必须以 mongodb:// 或 mongodb+srv:// 开头".into());
    }
    if s.len() < 14 {
        return Err("连接字符串格式无效".into());
    }
    Ok(())
}

pub fn is_valid_mongo_id(id: &str) -> bool {
    id.len() == 24 && id.chars().all(|c| c.is_ascii_hexdigit())
}
