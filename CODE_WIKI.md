# MongoDB Viewer — Code Wiki（代码知识文档）

> 本文档基于仓库源码自动分析生成，是对项目中实际代码的最新、最权威说明。
> **注意**：仓库根目录的 `PROJECT.md` 记录的是早期 Electron 单文件版本，已过时。

---

## 1. 项目概述

**MongoDB Viewer** 是一款 MongoDB 增删查改桌面客户端，核心定位是"看得清、改得动"的数据浏览/运维工具，附带**金币统计**业务功能（用于游戏金币的每日增量统计与估值）。

**当前技术栈**：
- 桌面壳：**Tauri v2**（Rust 后端 + Webview 前端）
- 后端：Rust + `mongodb` 3.2 / `bson` 2.13 + Tokio 异步
- 前端：原生 HTML/CSS/JS（无构建步骤、无框架），CSP 安全约束下加载
- 残留的 Electron 入口（`main.js` / `preload.js`）仍可运行，属于迁移期遗留的双轨支持

**核心能力**：
- 多连接管理（标签页、历史记录、健康检查）
- 数据库 / 集合浏览
- 字段自动发现（`$sample` 采样）与字段管理（隐藏 / 删除 / 清空）
- 分组视图（按字段分组投影）
- 文档 CRUD：行内编辑、插入、删除、单元格多选复制
- 表格行列高亮、字段拖拽排序、虚拟滚动
- **金币统计**：字段求和、7AM 周期快照、今日增量、按金价估值

---

## 2. 项目结构

```
MongoDB-view/
├── package.json            # npm 脚本（提供 Electron + Tauri 双入口）
├── main.js                 # Electron 主进程（遗留，管理 MongoClient + IPC）
├── preload.js              # Electron preload 桥（暴露 window.mongoAPI）
├── server.js               # 纯前端静态服务器（localhost:1420，Tauri 开发期使用）
├── renderer/               # 前端（Tauri frontendDist + Electron 渲染层共用）
│   ├── index.html          # 页面结构 + 脚本/样式聚合入口
│   ├── styles.css          # CSS 聚合（@import 各模块）
│   ├── ipc.js              # Tauri IPC 适配层（设置 window.mongoAPI）
│   ├── utils.js            # 通用工具函数
│   ├── state.js            # 全局状态 + localStorage 持久化
│   ├── api.js              # window.mongoAPI 的 JSDoc 二次封装
│   ├── app.js              # 入口（init / onReady）
│   ├── ui/                 # UI 模块
│   │   ├── modal.js        # 弹窗
│   │   ├── tabs.js         # 连接标签页
│   │   ├── fields.js       # 字段列表
│   │   ├── groups.js       # 分组管理
│   │   ├── table.js        # 表格 + 分页 + 编辑 + 选择
│   │   ├── toolbar.js      # 工具栏 + 连接/加载链 + 健康检查
│   │   └── virtual-scroll.js # 虚拟滚动
│   ├── features/
│   │   └── gold.js         # 金币统计业务
│   └── styles/             # 拆分后的 CSS（base/toolbar/tabs/panels/table/...）
├── src-tauri/              # Tauri (Rust) 后端
│   ├── Cargo.toml          # Rust 依赖与构建配置
│   ├── tauri.conf.json     # Tauri 配置（窗口/CSP/构建）
│   ├── capabilities/default.json  # 权限白名单
│   ├── build.rs
│   └── src/
│       ├── main.rs         # 二进制入口 → lib::run()
│       ├── lib.rs          # 命令注册 + Builder 装配
│       ├── state.rs        # 全局状态（连接池 + 字段 TTL 缓存）
│       ├── error.rs        # AppError
│       ├── types.rs        # 统一返回 DTO
│       ├── utils.rs        # JSON↔BSON 转换 / ID 处理 / 校验
│       └── commands/       # Tauri 命令
│           ├── connect.rs  # db_connect / db_disconnect / db_ping
│           ├── query.rs    # 列库 / 列集合 / 查询 / 计数
│           ├── crud.rs     # 插入 / 更新 / 删除
│           ├── fields.rs   # 字段发现 / 删字段 / 清字段
│           └── aggregate.rs# 求和 / 列字段值
├── .codegraph/             # 代码索引工具元数据（非业务代码）
└── .promo/                 # 产品宣传/动画素材（非业务代码）
```

