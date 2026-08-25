# MongoDB Viewer — 完整项目文档

## 1. 项目概述

基于 Electron 的 MongoDB 桌面客户端，用于浏览、编辑、分析 MongoDB 数据。支持多连接、字段管理、分组视图、行内编辑、金币统计等功能。

**技术栈**：Electron 33 + MongoDB Node.js Driver 6.x + 原生 HTML/CSS/JS（无构建步骤、无前端框架）

---

## 2. 文件结构

```
MongoDB-view1/
├── package.json          # 项目配置与依赖
├── main.js               # Electron 主进程（334行）
├── preload.js            # 预加载脚本（19行）
└── renderer/
    ├── index.html        # 页面结构（152行）
    ├── styles.css        # 全局样式（1210行）
    └── renderer.js       # 渲染进程全部逻辑（470行）
```

---

## 3. package.json 详细说明

```json
{
  "name": "mongodb-view",
  "version": "1.0.0",
  "description": "MongoDB 增删查改桌面工具",
  "main": "main.js",
  "scripts": {
    "start": "electron .",
    "build": "electron-builder --win portable"
  },
  "build": {
    "appId": "com.mongoview.app",
    "productName": "MongoDB Viewer",
    "compression": "maximum",
    "asar": true,
    "win": {
      "target": "portable",
      "icon": null
    },
    "portable": {
      "artifactName": "MongoDB-Viewer-${version}-portable.exe"
    },
    "files": [
      "main.js",
      "preload.js",
      "renderer/**/*",
      "node_modules/**/*"
    ]
  },
  "dependencies": {
    "mongodb": "^6.12.0"
  },
  "devDependencies": {
    "electron": "^33.4.0",
    "electron-builder": "^25.1.8"
  }
}
```

- `npm start` 启动开发模式
- `npm run build` 打包为 Windows portable exe
- 唯一运行时依赖：mongodb driver

---

## 4. main.js — 主进程（334行）

### 4.1 模块引入与全局变量

```js
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');

let mainWindow = null;
const clients = new Map();      // connId → MongoClient 实例
const fieldsCache = new Map();  // "connId:dbName:collName" → fields[]
```

### 4.2 窗口创建

```js
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280, height: 800,
    minWidth: 900, minHeight: 600,
    title: 'MongoDB Viewer',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,   // 必须开启，隔离渲染进程
      nodeIntegration: false    // 禁止渲染进程访问 Node
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}
```

- `contextIsolation: true`：渲染进程无法直接 require('electron')，必须通过 preload.js 暴露的 API
- `nodeIntegration: false`：安全最佳实践

### 4.3 应用生命周期

```js
app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  // 关闭所有 MongoClient 连接
  for (const client of clients.values()) client.close().catch(() => {});
  clients.clear();
  fieldsCache.clear();
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
```

### 4.4 工具函数

#### `getClient(connId)`

```js
function getClient(connId) {
  const client = clients.get(connId);
  if (!client) throw new Error('连接不存在: ' + connId);
  return client;
}
```

#### `toMongoId(id)` — _id 字符串转 MongoDB 查询条件

```js
function toMongoId(id) {
  // 24位hex字符串 → ObjectId
  if (typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id))
    return new ObjectId(id);
  // 短数字字符串 → parseInt
  if (typeof id === 'string' && /^\d+$/.test(id) && id.length < 16)
    return parseInt(id, 10);
  return id;  // 原样返回（普通字符串）
}
```

#### `serializeDoc(doc)` — BSON → JSON 安全对象

递归遍历文档：

- `ObjectId` → `doc.toString()`（24位hex字符串）
- `Date` → `doc.toISOString()`（ISO 8601）
- 数组 → 递归处理每个元素
- 普通对象 → 递归处理每个属性
- 原始类型 → 直接返回

#### `collectFields(docs)` — 从文档集合中发现字段

```js
function collectFields(docs) {
  const fieldSet = new Set();
  function walk(val, prefix) {
    if (val === null || val === undefined) return;
    // 原始类型/Date/ObjectId → 叶节点
    if (typeof val !== 'object' || val instanceof Date || val instanceof ObjectId) {
      fieldSet.add(prefix); return;
    }
    if (Array.isArray(val)) {
      fieldSet.add(prefix + '[]');  // 记录数组标记
      // 展开数组第一个对象元素的子字段
      if (val.length > 0 && typeof val[0] === 'object' && val[0] !== null
          && !(val[0] instanceof Date) && !(val[0] instanceof ObjectId)) {
        for (const key of Object.keys(val[0]))
          walk(val[0][key], prefix + '[]' + '.' + key);
      }
      return;
    }
    // 嵌套对象 → 保留父节点 + 递归子节点
    fieldSet.add(prefix);
    for (const key of Object.keys(val))
      walk(val[key], prefix + '.' + key);
  }
  for (const doc of docs)
    for (const key of Object.keys(doc))
      walk(doc[key], key);
  return Array.from(fieldSet);
}
```

