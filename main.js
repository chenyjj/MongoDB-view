const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');

let mainWindow = null;
const clients = new Map();
// 字段发现缓存: key="${connId}:${dbName}:${collectionName}" → fields[]
const fieldsCache = new Map();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'MongoDB Viewer',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  for (const client of clients.values()) {
    client.close().catch(() => {});
  }
  clients.clear();
  fieldsCache.clear();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

function getClient(connId) {
  const client = clients.get(connId);
  if (!client) throw new Error('连接不存在: ' + connId);
  return client;
}

// 将 _id 字符串转换为 MongoDB 查询条件，兼容 ObjectId / 数字 / 普通字符串
function toMongoId(id) {
  if (typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id)) {
    return new ObjectId(id);
  }
  // 数字字符串 → parseInt
  if (typeof id === 'string' && /^\d+$/.test(id) && id.length < 16) {
    return parseInt(id, 10);
  }
  return id;
}

// 将 BSON 文档转换为 JSON 安全对象（ObjectId → 字符串, Date → ISO 字符串）
function serializeDoc(doc) {
  if (doc === null || doc === undefined) return doc;
  if (typeof doc !== 'object') return doc;
  if (doc instanceof ObjectId) return doc.toString();
  if (doc instanceof Date) return doc.toISOString();
  if (Array.isArray(doc)) return doc.map(serializeDoc);
  const plain = {};
  for (const [key, value] of Object.entries(doc)) {
    plain[key] = serializeDoc(value);
  }
  return plain;
}

// 递归展平文档字段，支持嵌套对象和数组
function collectFields(docs) {
  const fieldSet = new Set();

  function walk(val, prefix) {
    if (val === null || val === undefined) return;
    // 原始类型、Date、ObjectId → 叶节点，记录路径
    if (typeof val !== 'object' || val instanceof Date || val instanceof ObjectId) {
      fieldSet.add(prefix);
      return;
    }
    if (Array.isArray(val)) {
      fieldSet.add(prefix + '[]');
      // 展开数组第一个元素的结构（如果它是对象）
      if (val.length > 0 && typeof val[0] === 'object' && val[0] !== null
          && !(val[0] instanceof Date) && !(val[0] instanceof ObjectId)) {
        for (const key of Object.keys(val[0])) {
          walk(val[0][key], prefix + '[]' + '.' + key);
        }
      }
      return;
    }
    // 嵌套对象：保留父节点（向后兼容），递归展开子节点
    fieldSet.add(prefix);
    for (const key of Object.keys(val)) {
      walk(val[key], prefix + '.' + key);
    }
  }

  for (const doc of docs) {
    for (const key of Object.keys(doc)) {
      walk(doc[key], key);
    }
  }

  return Array.from(fieldSet);
}