### 目录职责速查

| 目录 | 职责 | 是否核心 |
|------|------|---------|
| `renderer/` | 前端全部逻辑与样式 | ✅ 核心 |
| `src-tauri/` | Rust 后端（实际数据存取） | ✅ 核心 |
| `main.js` `preload.js` `server.js` | Electron 遗留入口/静态服务器 | ⚠️ 双轨/辅助 |
| `.codegraph/` `.promo/` | 工具索引数据、宣传素材 | ❌ 非业务 |

---

## 3. 总体架构与数据流

### 3.1 分层架构

```
┌─────────────────────────────────────────────────────────────┐
│  renderer/ (Webview 前端)                                    │
│                                                            │
│  app.js → ui/toolbar.js, table.js, gold.js 等               │
│     │                                                       │
│     ▼                                                       │
│  api.js（JSDoc 封装）                                       │
│     │                                                       │
│     ▼                                                       │
│  window.mongoAPI（由 ipc.js / preload.js 注入）              │
└───────────┬─────────────────────────────────────────────────┘
            │ Tauri invoke / Electron IPC
┌───────────▼─────────────────────────────────────────────────┐
│  src-tauri/ (Rust 后端)                                      │
│                                                            │
│  lib.rs 注册命令 → commands/*.rs                             │
│     │                                                       │
│     ▼                                                       │
│  state.rs（AppState：连接池 + 字段缓存）                      │
│     │                                                       │
│     ▼                                                       │
│  utils.rs（JSON↔BSON）→ mongodb Driver → MongoDB             │
└─────────────────────────────────────────────────────────────┘
 持久化：前端 localStorage（历史/分组/金币快照）
```

### 3.2 一次查询的完整调用链

```
用户切换集合 → toolbar.js loadColl()
  → api.getFields() → window.mongoAPI.getFields()
  → Tauri invoke('db_get_fields') → fields.rs db_get_fields
  → $sample 500 采样 → collect_fields_from_doc
  → (有缓存则直接返回) → state.set_cached_fields
  → 返回 fields[] 给前端
  → api.query() + api.count() 并行
  → query.rs db_query / db_count → 返回 docs / count
  → table.js renderTable() + updatePage() 渲染
```

### 3.3 双入口说明（重要）

当前仓库存在 **两套可运行后端**，共享同一 `renderer/` 前端：

| 维度 | Tauri v2（当前主力） | Electron（遗留） |
|------|----------------------|------------------|
| 后端 | `src-tauri/`（Rust） | `main.js`（Node） |
| 桥 | `ipc.js` 注入 `window.mongoAPI` | `preload.js` 注入 `window.mongoAPI` |
| 命令名 | `db_connect` 等（snake_case） | `db:connect` 等（冒号分隔） |
| 启动 | `npm run tauri:dev` / `tauri:build` | `npm start` |
| 版本 | 2.0.0 | 1.0.0 |

前端通过 `api.js` 调用统一的 `window.mongoAPI` 接口，`ipc.js` 和 `preload.js` 各自保证该对象存在，因此前端代码无需区分运行环境。

---

## 4. 后端模块（src-tauri / Rust）

### 4.1 lib.rs — 应用装配与命令注册

- 暴露 `run()`，构建 `tauri::Builder`：
  - `.manage(AppState::new())` 注入全局状态
  - `.plugin(tauri_plugin_shell::init())` 注册 shell 插件（用于外部打开链接）
  - `.invoke_handler(...)` 注册全部 14 个命令

**注册的命令清单：**

