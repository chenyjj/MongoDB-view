pub mod commands;
pub mod error;
pub mod state;
pub mod types;
pub mod utils;

use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            commands::connect::db_connect,
            commands::connect::db_disconnect,
            commands::query::db_list_databases,
            commands::query::db_list_collections,
            commands::query::db_query,
            commands::query::db_count,
            commands::crud::db_insert,
            commands::crud::db_update,
            commands::crud::db_delete,
            commands::fields::db_get_fields,
            commands::fields::db_delete_field,
            commands::fields::db_clear_field,
            commands::aggregate::db_aggregate_sum,
            commands::aggregate::db_list_field_values,
            commands::connect::db_ping,
            commands::storage::fs_load_data,
            commands::storage::fs_save_data,
            commands::storage::fs_load_legacy,
        ])
        .run(tauri::generate_context!())
        .expect("启动应用失败");
}

