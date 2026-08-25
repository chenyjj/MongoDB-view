/**
 * IPC 通信封装 —— 对 window.mongoAPI 的二次封装
 * 提供统一的 JSDoc 类型提示与文档
 */

/**
 * 连接 MongoDB
 * @param {string} connectionString - MongoDB 连接字符串
 * @returns {Promise<{success: boolean, connectionId?: string, error?: string}>}
 */
async function connect(connectionString) {
  return window.mongoAPI.connect(connectionString);
}

/**
 * 断开连接
 * @param {string} connId - 连接 ID
 * @returns {Promise<void>}
 */
async function disconnect(connId) {
  return window.mongoAPI.disconnect(connId);
}

/**
 * 列出所有数据库
 * @param {string} connId - 连接 ID
 * @returns {Promise<{success: boolean, databases?: string[], error?: string}>}
 */
async function listDatabases(connId) {
  return window.mongoAPI.listDatabases(connId);
}

/**
 * 列出指定数据库下的所有集合
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @returns {Promise<{success: boolean, collections?: string[], error?: string}>}
 */
async function listCollections(connId, dbName) {
  return window.mongoAPI.listCollections(connId, dbName);
}

/**
 * 获取集合的字段列表
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @param {string} collectionName - 集合名称
 * @param {boolean} [force=false] - 是否强制刷新
 * @returns {Promise<{success: boolean, fields?: string[], error?: string}>}
 */
async function getFields(connId, dbName, collectionName, force = false) {
  return window.mongoAPI.getFields(connId, dbName, collectionName, force);
}

/**
 * 查询文档
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @param {string} collectionName - 集合名称
 * @param {object} filter - 查询条件
 * @param {object} [projection] - 投影字段
 * @param {number} [skip=0] - 跳过数量
 * @param {number} [limit=50] - 返回数量
 * @param {object} [sort] - 排序规则
 * @returns {Promise<{success: boolean, docs?: object[], total?: number, error?: string}>}
 */
async function query(connId, dbName, collectionName, filter, projection, skip, limit, sort) {
  return window.mongoAPI.query(connId, dbName, collectionName, filter, projection, skip, limit, sort);
}

/**
 * 统计文档数量
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @param {string} collectionName - 集合名称
 * @param {object} filter - 查询条件
 * @returns {Promise<{success: boolean, count?: number, error?: string}>}
 */
async function count(connId, dbName, collectionName, filter) {
  return window.mongoAPI.count(connId, dbName, collectionName, filter);
}

/**
 * 插入文档
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @param {string} collectionName - 集合名称
 * @param {object} doc - 要插入的文档
 * @returns {Promise<{success: boolean, insertedId?: string, error?: string}>}
 */
async function insert(connId, dbName, collectionName, doc) {
  return window.mongoAPI.insert(connId, dbName, collectionName, doc);
}

/**
 * 更新文档
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @param {string} collectionName - 集合名称
 * @param {string} id - 文档 _id
 * @param {object} data - 更新内容
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function update(connId, dbName, collectionName, id, data) {
  return window.mongoAPI.update(connId, dbName, collectionName, id, data);
}

/**
 * 删除文档
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @param {string} collectionName - 集合名称
 * @param {string} id - 文档 _id
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function del(connId, dbName, collectionName, id) {
  return window.mongoAPI.delete(connId, dbName, collectionName, id);
}

/**
 * 删除字段
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @param {string} collectionName - 集合名称
 * @param {string} field - 字段名称
 * @returns {Promise<{success: boolean, modifiedCount?: number, error?: string}>}
 */
async function deleteField(connId, dbName, collectionName, field, confirm) {
  return window.mongoAPI.deleteField(connId, dbName, collectionName, field, confirm);
}

/**
 * 清空字段值（将指定字段设为 null）
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @param {string} collectionName - 集合名称
 * @param {string} field - 字段名称
 * @param {object} filter - 过滤条件
 * @returns {Promise<{success: boolean, modifiedCount?: number, error?: string}>}
 */
async function clearField(connId, dbName, collectionName, field, filter) {
  return window.mongoAPI.clearField(connId, dbName, collectionName, field, filter);
}

/**
 * 聚合求和
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @param {string} collectionName - 集合名称
 * @param {string} field - 字段名称
 * @param {object} filter - 过滤条件
 * @returns {Promise<{success: boolean, total?: number, error?: string}>}
 */
async function aggregateSum(connId, dbName, collectionName, field, filter) {
  return window.mongoAPI.aggregateSum(connId, dbName, collectionName, field, filter);
}

/**
 * 列出字段的所有不同值
 * @param {string} connId - 连接 ID
 * @param {string} dbName - 数据库名称
 * @param {string} collectionName - 集合名称
 * @param {string} field - 字段名称
 * @param {object} filter - 过滤条件
 * @returns {Promise<{success: boolean, values?: any[], error?: string}>}
 */
async function ping(connId) {
  return window.mongoAPI.ping(connId);
}

async function listFieldValues(connId, dbName, collectionName, field, filter) {
  return window.mongoAPI.listFieldValues(connId, dbName, collectionName, field, filter);
}

var api = {};
api.connect = connect;
api.disconnect = disconnect;
api.listDatabases = listDatabases;
api.listCollections = listCollections;
api.getFields = getFields;
api.query = query;
api.count = count;
api.insert = insert;
api.update = update;
api.del = del;
api.deleteField = deleteField;
api.clearField = clearField;
api.aggregateSum = aggregateSum;
api.listFieldValues = listFieldValues;
api.ping = ping;
api.fsLoadData = function() { return window.mongoAPI.fsLoadData(); };
api.fsSaveData = function(content) { return window.mongoAPI.fsSaveData(content); };
api.fsLoadLegacy = function() { return window.mongoAPI.fsLoadLegacy(); };