| 命令 | 模块 | 前端函数（api） | 说明 |
|------|------|----------------|------|
| `db_connect` | connect | `connect` | 建立连接，校验连接串与 ping |
| `db_disconnect` | connect | `disconnect` | 断开并清理缓存 |
| `db_ping` | connect | `ping` | 心跳检测 |
| `db_list_databases` | query | `listDatabases` | 列库（去系统库） |
| `db_list_collections` | query | `listCollections` | 列集合 |
| `db_query` | query | `query` | 分页/投影/排序查询 |
| `db_count` | query | `count` | 条件计数 |
| `db_insert` | crud | `insert` | 插入文档 |
| `db_update` | crud | `update` | 单文档 `$set` |
| `db_delete` | crud | `del` | 删除文档 |
| `db_get_fields` | fields | `getFields` | 字段发现（带缓存） |
| `db_delete_field` | fields | `deleteField` | 全集合删除字段（需 confirm） |
| `db_clear_field` | fields | `clearField` | 按条件将字段置 null |
| `db_aggregate_sum` | aggregate | `aggregateSum` | 字段求和 |
| `db_list_field_values` | aggregate | `listFieldValues` | 列文档字段值 |

### 4.2 state.rs — 全局状态

```rust
const CACHE_TTL_SECS: u64 = 300;  // 字段缓存 5 分钟过期

pub struct AppState {
    clients: RwLock<HashMap<String, Arc<Client>>>,       // connId → MongoClient
    fields_cache: RwLock<HashMap<FieldCacheKey, CachedFields>>,
}
```

- **字段缓存键**：`FieldCacheKey { conn_id, db_name, collection_name }`，用结构化字段避免字符串拼接歧义（对比 Electron 版用 `"conn:db:coll"` 字符串键）。
- 方法：
  - `get_cached_fields(key)`：读缓存并校验 TTL，过期返回 None
  - `set_cached_fields(key, fields)`：写入
  - `remove_cached_fields(key)`：删除
  - `clear_connection_cache(conn_id)`：断开时按 conn_id 批量清理

### 4.3 error.rs — 统一错误

```rust
pub enum AppError {
    ConnectionNotFound,                 // 连接不存在
    InvalidConnectionString(String),    // 连接串非法
    DatabaseError(String),              // 数据库操作异常
}
```
实现 `Serialize`，使错误作为 JSON 字符串返回前端。命令返回 `Result<T, AppError>`。

### 4.4 types.rs — 返回 DTO

统一 `{ success, ...字段, error }`（`rename_all = "camelCase"`）：
- `ConnectResult`、`QueryResult`、`CountResult`、`ListResult`
- `FieldsResult`、`InsertResult`、`UpdateResult`、`DeleteResult`
- `AggregateResult`、`FieldValuesResult`（含 `FieldValueDoc { _id, val }`）

### 4.5 utils.rs — 序列化与校验

| 函数 | 说明 |
|------|------|
| `json_to_bson_doc / json_to_bson` | 前端 JSON → BSON Document（数字 Number 优先 as_i64 → Int64，否则 as_f64 → Double） |
| `bson_doc_to_json / bson_to_json` | BSON → JSON；`ObjectId→to_hex`、`DateTime→RFC3339` |
| `to_bson_id` | `_id` 字符串 → BSON：24 位 hex→ObjectId；`<16` 位纯数字→Int64；否则 String |
| `validate_connection_string` | 必须以 `mongodb://`/`mongodb+srv://` 开头且长度 ≥ 14 |
| `is_valid_mongo_id` | 判断是否为 24 位 ObjectId |

### 4.6 commands/connect.rs — 连接管理

- **`db_connect`**：`validate_connection_string` → `ClientOptions::parse` → `Client::with_options` → 对 `admin` 库 `ping` 验证 → 生成 `conn_id = "{timestamp_ms}_{random_u32}"` → 存入 `state.clients`。
- **`db_disconnect`**：从 clients 移除，并 `clear_connection_cache`。
- **`db_ping`**：取客户端对 admin 库 ping，异常抛 `ConnectionNotFound` 或 `DatabaseError`（供前端 30s 健康检查）。

**安全模式**：连接串校验在服务端执行，不信任前端输入。

### 4.7 commands/query.rs — 查询

- **`db_list_databases`**：`listDatabases:1` 命令，过滤 `admin/local/config`。
- **`db_list_collections`**：`list_collection_names()`。
- **`db_query`**：构建 `FindOptions { skip, limit, projection, sort }`；`json_to_bson_doc` 转换 filter；`limit<=0` 视为不限；游标遍历逐文档 `bson_doc_to_json`。
- **`db_count`**：`count_documents(filter)`。

### 4.8 commands/crud.rs — 增删改