ipcMain.handle('db:connect', async (_event, connectionString) => {
  try {
    const client = new MongoClient(connectionString);
    await client.connect();
    await client.db('admin').command({ ping: 1 });
    const connId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    clients.set(connId, client);
    return { success: true, connectionId: connId };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:disconnect', async (_event, connId) => {
  try {
    const client = clients.get(connId);
    if (client) {
      await client.close();
      clients.delete(connId);
    }
    // 清理该连接的所有字段缓存
    for (const key of fieldsCache.keys()) {
      if (key.startsWith(connId + ':')) fieldsCache.delete(key);
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:list-databases', async (_event, connId) => {
  try {
    const client = getClient(connId);
    const adminDb = client.db('admin');
    const result = await adminDb.command({ listDatabases: 1 });
    return {
      success: true,
      databases: result.databases.map(db => db.name).filter(name =>
        !['admin', 'local', 'config'].includes(name)
      )
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:list-collections', async (_event, connId, dbName) => {
  try {
    const client = getClient(connId);
    const db = client.db(dbName);
    const collections = await db.listCollections().toArray();
    return {
      success: true,
      collections: collections.map(c => c.name)
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:get-fields', async (_event, connId, dbName, collectionName, force) => {
  try {
    const cacheKey = connId + ':' + dbName + ':' + collectionName;
    if (force) fieldsCache.delete(cacheKey);
    const cached = fieldsCache.get(cacheKey);
    if (cached) return { success: true, fields: cached };

    const client = getClient(connId);
    const db = client.db(dbName);
    const collection = db.collection(collectionName);
    // $sample 随机采样而非顺序取前 N 条，提高字段覆盖率
    const docs = await collection.aggregate([{ $sample: { size: 200 } }]).toArray();
    const fields = collectFields(docs);
    const idIndex = fields.indexOf('_id');
    if (idIndex > 0) {
      fields.splice(idIndex, 1);
      fields.unshift('_id');
    }
    fieldsCache.set(cacheKey, fields);
    return { success: true, fields };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:query', async (_event, connId, dbName, collectionName, filter, projection, skip, limit, sort) => {
  try {
    const client = getClient(connId);
    const db = client.db(dbName);
    const collection = db.collection(collectionName);
    const cursor = collection.find(filter || {});
    if (projection && Object.keys(projection).length > 0) {
      cursor.project(projection);
    }
    if (sort) {
      cursor.sort(sort);
    }
    const docs = await cursor.skip(skip || 0).limit(limit > 0 ? limit : 0).toArray();
    // 将 BSON 特殊类型转换为 JSON 安全值，避免 IPC 序列化后 ObjectId 变为普通对象
    const safeDocs = docs.map(doc => serializeDoc(doc));
    return { success: true, docs: safeDocs };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:count', async (_event, connId, dbName, collectionName, filter) => {
  try {
    const client = getClient(connId);
    const db = client.db(dbName);
    const collection = db.collection(collectionName);
    const count = await collection.countDocuments(filter || {});
    return { success: true, count };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:insert', async (_event, connId, dbName, collectionName, doc) => {
  try {
    const client = getClient(connId);
    const db = client.db(dbName);
    const collection = db.collection(collectionName);
    const result = await collection.insertOne(doc);
    return { success: true, insertedId: result.insertedId.toString() };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:update', async (_event, connId, dbName, collectionName, id, data) => {
  try {
    const client = getClient(connId);
    const db = client.db(dbName);
    const collection = db.collection(collectionName);
    const result = await collection.updateOne(
      { _id: toMongoId(id) },
      { $set: data }
    );
    return { success: true, modifiedCount: result.modifiedCount };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:delete-field', async (_event, connId, dbName, collectionName, field) => {
  try {
    const client = getClient(connId);
    const db = client.db(dbName);
    const collection = db.collection(collectionName);
    const result = await collection.updateMany({}, { $unset: { [field]: '' } });
    // 删除后清理字段缓存，下次重新发现
    const cacheKey = connId + ':' + dbName + ':' + collectionName;
    fieldsCache.delete(cacheKey);
    return { success: true, modifiedCount: result.modifiedCount };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:clear-field', async (_event, connId, dbName, collectionName, field, filter) => {
  try {
    const client = getClient(connId);
    const db = client.db(dbName);
    const collection = db.collection(collectionName);
    const result = await collection.updateMany(filter || {}, { $set: { [field]: null } });
    return { success: true, modifiedCount: result.modifiedCount };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:aggregate-sum', async (_event, connId, dbName, collectionName, field, filter) => {
  try {
    const client = getClient(connId);
    const db = client.db(dbName);
    const collection = db.collection(collectionName);
    const pipeline = [];
    if (filter && Object.keys(filter).length > 0) pipeline.push({ $match: filter });
    pipeline.push(
      { $match: { [field]: { $exists: true, $type: ['int', 'long', 'double', 'decimal'] } } },
      { $group: { _id: null, total: { $sum: { $ifNull: ['$' + field, 0] } } } }
    );
    const result = await collection.aggregate(pipeline).toArray();
    return { success: true, total: result.length > 0 ? result[0].total : 0 };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:list-field-values', async (_event, connId, dbName, collectionName, field, filter) => {
  try {
    const client = getClient(connId);
    const db = client.db(dbName);
    const collection = db.collection(collectionName);
    const pipeline = [];
    if (filter && Object.keys(filter).length > 0) pipeline.push({ $match: filter });
    pipeline.push(
      { $match: { [field]: { $exists: true, $type: ['int', 'long', 'double', 'decimal'] } } },
      { $project: { _id: 1, val: { $ifNull: ['$' + field, 0] } } }
    );
    const docs = await collection.aggregate(pipeline).toArray();
    return { success: true, docs: docs.map(d => ({ _id: d._id.toString(), val: d.val })) };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('db:delete', async (_event, connId, dbName, collectionName, id) => {
  try {
    const client = getClient(connId);
    const db = client.db(dbName);
    const collection = db.collection(collectionName);
    const result = await collection.deleteOne({ _id: toMongoId(id) });
    return { success: true, deletedCount: result.deletedCount };
  } catch (err) {
    return { success: false, error: err.message };
  }
});