**字段发现流程**：对集合执行 `$sample` 随机采样 200 条文档 → `collectFields` 递归展平 → `_id` 永远排第一 → 结果缓存在 `fieldsCache`。

### 4.5 IPC Handler 详细说明

所有 handler 返回 `{ success: boolean, ...数据 }` 格式。

#### `db:connect`

```js
ipcMain.handle('db:connect', async (_event, connectionString) => {
  const client = new MongoClient(connectionString);
  await client.connect();
  await client.db('admin').command({ ping: 1 });  // 验证连接
  const connId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  clients.set(connId, client);
  return { success: true, connectionId: connId };
});
```

#### `db:disconnect`

关闭客户端并清理该连接的所有字段缓存（遍历 `fieldsCache` 删除 `connId:` 前缀的 key）。

#### `db:list-databases`

列出所有数据库，过滤掉 `admin`、`local`、`config` 系统库。

#### `db:list-collections`

列出指定数据库下的所有集合名称。

#### `db:get-fields`

```js
ipcMain.handle('db:get-fields', async (_event, connId, dbName, collectionName, force) => {
  const cacheKey = connId + ':' + dbName + ':' + collectionName;
  if (force) fieldsCache.delete(cacheKey);  // 强制刷新
  const cached = fieldsCache.get(cacheKey);
  if (cached) return { success: true, fields: cached };
  // 采样 200 条文档发现字段
  const docs = await collection.aggregate([{ $sample: { size: 200 } }]).toArray();
  const fields = collectFields(docs);
  // _id 永远排第一
  const idIndex = fields.indexOf('_id');
  if (idIndex > 0) { fields.splice(idIndex, 1); fields.unshift('_id'); }
  fieldsCache.set(cacheKey, fields);
  return { success: true, fields };
});
```

#### `db:query`

```js
// 参数：filter, projection, skip, limit, sort
const cursor = collection.find(filter || {});
if (projection && Object.keys(projection).length > 0) cursor.project(projection);
if (sort) cursor.sort(sort);
const docs = await cursor.skip(skip || 0).limit(limit > 0 ? limit : 0).toArray();
// limit=0 表示"全部"（不限制）
```

#### `db:count`

`collection.countDocuments(filter || {})`

#### `db:insert`

`collection.insertOne(doc)` → 返回 `{ insertedId: result.insertedId.toString() }`

#### `db:update`

```js
collection.updateOne({ _id: toMongoId(id) }, { $set: data })
// toMongoId 兼容 ObjectId / 数字 / 普通字符串
```

#### `db:delete`

`collection.deleteOne({ _id: toMongoId(id) })`

#### `db:delete-field`

```js
// 删除所有文档中的某个字段
collection.updateMany({}, { $unset: { [field]: '' } })
// 删除后清理字段缓存，下次重新发现
fieldsCache.delete(cacheKey);
```

#### `db:clear-field`

```js
// 将指定字段的所有值设为 null（可选 filter 过滤条件）
collection.updateMany(filter || {}, { $set: { [field]: null } })
```

#### `db:aggregate-sum`

```js
// 聚合求和：对数字类型字段求和
const pipeline = [];
if (filter && Object.keys(filter).length > 0) pipeline.push({ $match: filter });
pipeline.push(
  { $match: { [field]: { $exists: true, $type: ['int', 'long', 'double', 'decimal'] } } },
  { $group: { _id: null, total: { $sum: { $ifNull: ['$' + field, 0] } } } }
);
// 只统计数字类型字段，null 值视为 0
```

#### `db:list-field-values`

```js
// 列出指定字段的所有值（用于金币统计）
pipeline.push(
  { $match: { [field]: { $exists: true, $type: ['int', 'long', 'double', 'decimal'] } } },
  { $project: { _id: 1, val: { $ifNull: ['$' + field, 0] } } }
);
// 返回 [{ _id: "文档id字符串", val: 数值 }, ...]
```

---

## 5. preload.js — 预加载脚本（19行）

通过 `contextBridge.exposeInMainWorld` 将 IPC 通信封装为 `window.mongoAPI` 对象：

```js
contextBridge.exposeInMainWorld('mongoAPI', {
  connect:         (connStr) => ipcRenderer.invoke('db:connect', connStr),
  disconnect:      (connId) => ipcRenderer.invoke('db:disconnect', connId),
  listDatabases:   (connId) => ipcRenderer.invoke('db:list-databases', connId),
  listCollections: (connId, dbName) => ipcRenderer.invoke('db:list-collections', connId, dbName),
  getFields:       (connId, dbName, coll, force) => ipcRenderer.invoke('db:get-fields', connId, dbName, coll, force),
  query:           (connId, dbName, coll, filter, proj, skip, limit, sort) => ipcRenderer.invoke('db:query', ...),
  count:           (connId, dbName, coll, filter) => ipcRenderer.invoke('db:count', ...),
  insert:          (connId, dbName, coll, doc) => ipcRenderer.invoke('db:insert', ...),
  update:          (connId, dbName, coll, id, data) => ipcRenderer.invoke('db:update', ...),
  delete:          (connId, dbName, coll, id) => ipcRenderer.invoke('db:delete', ...),
  deleteField:     (connId, dbName, coll, field) => ipcRenderer.invoke('db:delete-field', ...),
  aggregateSum:    (connId, dbName, coll, field, filter) => ipcRenderer.invoke('db:aggregate-sum', ...),
  listFieldValues: (connId, dbName, coll, field, filter) => ipcRenderer.invoke('db:list-field-values', ...),
  clearField:      (connId, dbName, coll, field, filter) => ipcRenderer.invoke('db:clear-field', ...)
});
```