- **`db_insert`**：`json_to_bson_doc` → `insert_one`；从 `inserted_id` 提取 hex/字符串/数字。
- **`db_update`**：`{ _id: to_bson_id(id) }` + `{ $set: data }` 更新单文档。
- **`db_delete`**：按 `_id` 删除单文档。

### 4.9 commands/fields.rs — 字段管理

- **`db_get_fields`**：`force != true` 时先查缓存；否则 `$sample:500` 采样 → `collect_fields_from_doc` 递归展平字段路径（数组记 `[]` 后缀并展开首元素）→ 断言存在后 `_id` 置首位 → **按小写字母排序** → 写缓存返回。
- **`db_delete_field`**：护栏设计——`confirm != true` 时先返回影响文档数，需前端二次 `confirm=true` 才真正 `updateMany({}, { $unset: { field: '' } })`，随后清除字段缓存。
- **`db_clear_field`**：按 filter（可为空）`updateMany(filter, { $set: { field: null } })`。
- `collect_fields_from_doc(doc, prefix, set)`：私有递归字段收集器。

### 4.10 commands/aggregate.rs — 聚合统计

- **`db_aggregate_sum`**：可选 `$match` → `$group:_id=null`，用 `$convert{input:$field, to:"double", onError:0, onNull:0}` 求和（将非数字容错为 0）。
- **`db_list_field_values`**：可选 `$match` → `$project { _id:1, val: 转换后字段 }`，返回 `[{_id:'hex', val:num}]`，供金币今日增量计算。

---

## 5. 前端模块（renderer）

> 加载顺序（`index.html` 底部）决定依赖关系：`ipc → utils → state → api → ui/* → features/gold → app`。

### 5.1 ipc.js — Tauri IPC 适配层

- 检测 `window.__TAURI__.core.invoke` 存在（`withGlobalTauri: true` 保证可用）。
- 将 **14 个 Tauri 命令** 映射为 `window.mongoAPI.{connect,disconnect,listDatabases,...}`，参数名匹配 Rust 命令签名（如 `collectionName`）。
- 若 Tauri 不可用则 `console.error`（此时需 Electron preload 提供 mongoAPI）。

### 5.2 utils.js — 通用工具

| 函数 | 说明 |
|------|------|
| `$(s)` / `$$(s)` | querySelector / querySelectorAll 简写 |
| `escHtml(s)` | HTML 转义（XSS 防护） |
| `getNested(obj, path)` | 取 `a.b.c` 嵌套属性 |
| `formatCell(v)` | 单元格格式化：对象→黄色 JSON；`1e9<v<2e9` 数字→时间戳渲染 `YYYY-MM-DD HH:mm`；布尔→强调色；其余转义 |
| `showToast(msg, type)` | 右下角 2.5s 通知 |
| `genId()` | 唯一 ID |
| `makeLabel(url)` | 连接可读标签（本机/IP末段/主机名） |
| `sKey(conn, suffix)` | 生成 localStorage key |

### 5.3 state.js — 全局状态与持久化

```js
const state = { activeConnId: null, connections: {} };
function conn() { return state.connections[state.activeConnId] || null; }
```

每个连接对象（`mkState`）：`id/url/label/dbName/collectionName/fields/hiddenFields/fieldOrder/showHidden/docs/currentPage/pageSize/totalCount/groups/activeGroupId/filterText/selCells`。

**持久化 helpers**：`loadCons/saveCons/addCons/rmCons`（历史，≤20条）、`saveLoc/loadLoc`（分组/隐藏/排序）、`saveLastConn/loadLastConn`。

**视图字段逻辑**：
- `getVis(c)`：可见字段 = fields − hiddenFields，按 fieldOrder 排序。
- `getDisp(c)`：若有活动分组返回分组字段（且必须是可见字段），否则 getVis；用于表格列。
- 共享操作：`toggleHideField(f)`（隐藏/取消隐藏）、`delFieldDB(f)`（删库字段→`api.deleteField(...,true)`）。

**localStorage Key 清单**见第 7 节。

### 5.4 api.js — 数据访问封装

对 `window.mongoAPI` 的逐函数包装，附带完整 JSDoc 类型注释，聚合导出 `api.{connect,disconnect,listDatabases,listCollections,getFields,query,count,insert,update,del,deleteField,clearField,aggregateSum,listFieldValues,ping}`。

