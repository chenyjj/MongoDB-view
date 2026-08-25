use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("连接不存在")]
    ConnectionNotFound,

    #[error("连接字符串无效: {0}")]
    InvalidConnectionString(String),

    #[error("{0}")]
    DatabaseError(String),
}

// 实现 Serialize 以便 Tauri 可以将 AppError 作为 JSON 错误响应返回
impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}