**关键**：`getFields` 有第 4 个参数 `force`，为 true 时忽略缓存重新采样。

---

## 6. renderer/index.html — 页面结构（152行）

### 6.1 CSP 策略

```html
<meta http-equiv="Content-Security-Policy"
  content="default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'">
```

- `file://` 协议下 `script-src 'self'` 不加载子目录脚本，所有 JS 必须在同一目录
- `style-src 'unsafe-inline'` 允许内联样式（动态 highlight 用）

### 6.2 DOM 结构

```
body
└── #app
    ├── #toolbar                          # 顶部工具栏
    │   ├── 连接组
    │   │   ├── #connection-dropdown      # 下拉包裹器
    │   │   │   ├── .connection-input-wrap
    │   │   │   │   ├── #connection-input # 连接地址输入框（默认值 mongodb://）
    │   │   │   │   └── #dropdown-arrow   # 下拉箭头
    │   │   │   └── #connection-menu      # 历史记录菜单（默认隐藏）
    │   │   └── #btn-connect              # 连接按钮
    │   ├── 数据库组
    │   │   └── #db-select                # 数据库下拉（disabled 初始）
    │   ├── 集合组
    │   │   └── #collection-select        # 集合下拉（disabled 初始）
    │   └── 操作组
    │       └── #btn-refresh              # 刷新按钮（disabled 初始）
    │
    ├── #tabs-bar                         # 标签栏（默认隐藏）
    │   └── #connection-tabs              # 标签容器
    │
    ├── #main-content                     # 主内容区（flex）
    │   ├── #left-panel                   # 左侧面板（240px 固定宽）
    │   │   ├── 字段列表区
    │   │   │   ├── .section-header + #field-count
    │   │   │   └── #fields-list          # 字段列表
    │   │   ├── .panel-divider
    │   │   └── 分组管理区
    │   │       ├── .section-header + #btn-add-group(+)
    │   │       └── #groups-tree          # 分组树
    │   │
    │   └── #right-panel                  # 右侧面板（flex:1）
    │       ├── #table-toolbar            # 表格工具栏
    │       │   ├── #table-info           # 当前分组名 + 文档数
    │       │   └── .table-actions        # 复制/新增/显示全部 按钮
    │       ├── #filter-bar               # 搜索栏（默认隐藏）
    │       │   └── #filter-input + #btn-clear-filter
    │       ├── #table-wrapper            # 表格滚动容器
    │       │   └── #data-table
    │       │       ├── #table-head       # 表头（动态生成）
    │       │       └── #table-body       # 表体（动态生成）
    │       └── #pagination               # 分页栏
    │           ├── #page-size-select     # 每页条数（50/100/200/500/全部）
    │           ├── #btn-prev / #page-info / #btn-next
    │           └── #page-input + #btn-goto
    │
    ├── #stats-bar                        # 底部金币统计栏（默认隐藏）
    │   ├── 统计行：字段选择 / 总和 / 今日新增 / 总价值 / 金价输入
    │   └── #stats-search-row             # 搜索结果统计行（默认隐藏）
    │
    └── #modal-overlay                    # 弹窗遮罩（默认隐藏）
        └── #modal-box
            ├── .modal-header + #modal-close
            ├── #modal-body
            └── #modal-footer
```

### 6.3 关键 HTML 属性

- 所有按钮 `disabled` 初始状态，连接后启用
- `#connection-input` 的 `value="mongodb://"` 作为默认前缀
- `#page-size-select` 的 `value="0"` 代表"全部"
- `#stats-gold-price` 的 `value="500"` 默认金价

---

## 7. renderer/renderer.js — 渲染进程逻辑（470行）

### 7.1 全局状态

```js
const state = {
  activeConnId: null,      // 当前活动连接 ID
  connections: {}           // connId → 连接状态对象
};
```

每个连接状态对象（`mkState` 创建）：

