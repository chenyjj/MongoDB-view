const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mongoAPI', {
  connect: (connectionString) => ipcRenderer.invoke('db:connect', connectionString),
  disconnect: (connId) => ipcRenderer.invoke('db:disconnect', connId),
  listDatabases: (connId) => ipcRenderer.invoke('db:list-databases', connId),
  listCollections: (connId, dbName) => ipcRenderer.invoke('db:list-collections', connId, dbName),
  getFields: (connId, dbName, collectionName, force) => ipcRenderer.invoke('db:get-fields', connId, dbName, collectionName, force),
  query: (connId, dbName, collectionName, filter, projection, skip, limit, sort) =>
    ipcRenderer.invoke('db:query', connId, dbName, collectionName, filter, projection, skip, limit, sort),
  count: (connId, dbName, collectionName, filter) => ipcRenderer.invoke('db:count', connId, dbName, collectionName, filter),
  insert: (connId, dbName, collectionName, doc) => ipcRenderer.invoke('db:insert', connId, dbName, collectionName, doc),
  update: (connId, dbName, collectionName, id, data) => ipcRenderer.invoke('db:update', connId, dbName, collectionName, id, data),
  delete: (connId, dbName, collectionName, id) => ipcRenderer.invoke('db:delete', connId, dbName, collectionName, id),
  deleteField: (connId, dbName, collectionName, field) => ipcRenderer.invoke('db:delete-field', connId, dbName, collectionName, field),
  aggregateSum: (connId, dbName, collectionName, field, filter) => ipcRenderer.invoke('db:aggregate-sum', connId, dbName, collectionName, field, filter),
  listFieldValues: (connId, dbName, collectionName, field, filter) => ipcRenderer.invoke('db:list-field-values', connId, dbName, collectionName, field, filter),
  clearField: (connId, dbName, collectionName, field, filter) => ipcRenderer.invoke('db:clear-field', connId, dbName, collectionName, field, filter)
});