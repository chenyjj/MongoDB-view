// ipc.js — Tauri IPC 适配层

function initTauriAPI() {
  if (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke) {
    const { invoke } = window.__TAURI__.core;

    window.mongoAPI = {
      connect: (connStr) => invoke('db_connect', { connectionString: connStr }),
      disconnect: (connId) => invoke('db_disconnect', { connId }),
      listDatabases: (connId) => invoke('db_list_databases', { connId }),
      listCollections: (connId, dbName) => invoke('db_list_collections', { connId, dbName }),
      getFields: (connId, dbName, coll, force) =>
        invoke('db_get_fields', { connId, dbName, collectionName: coll, force: force || false }),
      query: (connId, dbName, coll, filter, proj, skip, limit, sort) =>
        invoke('db_query', {
          connId, dbName, collectionName: coll,
          filter: filter || null,
          projection: proj || null,
          skip: skip || 0,
          limit: limit || 50,
          sort: sort || null
        }),
      count: (connId, dbName, coll, filter) =>
        invoke('db_count', { connId, dbName, collectionName: coll, filter: filter || null }),
      insert: (connId, dbName, coll, doc) =>
        invoke('db_insert', { connId, dbName, collectionName: coll, doc }),
      update: (connId, dbName, coll, id, data) =>
        invoke('db_update', { connId, dbName, collectionName: coll, id, data }),
      delete: (connId, dbName, coll, id) =>
        invoke('db_delete', { connId, dbName, collectionName: coll, id }),
      deleteField: (connId, dbName, coll, field, confirm) =>
        invoke('db_delete_field', { connId, dbName, collectionName: coll, field, confirm }),
      clearField: (connId, dbName, coll, field, filter) =>
        invoke('db_clear_field', { connId, dbName, collectionName: coll, field, filter: filter || null }),
      aggregateSum: (connId, dbName, coll, field, filter) =>
        invoke('db_aggregate_sum', { connId, dbName, collectionName: coll, field, filter: filter || null }),
      listFieldValues: (connId, dbName, coll, field, filter) =>
        invoke('db_list_field_values', { connId, dbName, collectionName: coll, field, filter: filter || null }),
      ping: (connId) =>
        invoke('db_ping', { connId }),
      fsLoadData: () =>
        invoke('fs_load_data'),
      fsSaveData: (content) =>
        invoke('fs_save_data', { content }),
      fsLoadLegacy: () =>
        invoke('fs_load_legacy'),
    };
    return true;
  }
  return false;
}

// withGlobalTauri: true 确保 window.__TAURI__ 在脚本执行前可用，无需轮询
if (!initTauriAPI()) {
  console.error('Tauri API 不可用，请确认运行在 Tauri 环境中');
}