```js
{
  id,                        // 连接 ID（时间戳+随机数）
  url,                       // MongoDB 连接字符串
  label,                     // 可读标签（makeLabel 生成）
  dbName: '',                // 当前数据库名
  collectionName: '',        // 当前集合名
  fields: [],                // 字段列表
  hiddenFields: [],          // 隐藏的字段名
  fieldOrder: [],            // 字段排序顺序
  showHidden: false,         // 是否显示隐藏字段
  docs: [],                  // 当前查询结果文档
  currentPage: 1,            // 当前页码
  pageSize: 50,              // 每页条数（0=全部）
  totalCount: 0,             // 总文档数
  groups: [],                // 分组列表 [{id, name, collapsed, fields:[]}]
  activeGroupId: null,       // 当前活动分组 ID
  filterText: '',            // 搜索关键词
  selCells: {}               // 选中的单元格 {"docId:field": "textValue"}
}
```

### 7.2 工具函数（#1-#17）

| 行号 | 函数 | 签名 | 说明 |
|------|------|------|------|
| 2 | `$` | `(s) → Element` | `document.querySelector` 简写 |
| 3 | `$$` | `(s) → NodeList` | `document.querySelectorAll` 简写 |
| 4 | `conn` | `() → object` | 返回当前活动连接状态 |
| 5 | `showToast` | `(message, type)` | 右下角通知，type='success'/'error'，2.5秒自动消失 |
| 6 | `genId` | `() → string` | 生成唯一 ID（时间戳base36+随机base36） |
| 7 | `makeLabel` | `(url) → string` | 从 URL 生成可读标签：localhost→'本机'，IP→'IP_末段'，其他→主机名 |
| 8 | `sKey` | `(conn, suffix) → string` | 生成 localStorage key：`mongo-view-{suffix}:{url}:{db}:{coll}` |
| 9 | `loadCons` | `() → string[]` | 从 localStorage 读取连接历史列表 |
| 10 | `saveCons` | `(list)` | 保存连接历史列表到 localStorage |
| 11 | `addCons` | `(url)` | 添加 URL 到历史（去重、置顶、最多20条） |
| 12 | `rmCons` | `(url)` | 从历史中删除指定 URL |
| 13 | `saveLoc` | `(conn)` | 保存连接的分组/隐藏/排序到 localStorage（3个 key） |
| 14 | `loadLoc` | `(conn)` | 从 localStorage 加载分组/隐藏/排序 |
| 15 | `mkState` | `(id, url) → object` | 创建新连接状态对象 |
| 16 | `escHtml` | `(s) → string` | HTML 转义（& < > " '） |
| 17 | `getNested` | `(obj, path) → any` | 获取嵌套属性，支持 `a.b.c` 路径 |

### 7.3 连接管理（#18-#86）

#### `actConn(id)` — 切换活动连接

```js
function actConn(id) {
  state.activeConnId = id;
  let c = conn();
  renderTabs();                    // 更新标签页高亮
  if (!c) { clearUI(); return; }   // 无连接则清空 UI
  // 恢复 UI 状态
  $('#db-select').value = c.dbName;
  $('#collection-select').value = c.collectionName;
  $('#filter-input').value = c.filterText;
  $('#filter-bar').style.display = c.collectionName ? '' : 'none';
  // 恢复分组选中状态
  if (c.activeGroupId) {
    let g = c.groups.find(x => x.id === c.activeGroupId);
    $('#current-group-label').textContent = g ? g.name : '全部字段';
    $('#btn-clear-group').style.display = g ? '' : 'none';
  } else {
    $('#current-group-label').textContent = '全部字段';
    $('#btn-clear-group').style.display = 'none';
  }
  renderFields(); renderGroups();
  if (c.docs.length > 0 || c.collectionName) {
    renderTable(); updatePage();
    $('#doc-count').textContent = c.totalCount + ' 条';
  }
  updateTool();
}
```

#### `updateTool()` — 更新工具栏按钮状态

根据是否有活动连接，启用/禁用数据库选择、集合选择、刷新、新增按钮。

#### `clearUI()` — 清空所有 UI 状态

重置数据库/集合下拉、字段列表、分组树、表格、分页、文档计数。

#### `connect()` — 连接 MongoDB

```js
async function connect() {
  const url = $('#connection-input').value.trim();
  // 验证输入
  if (!url || url === 'mongodb://') { showToast('请输入连接字符串', 'error'); return; }
  // 禁用按钮，显示"连接中..."
  // 调用 window.mongoAPI.connect(url)
  // 成功：addCons → mkState → 存入 state → renderTabs → loadDBs
  // 失败：showToast 错误信息
  // 最后恢复按钮状态
}
```

#### `disConn(id)` — 断开连接

```js
async function disConn(id) {
  await window.mongoAPI.disconnect(id);
  delete state.connections[id];
  // 如果断开的是当前活动连接，切换到最后一个或 null
  renderTabs();
  actConn(state.activeConnId);
  if (!state.activeConnId) clearUI();
}
```

### 7.4 数据加载链（#87-#147）

#### `loadDBs()` — 加载数据库列表

```
连接成功 → loadDBs() → listDatabases → 填充 #db-select
  └── 如果只有1个库 → 自动选择 → loadCols()
```

#### `loadCols()` — 加载集合列表