### 5.5 app.js — 入口

```js
function init() { initModal(); initToolbar(); initGroups(); initTable(); initGold(); }
function onReady() { init(); const url = loadLastConn(); if (url) { ...connect(); } }
```
`document.readyState` 兜底处理 DOM 加载时机。

### 5.6 ui/toolbar.js — 工具栏与加载链

| 函数 | 职责 |
|------|------|
| `updateTool()` | 按连接状态启停工具栏按钮 |
| `clearUI()` | 重置全部 UI 控件 |
| `actConn(id)` | 切换活动连接并恢复其 UI 状态 |
| `connect()` | 连接 MongoDB：调用 api.connect → mkState → renderTabs → startHealthCheck → loadDBs |
| `disConn(id)` | 断开并过渡到最后一个连接 |
| `renderConnMenu`/`toggleConnMenu` | 连接历史下拉 |
| `loadDBs()` | 填库下拉，仅 1 库自动选中 → loadCols |
| `loadCols()` | 填集合下拉，仅 1 集自动选中 → loadColl |
| `loadColl()` | **核心加载链**：重置分页/分组/过滤 → getFields → 追加虚拟字段（金币配置存在时 push "今日收入"/"上期快照"）→ loadLoc → renderFields/renderGroups → updateGold → queryData → initStats → 消费 `window.__pdv` |
| `startHealthCheck`/`stopHealthCheck` | 每 30s `api.ping`，失败提示重连 |

`initToolbar` 绑定：连接、库/集合下拉、筛选输入、刷新（强制重取字段）、新增文档（弹窗多字段表单，自动类型转换）、连接串前缀补全等事件。

### 5.7 ui/fields.js — 字段列表

- `renderFields()`：渲染字段项（隐藏的字段带样式，activeGroup 内字段打 ✓），事件委托处理"加入分组"与"字段操作"。
- `toggleField(f)`：在分组内加入/移除字段，或触发分组选择器。
- `showFieldAct(f)`：字段操作弹窗（仅界面隐藏 / 从库删除 / 清空值）。
- `clrFieldDB(f)`：按当前搜索 filter 清空字段值（`api.clearField`）。
- `showGroupPicker(f)`：多分组时选择目标分组。

### 5.8 ui/groups.js — 分组管理

- 分组数据结构：`{ id, name, collapsed, fields: [] }`。
- `renderGroups()`：分组树 + 已隐藏字段管理区 + 二次点击式字段移动（`_moveSrc` 记录源字段，点击目标字段完成移动，非 HTML5 拖拽）。
- 分组操作：`createGroup`（弹窗+重名校验）、`showGroupMenu`（改名/删除）、`delGroup`、`rmFieldFromGroup`、`onGroupClick`（切换/取消分组视图）、`toggleGroupColl`、`clearGroupSel`、重命名（双击 dblclick）。

### 5.9 ui/table.js — 表格（最大模块）

| 函数 | 职责 |
|------|------|
| `renderTable()` | 渲染表头（draggable）/ 表体 / 操作列 |
| `queryData()` | 构建投影+正则 filter → 并行 `api.query`+`api.count` → 渲染/分页/统计 |
| `updatePage()/goPage()` | 分页 UI 与跳转（pageSize=0 时"全部"） |
| `setupHeaderDrag` | 表头拖拽调整 `fieldOrder` |
| `startEdit(td)` | 行内编辑：时间戳字段检测、值类型转换、blur/Enter 保存、Esc 取消 |
| `onCellClick/tbody 事件` | Ctrl多选 / Shift范围 / 单击单选；点击表头选整列 |
| `copySelCells()` | 复制选中单元格（Tab 分隔） |
| `highlightRowCol/clearHighlight` | 行+列高亮 |
| `getGoldValue(doc, f)` | 虚拟字段（今日收入/上期快照）取值 |
| `delDoc/insertDoc` | 文档删除/插入 |
| `updateSearchStats()` | 搜索结果的金币统计子行 |
| `renderRow/renderNormalTable/renderWithVirtualScroll` | 与虚拟滚动配合的渲染入口 |

