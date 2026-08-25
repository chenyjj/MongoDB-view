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