```
选择数据库 → loadCols() → listCollections → 填充 #collection-select
  └── 如果只有1个集 → 自动选择 → loadColl()
```

#### `loadColl()` — 加载集合（核心流程）

```
选择集合 → loadColl()
  1. 重置状态：currentPage=1, activeGroupId=null, filterText=''
  2. getFields → 获取字段列表
  3. 如果配置了金币字段 → 追加"今日收入"和"上期快照"虚拟字段
  4. loadLoc → 从 localStorage 加载分组/隐藏/排序
  5. renderFields + renderGroups
  6. updateGold → 金币统计
  7. queryData → 查询数据
  8. initStats → 初始化统计栏
  9. 如果有 __pdv → saveDocVals 保存文档值快照
```

#### `queryData()` — 执行查询

```js
async function queryData() {
  let c = conn();
  // 构建 projection（如果选了分组，只查分组字段）
  let proj = null;
  if (c.activeGroupId) {
    let g = c.groups.find(x => x.id === c.activeGroupId);
    if (g && g.fields.length) { proj = {}; for (let f of g.fields) proj[f] = 1; proj._id = 1; }
  }
  // 构建 filter（搜索关键词 → $or 正则匹配所有可见字段）
  let filter = {}, text = c.filterText.trim();
  if (text) {
    let vis = getVis(c);
    if (vis.length) filter = { $or: vis.map(f => ({ [f]: { $regex: text, $options: 'i' } })) };
  }
  // 并行执行 query + count
  let skip = (c.currentPage - 1) * c.pageSize;
  let [qr, cr] = await Promise.all([
    window.mongoAPI.query(c.id, c.dbName, c.collectionName, filter, proj, skip, c.pageSize),
    window.mongoAPI.count(c.id, c.dbName, c.collectionName, filter)
  ]);
  // 更新状态 → renderTable + updatePage + updateSearchStats
}
```

### 7.5 字段可见性（#148-#157）

#### `getVis(c)` — 获取可见字段列表

```
1. 从 c.fields 开始
2. 如果有 fieldOrder → 按 fieldOrder 排序（未排序的追加到末尾）
3. 如果 !showHidden → 过滤掉 hiddenFields
```

#### `getDisp(c)` — 获取当前显示的字段

```
如果有 activeGroupId → 返回该分组的 fields
否则 → 返回 getVis(c)
```

### 7.6 表格渲染（#158-#205）

#### `formatCell(v)` — 格式化单元格值

- `null/undefined` → 空字符串
- 对象 → JSON.stringify（黄色警告样式）
- 数字且 1000000000 < v < 2000000000 → 当作 Unix 时间戳格式化为 `YYYY-MM-DD HH:mm`（灰色）
- 布尔值 → 蓝色显示
- 其他 → escHtml 转义

#### `renderTable()` — 渲染表格

```
1. clearHighlight() — 清除行列高亮
2. 生成表头：#列 + 所有字段列（draggable） + 操作列
3. 生成表体：每行 = 序号td + 各字段td + 删除按钮td
   - 序号 = skip + i + 1（skip=pageSize>0时的偏移量）
   - "今日收入"字段 → calcTodayInc 计算
   - "上期快照"字段 → calcPrevSnap 计算
   - 其他字段 → getNested(doc, field)
4. 绑定事件：dblclick→startEdit, click→onCellClick, .delete→delDoc
```

### 7.7 行列高亮（#206-#230）

```js
let _hlRow = null, _hlColIdx = -1;

function highlightRowCol(td) {
  clearHighlight();
  let tr = td.closest('tr');
  tr.classList.add('row-highlight');   // 高亮整行
  _hlRow = tr;
  let colIdx = td.cellIndex;
  if (colIdx <= 0) return;            // 序号列不处理
  _hlColIdx = colIdx;
  // 高亮同列所有行的对应单元格
  tbody.querySelectorAll('tr').forEach(row => {
    if (row.children[colIdx]) row.children[colIdx].classList.add('col-highlight');
  });
}
```

### 7.8 单元格选择（#231-#271）

#### `onCellClick(e, td)` — 点击单元格

```
- Ctrl/Meta+点击：切换选中/取消（多选）
- Shift+点击：范围选中（同列连续行）
- 普通点击：清除所有选中，选中当前单元格
- 选中后：highlightRowCol + updateCopyBtn
```

#### `$('#data-table').addEventListener('click', ...)` — 表格全局点击

```
- 点击 th[draggable]：选中该列所有单元格
- 点击 tbody 空白区域：清除所有选中
```

#### `copySelCells()` — 复制选中单元格

```
1. 取所有 selCells 的值（去空）
2. 用换行符连接
3. 优先用 navigator.clipboard.writeText
4. 失败则 fallback 到 textarea + execCommand('copy')
```

### 7.9 字段操作（#272-#275）

#### `toggleHideField(f)` — 切换字段隐藏状态

在 hiddenFields 中添加/移除 → saveLoc → renderFields + renderGroups + renderTable