表格数据渲染**优先走虚拟滚动**（`VirtualScroll`），支持大结果集。

### 5.10 ui/tabs.js — 连接标签页

`renderTabs()` 渲染连接标签（label + url + 关闭按钮），通过 `setTabActions` 注入 actConn/disConn 回调，实现标签切换/关闭。

### 5.11 ui/modal.js — 弹窗

通用弹窗 `showModal(title, bodyFn, footerFn)` / `hideModal()` / `initModal()`（关闭按钮 + 点击遮罩关闭）。

### 5.12 ui/virtual-scroll.js — 虚拟滚动

`class VirtualScroll`：
- 常量 `ROW_HEIGHT=32`、`BUFFER_SIZE=5`。
- `setData(docs, fields)`：设置总高度并按滚动位置渲染可视区间。
- `render()`：计算 startIdx/endIdx，仅渲染可视行，用 `translateY` 定位。
- RAF（`requestAnimationFrame`）节流滚动事件；`destroy()` 清理。

### 5.13 features/gold.js — 金币统计

业务规则（基于 **7AM** 作为"今日"分界）：

| 函数 | 说明 |
|------|------|
| `getGoldCfg/saveGoldCfg` | 读取/保存 `{fieldId, goldPrice}`，key=`mongo-view-gold-cfg:{url}` |
| `getPeriod7am()` | 当前所在 7AM 周期的边界时间戳（跨日常量 `-86400`） |
| `calcTodayInc(fieldId,docId,val)` | 今日增量 = 当前值 − 7AM 前最近快照值（无快照时回退 docVals，再回退当前值） |
| `calcPrevSnap(doc)` | "上期快照"虚拟字段取值 |
| `saveDocSnap/getAllDocSnaps` | 文档值快照存取（单周期只保留最新一条，总量 ≤60 条裁剪） |
| `updateGold()` | 求和→刷新显示→列字段值建快照→设 `window.__pdv`→算今日增量→按金价估值 |
| `initStats/initGold` | 统计栏渲染与字段/金价下拉监听 |

**与工具栏的配合**：`loadColl` 读到 `window.__pdv.fid/snaps` 后调用 `saveDocVals` 落盘 docVals 缓存，供后续增量计算。

---

## 6. 依赖关系

### 6.1 前端脚本依赖（加载顺序）

```
ipc.js → utils.js → state.js → api.js
   → ui/modal.js → ui/tabs.js → ui/fields.js → ui/groups.js
   → ui/virtual-scroll.js → ui/table.js → ui/toolbar.js
   → features/gold.js → app.js
```

- `api.js` 依赖 `window.mongoAPI`（ipc.js 提供）。
- `state.js` 依赖 `utils.js`（`makeLabel/sKey`）与 `api.js/showToast`（共享操作）。
- `ui/*` 依赖 `api.js/state.js/utils.js`；`table.js` 依赖 `features/gold.js`（`getGoldCfg/calcTodayInc/calcPrevSnap`）；`toolbar.js` 依赖 `features/gold.js`。
- `app.js` 只会调用各模块 `init*` 入口。

### 6.2 前端 ↔ 后端调用映射（核心）

| 前端 api.js | window.mongoAPI | Tauri 命令 | Rust 文件 |
|-------------|-----------------|-----------|-----------|
| connect | connect | db_connect | connect.rs |
| getFields | getFields | db_get_fields | fields.rs |
| query/count | query/count | db_query/db_count | query.rs |
| insert/update/del | insert/update/delete | db_insert/db_update/db_delete | crud.rs |
| aggregateSum/listFieldValues | 同名 | db_aggregate_sum/db_list_field_values | aggregate.rs |
| ping | ping | db_ping | connect.rs |

### 6.3 Rust 内部依赖

```
commands/* → state / error / types / utils
state → mongodb::Client, tokio
utils → serde_json, bson, chrono
lib.rs → commands + state(manage) + tauri_plugin_shell
```

### 6.4 外部依赖清单

**Rust（src-tauri/Cargo.toml）**：`tauri 2`、`tauri-plugin-shell 2`、`serde`、`serde_json`、`mongodb 3.2`、`bson 2.13`、`tokio(full)`、`futures-util`、`chrono`、`rand`、`thiserror 2`。

