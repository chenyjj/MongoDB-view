const state = {
  activeConnId: null,
  connections: {}
};

function conn() {
  return state.connections[state.activeConnId] || null;
}

function mkState(id, url) {
  return {
    id,
    url,
    label: makeLabel(url),
    dbName: '',
    collectionName: '',
    fields: [],
    hiddenFields: [],
    fieldOrder: [],
    showHidden: false,
    docs: [],
    currentPage: 1,
    pageSize: 50,
    totalCount: 0,
    groups: [],
    activeGroupId: null,
    filterText: '',
    selCells: {}
  };
}

function loadCons() {
  try {
    const raw = localStorage.getItem('mongo-view-connections');
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveCons(list) {
  localStorage.setItem('mongo-view-connections', JSON.stringify(list));
}

function addCons(url) {
  const list = loadCons().filter(u => u !== url);
  list.unshift(url);
  if (list.length > 20) list.length = 20;
  saveCons(list);
}

function rmCons(url) {
  saveCons(loadCons().filter(u => u !== url));
}

function saveLoc(c) {
  const data = {
    groups: c.groups,
    hiddenFields: c.hiddenFields,
    fieldOrder: c.fieldOrder
  };
  localStorage.setItem(sKey(c, 'loc'), JSON.stringify(data));
}

function loadLoc(c) {
  try {
    const raw = localStorage.getItem(sKey(c, 'loc'));
    if (raw) {
      const data = JSON.parse(raw);
      c.groups = data.groups || [];
      c.hiddenFields = data.hiddenFields || [];
      c.fieldOrder = data.fieldOrder || [];
    } else {
      c.groups = [];
      c.hiddenFields = [];
      c.fieldOrder = [];
    }
  } catch {
    c.groups = [];
    c.hiddenFields = [];
    c.fieldOrder = [];
  }
}

function saveLastConn(url) {
  localStorage.setItem('mongo-view-last-connection', url || '');
}

function loadLastConn() {
  return localStorage.getItem('mongo-view-last-connection') || '';
}

function getVis(c) {
  let fields = [...c.fields];
  if (!c.showHidden) {
    fields = fields.filter(f => !c.hiddenFields.includes(f));
  }
  if (c.fieldOrder && c.fieldOrder.length) {
    const order = c.fieldOrder;
    fields.sort((a, b) => {
      const ai = order.indexOf(a);
      const bi = order.indexOf(b);
      return (ai === -1 ? 9999 : ai) - (bi === -1 ? 9999 : bi);
    });
  }
  return fields;
}

function getDisp(c) {
  const vis = getVis(c);
  if (!c.activeGroupId) return vis;
  const group = c.groups.find(g => g.id === c.activeGroupId);
  if (!group || !group.fields) return vis;
  return group.fields.filter(f => vis.includes(f));
}



// === 共享的操作函数（fields.js 和 groups.js 共用，避免重复）===

async function toggleHideField(f) {
  const c = conn();
  if (!c) return;
  if (c.hiddenFields.includes(f)) c.hiddenFields = c.hiddenFields.filter(x => x !== f);
  else c.hiddenFields.push(f);
  saveLoc(c);
  renderFields();
  renderGroups();
  renderTable();
}

// === 文件持久化：把 localStorage 快照镜像到磁盘，消除“清缓存/换构建就丢数据”的问题 ===

let _persistTimer = null;

function _hasLocalData() {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.indexOf('mongo-view-') === 0) return true;
  }
  return false;
}

function _schedulePersist() {
  if (!window.mongoAPI || typeof window.mongoAPI.fsSaveData !== 'function') return;
  if (_persistTimer) return;
  _persistTimer = setTimeout(function () {
    _persistTimer = null;
    const keys = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf('mongo-view-') === 0) keys[k] = localStorage.getItem(k);
    }
    window.mongoAPI.fsSaveData(JSON.stringify({ keys: keys })).catch(function () {});
  }, 300);
}

function _hookStoragePersist() {
  const proto = localStorage.constructor.prototype;
  const oSet = proto.setItem;
  const oRemove = proto.removeItem;
  const oClear = proto.clear;
  proto.setItem = function (k, v) {
    oSet.call(this, k, v);
    if (String(k).indexOf('mongo-view-') === 0) _schedulePersist();
  };
  proto.removeItem = function (k) {
    oRemove.call(this, k);
    if (String(k).indexOf('mongo-view-') === 0) _schedulePersist();
  };
  proto.clear = function () {
    oClear.call(this);
    _schedulePersist();
  };
}

function _mergeLegacyGroups(prev, incoming) {
  const out = Array.isArray(prev) ? prev.slice() : [];
  const names = new Set(out.map(g => g.name));
  for (const g of incoming) {
    if (!names.has(g.name)) {
      out.push(g);
      names.add(g.name);
    }
  }
  return out;
}