#### `showFieldAct(f)` — 字段操作弹窗

弹窗提供三个操作：

1. **隐藏字段**（仅界面隐藏）→ toggleHideField
2. **从数据库删除字段**（永久）→ delFieldDB → `window.mongoAPI.deleteField`
3. **清空字段所有值**（设为 null）→ clrFieldDB → `window.mongoAPI.clearField`

#### `delFieldDB(f)` — 删除字段

```js
// updateMany({}, { $unset: { [field]: '' } })
// 成功后：从 c.fields、c.hiddenFields、所有 groups 中移除
```

#### `clrFieldDB(f)` — 清空字段值

```js
// 支持 filter：如果有搜索关键词，只清空搜索结果中的文档
// updateMany(filter, { $set: { [field]: null } })
```

### 7.10 分组管理（#276-#325）

#### 分组数据结构

```js
{ id: 'xxx', name: '分组名', collapsed: false, fields: ['field1', 'field2'] }
```

#### `renderGroups()` — 渲染分组树

- 每个分组：折叠箭头 + 名称 + 删除按钮 + 字段列表
- 字段可拖拽排序（draggable）
- 底部显示"已隐藏字段"管理区
- 事件委托处理所有点击

#### `onGroupClick(id)` — 切换分组

```
再次点击同一分组 → 取消选中（显示全部字段）
点击不同分组 → 选中该分组 → 只显示分组内字段
```

#### `setupGroupDrag(ct)` — 分组内字段拖拽

- dragstart：记录源字段
- dragover/dragenter：视觉反馈
- drop：重新排列字段顺序 → saveLoc → renderGroups
- dropzone：拖到底部空白区 → 移到末尾

#### `createGroup()` — 创建分组

弹窗输入名称 → 验证不重复 → push 到 c.groups → saveLoc

#### `showGroupMenu(gid)` — 分组操作弹窗

提供：改名、删除分组

### 7.11 搜索与分页（#322-#327）

#### `onFilterInput()` — 搜索输入

```
c.filterText = 输入值 → currentPage=1 → queryData → updateSearchStats
```

#### `clearFilter()` — 清除搜索

重置 filterText → queryData

#### `updatePage()` — 更新分页 UI

- `pageSize <= 0`（全部）：显示"全部 N 条"，禁用翻页
- 否则：显示"第 X 页 / 共 Y 页"，启用/禁用上/下一页

#### `goPage(p)` — 跳转到指定页

验证范围 → 设置 currentPage → queryData

### 7.12 连接历史菜单（#326-#327）

#### `renderConnMenu()` — 渲染历史记录

每个记录项：URL + 删除按钮(x)

- 点击 URL → 填入输入框，关闭菜单
- 点击 x → 删除该记录，刷新菜单

#### `toggleConnMenu(show)` — 切换菜单显示

- show=true：先 renderConnMenu 再显示
- show=false：隐藏
- 未指定：toggle

### 7.13 文档 CRUD（#328-#329）

#### `delDoc(id)` — 删除文档

确认对话框 → `window.mongoAPI.delete` → 重新查询

#### `insertDoc()` — 新增文档

弹窗显示所有可见字段的输入框（排除 _id、今日收入、上期快照）

- 输入值自动转换类型：空→null, true/false→布尔, 纯数字→parseInt, 小数→parseFloat, 其他→字符串
- 至少填写一个字段
- 插入后重新查询

### 7.14 行内编辑（#330-#363）

#### `startEdit(td)` — 开始编辑

```
1. 跳过 _id、今日收入、上期快照 字段
2. 检测是否为时间戳字段（1000000000 < val < 2000000000）
3. 创建 input 元素替换 td 内容
4. blur/Enter → 保存
5. Escape → 取消（恢复原值）
```

#### 值转换逻辑

```
"YYYY-MM-DD HH:mm" 格式（时间戳字段）→ 转为 Unix 时间戳（秒）
"null" / 空字符串 → null
"true" → true
"false" → false
纯数字 → parseInt
小数 → parseFloat
其他 → 原始字符串
```

#### 保存后

更新内存中的 `c.docs` 对应文档的嵌套属性（支持 `a.b.c` 路径）

### 7.15 金币统计（#364-#433）

#### 配置

```js
// 每个连接独立配置，localStorage key: mongo-view-gold-cfg:{url}
{ fieldId: 'goldField', goldPrice: 500 }
```

#### 快照机制

```
每次 updateGold() 时：
1. aggregateSum → 获取当前总和
2. listFieldValues → 获取所有文档的值
3. saveDocSnap → 保存快照到 localStorage
   - 快照结构：{ ts: Unix秒, total: 总和, docs: {docId: 值} }
   - 同一 7AM 周期内只保留最新一条（覆盖旧的）
   - 总数不超过 60 条（超出裁剪最早的）
```

#### `getPeriod7am()` — 计算 7AM 边界

```js
// 当前时间的当天 7:00 AM（秒级时间戳）
// 如果当前时间 < 7AM → 返回昨天的 7AM
// 用于判断"今日"的分界线
```