**Node（package.json）**：
- 运行时：`mongodb ^6.12`（Electron 版用）
- 开发：`@tauri-apps/cli`、`electron ^33`、`electron-builder`、`serve`（前端静态服务）

---

## 7. 前端持久化（localStorage Key）

| Key 格式 | 内容 |
|----------|------|
| `mongo-view-connections` | 连接历史 URL 列表（≤20 条） |
| `mongo-view-last-connection` | 上次连接 URL |
| `mongo-view-loc:{url}:{db}:{coll}` | 分组/隐藏字段/字段排序 |
| `mongo-view-gold-cfg:{url}` | 金币配置 `{fieldId, goldPrice}` |
| `mongo-view-gold-snapdocs:{url}:{field}` | 文档值快照数组（≤60 条） |
| `mongo-view-gold-docvals:{url}:{field}` | 文档值最近缓存 |

> `saveLoc` 已将分组/隐藏/排序三项统一存入 `loc` key，替代早期按项拆分。

---

## 8. 项目运行方式

### 8.1 Tauri（当前主力）

```bash
# 开发：自动启动 npx serve ./renderer -l 1420 作为 beforeDevCommand，暴露 devUrl
npm run tauri:dev

# 打包：NSIS / MSI 安装包
npm run tauri:build
```

- 开发期需要 **Rust 工具链**（cargo）与完成首次编译；`tauri.conf.json` 的 `beforeDevCommand` 会拉起 `serve` 前端服务器。
- CSP：`default-src 'self'; connect-src 'self' http://ipc.localhost; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'unsafe-eval'`，前端经 `http://ipc.localhost` 与后端通信。
- `capabilities/default.json` 权限：窗口创建/关闭/标题/尺寸、shell open。

### 8.2 Electron（遗留 / 双轨）

```bash
npm start        # 开发运行（main.js 起窗口）
npm run build    # 打包 Windows portable exe
```

### 8.3 仅前端调试

```bash
npx serve ./renderer -l 1420 -s --no-clipboard   # 或 node server.js（localhost:1420）
```
此模式无后端，仅用于界面调试。

### 8.4 前置环境

- Node.js（≥18 建议）+ npm
- Rust 工具链（`cargo`、Rust 2021 edition）
- 运行 MongoDB 实例供连接测试（默认示例地址 `mongodb://`）

---

## 9. 关键设计决策与注意事项

1. **JSON↔BSON 序列化**在前端边界由 Rust 完成（`utils.rs`），保证 `ObjectId`/`Date` 安全传递，避免 Electron 版 ObjectId 被 IPC 序列化成普通对象的问题。
2. **字段发现用 `$sample`**：从"顺序取前 N 条"升级为随机采样 500 条，覆盖率更高，但结果随数据分布而变；另有 5 分钟 TTL 缓存。
3. **安全护栏（`db_delete_field`）**：删除字段前先返回影响数量，前端需 `confirm=true` 二次确认。
4. **连接串服务端校验**：Rust 侧 `validate_connection_string`，不信任前端输入。
5. **`_id` 类型兼容**：`to_bson_id` / `toMongoId` 分别处理 ObjectId（24hex）/ 数字 / 字符串。
6. **时间戳启发式**：`1e9<值<2e9` 视为 Unix 时间戳渲染/编辑。
7. **虚拟滚动**：大数据集只渲染可视行，避免 DOM 卡顿。
8. **金币统计周期**：以 **7:00 AM** 为"今日"分界；单周期快照只保留一条（覆盖更新），全局 ≤60 条。
9. **双轨后端**：`ipc.js`（Tauri）与 `preload.js`（Electron）都注入 `window.mongoAPI`，前端无需分支。若后续归档 Electron，可删除 `main.js`/`preload.js`/`server.js` 及 package.json 中对应脚本。

---

## 10. 已知限制

- 字段发现基于采样，不保证覆盖 100% 字段。
- 行内编辑的复杂嵌套结构需手动构造 JSON，表单仅处理简单类型。
- 虚拟滚动固定 `ROW_HEIGHT=32`，若行高变化会错位。
- Electron 路径依赖 `mongodb` Node 驱动，与 Tauri（Rust `mongodb` 3.2）驱动版本各自独立。