// 旧版 Electron 的 data.json 迁移：转换分组/连接/金币配置并写入 localStorage（随后持久化到文件）
function _migrateLegacy(legacy) {
  if (!legacy || typeof legacy !== 'object') return false;
  let changed = false;

  if (Array.isArray(legacy.Connections) && legacy.Connections.length) {
    const existing = loadCons();
    for (const u of legacy.Connections) {
      if (!existing.includes(u)) {
        existing.unshift(u);
        changed = true;
      }
    }
    if (changed) saveCons(existing);
  }
  if (legacy.LastConnection) {
    saveLastConn(legacy.LastConnection);
    changed = true;
  }

  // 旧键格式 “连接ID|db|collection”，当前键为 url:db:collection；仅当连接唯一可确定归属，多连接时跳过分组迁移以免错挂
  const urls = Array.isArray(legacy.Connections) ? legacy.Connections.slice() : [];
  if (urls.length === 1 && legacy.LocalData && typeof legacy.LocalData === 'object') {
    const url = urls[0];
    for (const lkey of Object.keys(legacy.LocalData)) {
      const parts = lkey.split('|');
      if (parts.length < 3) continue;
      const db = parts[parts.length - 2];
      const coll = parts[parts.length - 1];
      const data = legacy.LocalData[lkey];
      const groups = Array.isArray(data.Groups)
        ? data.Groups.map(function (g) {
            return {
              id: g.Id || genId(),
              name: g.Name,
              collapsed: !!g.Collapsed,
              fields: Array.isArray(g.Fields) ? g.Fields.slice() : []
            };
          })
        : [];
      const key = 'mongo-view-loc:' + url + ':' + db + ':' + coll;
      let prev = {};
      try { prev = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) {}
      const merged = {
        groups: _mergeLegacyGroups(prev.groups, groups),
        hiddenFields: Array.isArray(data.HiddenFields) ? data.HiddenFields.slice() : (prev.hiddenFields || []),
        fieldOrder: Array.isArray(data.FieldOrder) ? data.FieldOrder.slice() : []
      };
      localStorage.setItem(key, JSON.stringify(merged));
      changed = true;
    }
  }

  // 金币统计配置（仅以 URL 为键的条目可安全迁移）
  if (legacy.GoldConfigs && typeof legacy.GoldConfigs === 'object') {
    for (const gk of Object.keys(legacy.GoldConfigs)) {
      if (gk.indexOf('mongodb://') !== 0) continue;
      const g = legacy.GoldConfigs[gk] || {};
      localStorage.setItem('mongo-view-gold-cfg:' + gk, JSON.stringify({
        fieldId: g.FieldId || '',
        goldPrice: (typeof g.GoldPrice === 'number' && g.GoldPrice) ? g.GoldPrice : 500
      }));
      changed = true;
    }
  }
  return changed;
}

// 启动引导：先加载磁盘快照恢复到 localStorage；无快照时迁移旧版 data.json；最后接管写入以实时镜像到文件
async function initPersistence() {
  try {
    const alive = window.mongoAPI && typeof window.mongoAPI.fsLoadData === 'function';
    let hadFile = false;
    if (alive) {
      const raw = await window.mongoAPI.fsLoadData();
      if (raw) {
        try {
          const data = JSON.parse(raw);
          if (data && data.keys) {
            for (const k of Object.keys(data.keys)) {
              localStorage.setItem(k, data.keys[k]);
            }
            hadFile = true;
          }
        } catch (e) {}
      }
      if (!hadFile && typeof window.mongoAPI.fsLoadLegacy === 'function') {
        const legacyRaw = await window.mongoAPI.fsLoadLegacy();
        if (legacyRaw) {
          try { _migrateLegacy(JSON.parse(legacyRaw)); } catch (e) {}
        }
      }
    }
    _hookStoragePersist();
    if (alive && !hadFile && _hasLocalData()) _schedulePersist();
  } catch (e) {}
}

async function delFieldDB(f) {
  const c = conn();
  if (!c) return;
  try {
    const r = await api.deleteField(c.id, c.dbName, c.collectionName, f, true);
    if (r.success) {
      showToast('字段 \"' + f + '\" 已删除（影响 ' + r.modifiedCount + ' 条文档）', 'success');
      c.fields = c.fields.filter(x => x !== f);
      c.hiddenFields = c.hiddenFields.filter(x => x !== f);
      for (const g of c.groups) g.fields = g.fields.filter(x => x !== f);
      saveLoc(c);
      renderFields();
      renderGroups();
      queryData();
    } else {
      showToast('删除失败: ' + r.error, 'error');
    }
  } catch (e) {
    showToast('删除失败: ' + e.message, 'error');
  }
}