#### `calcTodayInc(fieldId, docId, currentValue)` — 计算今日新增

```
1. 从快照中找 7AM 前最近一条
2. 如果找到 → 对比当前值与快照值 → 差值 = 今日新增
3. 如果没找到 → 返回当前值（首次记录）
4. 如果快照中无该文档 → 回退到 docVals 缓存
5. 都没有 → 返回 0
```

#### `calcPrevSnap(doc)` — 计算上期快照值

找 7AM 前最近快照中该文档的值 → 用于"上期快照"虚拟字段显示

#### `updateGold()` — 更新金币统计

```
1. aggregateSum → curTotal → 更新总和显示
2. listFieldValues → docSnaps
3. saveDocSnap → 保存快照
4. window.__pdv = { fid, snaps } → 供 loadColl 使用
5. getPrevTotal → 计算今日新增
6. 金价计算：curTotal / goldPrice → 总价值
```

#### `updateSearchStats()` — 搜索结果统计

```
如果有搜索关键词 → listFieldValues 带 filter → 统计搜索结果的总和/新增/价值
```

### 7.16 事件监听器（#436-#470）

```js
$('#btn-connect').click → connect
$('#db-select').change → loadCols
$('#collection-select').change → loadColl
$('#btn-refresh').click → 强制刷新字段 + updateGold + queryData
$('#btn-add-group').click → createGroup
$('#btn-add-doc').click → insertDoc
$('#btn-clear-group').click → clearGroupSel
$('#btn-prev').click → currentPage-- → queryData
$('#btn-next').click → currentPage++ → queryData
$('#page-size-select').change → 更新 pageSize → currentPage=1 → queryData
$('#btn-goto').click → goPage(输入值)
$('#page-input').keydown(Enter) → goPage
$('#btn-clear-filter').click → clearFilter
$('#btn-copy-selected').click → copySelCells
$('#modal-close').click → hideModal
$('#modal-overlay').click → hideModal（点击遮罩关闭）
$('#connection-input').keydown(Enter) → connect
$('#connection-input').input → 自动补全 mongodb:// 前缀
$('#connection-input').focus → 显示历史菜单
$('#dropdown-arrow').click → toggleConnMenu
document.click → 点击外部关闭历史菜单
$('#filter-input').input → onFilterInput
$('#stats-field-select').change → 更新金币字段配置 → updateGold
$('#stats-gold-price').change → 更新金价配置 → updateGold
$('#groups-tree').dblclick → 双击分组名 → 重命名分组
```

#### 启动逻辑

```js
setTimeout(() => {
  let url = loadLastConn();
  if (url) { $('#connection-input').value = url; connect(); }
}, 300);  // 延迟 300ms 等待 DOM 就绪
```

---

## 8. renderer/styles.css — 样式（1210行）

### 8.1 CSS 变量（暗色主题）

```css
:root {
  --bg-primary: #1e1e2e;       /* 主背景 */
  --bg-secondary: #252536;     /* 次背景（面板、工具栏） */
  --bg-tertiary: #2d2d44;      /* 三级背景（输入框、表头） */
  --bg-hover: #35355a;         /* 悬停背景 */
  --bg-active: #3d3d6b;        /* 激活背景 */
  --border-color: #3d3d5c;     /* 边框 */
  --text-primary: #e0e0f0;     /* 主文字 */
  --text-secondary: #a0a0c0;   /* 次文字 */
  --text-muted: #707090;       /* 淡化文字 */
  --accent: #6c8cff;           /* 强调色（按钮、链接） */
  --accent-hover: #8aa4ff;
  --success: #4caf7d;          /* 成功 */
  --success-hover: #5ecb8e;
  --danger: #e0556a;           /* 危险 */
  --danger-hover: #f06070;
  --warning: #e0a040;          /* 警告（对象值） */
  --scrollbar-thumb: #4a4a6a;
  --scrollbar-track: #252536;
}
```

### 8.2 关键布局样式

#### 页面整体

```css
html, body { height: 100%; overflow: hidden; }
#app { display: flex; flex-direction: column; height: 100vh; }
```

#### 左侧面板

```css
#left-panel { width: 240px; min-width: 240px; background: var(--bg-secondary);
  border-right: 1px solid var(--border-color); display: flex; flex-direction: column; }
.panel-section:first-child { flex: 1; overflow: hidden; }
.panel-section:last-child { flex: 1; overflow: hidden; }
```

#### 表格

```css
#table-wrapper { flex: 1; overflow: auto; position: relative; }
#data-table { width: 100%; border-collapse: separate; border-spacing: 0; }
#data-table thead { position: sticky; top: 0; z-index: 10; }
```

**重要**：`border-collapse: separate` 是 `position: sticky` 在表格中生效的前提。`border-collapse: collapse` 会导致 sticky 失效。

#### 序号列（sticky 左侧）

```css
.row-num {
  position: sticky; left: 0; z-index: 5;
  background: var(--bg-primary);
  min-width: 40px; width: 40px; max-width: 40px;
  border-right: 2px solid var(--border-color);
  box-shadow: 2px 0 4px rgba(0,0,0,0.15);
  overflow: hidden; clip-path: inset(0);
}
thead th.row-num { z-index: 15; background: var(--bg-tertiary); }
/* 偶数行序号列强制不透明背景 */
#data-table tbody tr:nth-child(even) td.row-num { background: var(--bg-primary); }
```

#### 行列高亮

```css
#data-table tbody tr.row-highlight td { background-color: rgba(108,140,255,0.07) !important; }
#data-table tbody td.col-highlight { background-color: rgba(108,140,255,0.10) !important; }
#data-table tbody td.row-highlight.col-highlight { background-color: rgba(108,140,255,0.16) !important; }
```

#### 单元格选中

```css
#data-table td.selected { background: rgba(108,140,255,0.25) !important;
  outline: 2px solid var(--accent); outline-offset: -2px; }
```

#### 单元格溢出

```css
#data-table td {
  max-width: 400px; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis;
}
```

### 8.3 按钮样式

```css
.btn { padding: 5px 14px; border: none; border-radius: 4px; cursor: pointer; }
.btn:disabled { opacity: 0.4; cursor: not-allowed; }
.btn-primary { background: var(--accent); color: #fff; }
.btn-secondary { background: var(--bg-tertiary); border: 1px solid var(--border-color); }
.btn-success { background: var(--success); color: #fff; }
.btn-danger { background: var(--danger); color: #fff; }
.btn-small { padding: 3px 8px; font-size: 11px; }
.btn-icon { background: none; border: none; color: var(--text-muted); cursor: pointer; }
```

### 8.4 弹窗

```css
.modal-overlay { position: fixed; top:0; left:0; width:100%; height:100%;
  background: rgba(0,0,0,0.6); display: flex; align-items: center;
  justify-content: center; z-index: 1000; }
.modal { background: var(--bg-secondary); border: 1px solid var(--border-color);
  border-radius: 8px; width: 520px; max-height: 80vh; display: flex;
  flex-direction: column; }
```

### 8.5 Toast 通知

```css
.toast { position: fixed; bottom: 24px; right: 24px; padding: 10px 20px;
  border-radius: 6px; z-index: 2000; animation: toastIn 0.3s ease; }
.toast-success { background: var(--success); color: #fff; }
.toast-error { background: var(--danger); color: #fff; }
```

### 8.6 分页

```css
#pagination { display: flex; align-items: center; justify-content: center;
  gap: 10px; padding: 10px 16px; background: var(--bg-secondary);
  border-top: 1px solid var(--border-color); }
```

---

## 9. localStorage Key 完整列表

| Key 格式 | 类型 | 内容 |
|----------|------|------|
| `mongo-view-connections` | `string[]` | 连接历史 URL 列表（最多20条） |
| `mongo-view-last-connection` | `string` | 上次连接的 URL |
| `mongo-view-loc:{url}:{db}:{coll}` | 未使用 | 旧版兼容 |
| `mongo-view-groups:{url}:{db}:{coll}` | `Group[]` | 分组配置 |
| `mongo-view-hidden:{url}:{db}:{coll}` | `string[]` | 隐藏字段列表 |
| `mongo-view-order:{url}:{db}:{coll}` | `string[]` | 字段排序顺序 |
| `mongo-view-gold-cfg:{url}` | `{fieldId, goldPrice}` | 金币配置 |
| `mongo-view-gold-snapdocs:{url}:{field}` | `Snap[]` | 文档值快照（最多60条） |
| `mongo-view-gold-docvals:{url}:{field}` | `{docId: number}` | 文档值缓存 |
| `mongo-view-gold-snap:{url}` | `Snap[]` | 旧版总和快照（最多7条） |

---

## 10. 数据流总结

```
用户操作 → renderer.js 函数 → window.mongoAPI.xxx()
  → preload.js ipcRenderer.invoke()
  → IPC 通道
  → main.js ipcMain.handle()
  → MongoDB Driver 操作
  → 返回结果
  → renderer.js 更新 UI

持久化数据 → localStorage（连接历史、分组配置、金币快照）
```

---

## 11. 已知限制与注意事项

1. **CSP 限制**：`file://` 协议下 `script-src 'self'` 不加载子目录脚本，所有 JS 必须在同一目录
2. **字段发现**：使用 `$sample` 随机采样 200 条，结果可能因数据分布不同而有差异
3. **时间戳检测**：`1000000000 < v < 2000000000`（2001-2033年）范围内的数字被当作时间戳
4. **快照精度**：今日新增基于 7AM 边界，跨天统计可能不精确
5. **编辑限制**：`_id`、`今日收入`、`上期快照` 字段不可编辑
6. **粘贴**：编辑时值转换只处理简单格式，复杂嵌套结构需手动构造 JSON
