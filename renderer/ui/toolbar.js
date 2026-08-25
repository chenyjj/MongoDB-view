function updateTool() {
  const c = conn();
  const h = !!c;
  $('#db-select').disabled = !h;
  $('#btn-add-group').disabled = !h;
  $('#btn-import-groups').disabled = !h;
  $('#btn-refresh').disabled = !h;
  $('#btn-add-doc').disabled = !(h && c && c.collectionName);
}

function clearUI() {
  $('#db-select').innerHTML = '<option value="">-- 选择数据库 --</option>';
  $('#db-select').disabled = true;
  $('#collection-select').innerHTML = '<option value="">-- 选择集合 --</option>';
  $('#collection-select').disabled = true;
  $('#fields-list').innerHTML = '<div class="empty-hint">请先选择集合</div>';
  $('#groups-tree').innerHTML = '<div class="empty-hint">点击 + 创建分组</div>';
  $('#field-count').textContent = '0';
  $('#doc-count').textContent = '0 条';
  $('#current-group-label').textContent = '全部字段';
  $('#btn-clear-group').style.display = 'none';
  $('#filter-bar').style.display = 'none';
  $('#filter-input').value = '';
  $('#table-head').innerHTML = '';
  $('#table-body').innerHTML = '<tr><td colspan="10" class="empty-hint">请选择集合并查询数据</td></tr>';
  $('#page-info').textContent = '第 1 页';
  $('#btn-prev').disabled = true;
  $('#btn-next').disabled = true;
  $('#btn-add-doc').disabled = true;
}

function actConn(id) {
  state.activeConnId = id;
  const c = conn();
  renderTabs();
  if (!c) {
    clearUI();
    return;
  }
  $('#db-select').value = c.dbName;
  $('#collection-select').value = c.collectionName;
  $('#filter-input').value = c.filterText;
  $('#filter-bar').style.display = c.collectionName ? '' : 'none';
  if (c.activeGroupId) {
    const g = c.groups.find(x => x.id === c.activeGroupId);
    $('#current-group-label').textContent = g ? g.name : '全部字段';
    $('#btn-clear-group').style.display = g ? '' : 'none';
  } else {
    $('#current-group-label').textContent = '全部字段';
    $('#btn-clear-group').style.display = 'none';
  }
  renderFields();
  renderGroups();
  if (c.docs.length > 0 || c.collectionName) {
    renderTable();
    $('#doc-count').textContent = c.totalCount + ' 条';
  }
  updateTool();
}

async function connect() {
  const url = $('#connection-input').value.trim();
  if (!url || url === 'mongodb://') {
    showToast('请输入连接字符串', 'error');
    return;
  }
  $('#btn-connect').disabled = true;
  $('#btn-connect').textContent = '连接中...';
  try {
    const result = await api.connect(url);
    if (result.success) {
      addCons(url);
      const c = mkState(result.connectionId, url);
      state.connections[result.connectionId] = c;
      state.activeConnId = result.connectionId;
      $('#connection-input').value = 'mongodb://';
      renderTabs();
      showToast('连接成功: ' + c.label, 'success');
      startHealthCheck();
      saveLastConn(url);
      await loadDBs();
    } else {
      showToast('连接失败: ' + result.error, 'error');
    }
  } catch (err) {
    showToast('连接失败: ' + err.message, 'error');
  }
  $('#btn-connect').disabled = false;
  $('#btn-connect').textContent = '连接';
}

async function disConn(id) {
  stopHealthCheck();
  const c = state.connections[id];
  if (!c) return;
  await api.disconnect(id);
  delete state.connections[id];
  if (state.activeConnId === id) {
    const r = Object.keys(state.connections);
    state.activeConnId = r.length ? r[r.length - 1] : null;
  }
  renderTabs();
  actConn(state.activeConnId);
  if (!state.activeConnId) {
    $('#connection-input').disabled = false;
    $('#dropdown-arrow').style.pointerEvents = '';
    $('#dropdown-arrow').style.opacity = '1';
    clearUI();
  }
}

function renderConnMenu() {
  const menu = $('#connection-menu');
  const list = loadCons();
  if (!list.length) {
    menu.innerHTML = '<div class="connection-menu-empty">暂无历史记录</div>';
    return;
  }
  let h = '';
  for (const u of list) {
    h += '<div class="connection-menu-item" data-url="' + escHtml(u) + '">'
      + '<span class="menu-url" title="' + escHtml(u) + '">' + escHtml(u) + '</span>'
      + '<span class="menu-delete" data-url="' + escHtml(u) + '" title="删除此地址">×</span></div>';
  }
  menu.innerHTML = h;
  menu.querySelectorAll('.connection-menu-item').forEach(item => {
    item.addEventListener('click', e => {
      if (e.target.classList.contains('menu-delete')) return;
      $('#connection-input').value = item.dataset.url;
      toggleConnMenu(false);
    });
  });
  menu.querySelectorAll('.menu-delete').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      rmCons(btn.dataset.url);
      renderConnMenu();
      if (!loadCons().length) toggleConnMenu(false);
    });
  });
}

function toggleConnMenu(show) {
  const m = $('#connection-menu');
  if (show === undefined) show = m.style.display === 'none';
  m.style.display = show ? '' : 'none';
  if (show) renderConnMenu();
}

async function loadDBs() {
  const c = conn();
  if (!c) return;
  const r = await api.listDatabases(c.id);
  const sel = $('#db-select');
  sel.innerHTML = '<option value="">-- 选择数据库 --</option>';
  if (r.success && r.databases.length) {
    for (const db of r.databases) {
      const o = document.createElement('option');
      o.value = db;
      o.textContent = db;
      sel.appendChild(o);
    }
    sel.disabled = false;
    if (r.databases.length === 1) {
      sel.value = r.databases[0];
      await loadCols();
    }
  }
  updateTool();
}

async function loadCols() {
  const c = conn();
  if (!c) return;
  const db = $('#db-select').value;
  if (!db) {
    $('#collection-select').innerHTML = '<option value="">-- 选择集合 --</option>';
    $('#collection-select').disabled = true;
    c.dbName = '';
    return;
  }
  c.dbName = db;
  const r = await api.listCollections(c.id, db);
  const sel = $('#collection-select');
  sel.innerHTML = '<option value="">-- 选择集合 --</option>';
  if (r.success && r.collections.length) {
    for (const col of r.collections) {
      const o = document.createElement('option');
      o.value = col;
      o.textContent = col;
      sel.appendChild(o);
    }
    sel.disabled = false;
    if (r.collections.length === 1) {
      sel.value = r.collections[0];
      await loadColl();
    }
  }
  updateTool();
}

async function loadColl() {
  const c = conn();
  if (!c) return;
  const cn = $('#collection-select').value;
  if (!cn) {
    c.collectionName = '';
    c.fields = [];
    c.hiddenFields = [];
    c.fieldOrder = [];
    c.docs = [];
    renderFields();
    renderGroups();
    renderTable();
    $('#stats-bar').style.display = 'none';
    return;
  }
  c.collectionName = cn;
  c.currentPage = 1;
  c.activeGroupId = null;
  c.filterText = '';
  $('#current-group-label').textContent = '全部字段';
  $('#btn-clear-group').style.display = 'none';
  $('#filter-input').value = '';
  $('#filter-bar').style.display = '';
  const fr = await api.getFields(c.id, c.dbName, cn);
  if (fr.success) {
    c.fields = fr.fields || [];
    const cfg = getGoldCfg();
    if (cfg.fieldId) {
      if (!c.fields.includes('今日收入')) c.fields.push('今日收入');
      if (!c.fields.includes('上期快照')) c.fields.push('上期快照');
    }
  }
  loadLoc(c);
  renderFields();
  renderGroups();
  await updateGold();
  await queryData();
  updateTool();
  initStats();
  if (window.__pdv) {
    const { fid, snaps } = window.__pdv;
    saveDocVals(fid, snaps);
    delete window.__pdv;
  }
}

function initToolbar() {
  setTabActions(actConn, disConn);
  $('#btn-connect').addEventListener('click', connect);
  $('#db-select').addEventListener('change', loadCols);
  $('#collection-select').addEventListener('change', loadColl);
  $('#filter-input').addEventListener('input', () => {
    const c = conn();
    if (!c) return;
    c.filterText = $('#filter-input').value;
    c.currentPage = 1;
    queryData();
  });
  $('#btn-clear-filter').addEventListener('click', () => {
    const c = conn();
    if (!c) return;
    c.filterText = '';
    $('#filter-input').value = '';
    c.currentPage = 1;
    queryData();
  });
  $('#btn-refresh').addEventListener('click', async () => {
    const c = conn();
    if (c && c.dbName && c.collectionName) {
      const fr = await api.getFields(c.id, c.dbName, c.collectionName, true);
      if (fr.success) {
        c.fields = fr.fields || [];
        const cfg = getGoldCfg();
        if (cfg.fieldId) {
          if (!c.fields.includes('今日收入')) c.fields.push('今日收入');
          if (!c.fields.includes('上期快照')) c.fields.push('上期快照');
        }
      }
      renderFields();
      renderGroups();
    }
    await updateGold();
    queryData();
    if (window.__pdv) {
      const { fid, snaps } = window.__pdv;
      saveDocVals(fid, snaps);
      delete window.__pdv;
    }
  });
  $('#btn-add-doc').addEventListener('click', () => {
    const c = conn();
    if (!c) return;
    showModal('新增文档', () => {
      const f = c.fields.filter(x => x !== '_id' && x !== '今日收入' && x !== '上期快照');
      if (!f.length) return '<p style="color:var(--text-muted);">没有可用的字段</p>';
      return f.map(x => '<div class="form-group"><label class="form-label">' + escHtml(x) + '</label><input type="text" class="form-input insert-field" data-field="' + escHtml(x) + '" placeholder="输入 ' + escHtml(x) + ' 的值"></div>').join('');
    }, () => {
      $('#modal-footer').innerHTML = '<button class="btn btn-secondary" id="modal-cancel-btn">取消</button><button class="btn btn-primary" id="modal-confirm-btn">插入</button>';
      $('#modal-cancel-btn').addEventListener('click', hideModal);
      $('#modal-confirm-btn').addEventListener('click', async () => {
        const cc = conn();
        const doc = {};
        const inputs = document.querySelectorAll('.insert-field');
        let has = false;
        inputs.forEach(inp => {
          const v = inp.value.trim();
          if (v !== '') has = true;
          if (v === '') doc[inp.dataset.field] = null;
          else if (v === 'true') doc[inp.dataset.field] = true;
          else if (v === 'false') doc[inp.dataset.field] = false;
          else if (/^-?\d+$/.test(v)) doc[inp.dataset.field] = parseInt(v);
          else if (/^-?\d+\.\d+$/.test(v)) doc[inp.dataset.field] = parseFloat(v);
          else doc[inp.dataset.field] = v;
        });
        if (!has) {
          showToast('请至少填写一个字段', 'error');
          return;
        }
        const r = await api.insert(cc.id, cc.dbName, cc.collectionName, doc);
        if (r.success) {
          showToast('插入成功', 'success');
          hideModal();
          await queryData();
        } else {
          showToast('插入失败: ' + r.error, 'error');
        }
      });
    });
  });
  $('#connection-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') connect();
  });
  $('#connection-input').addEventListener('input', () => {
    const inp = $('#connection-input');
    if (!inp.value.startsWith('mongodb://')) {
      const pos = inp.selectionStart;
      inp.value = 'mongodb://' + inp.value.replace(/^mongodb:\/*/i, '');
      inp.setSelectionRange(Math.max(pos, 8), Math.max(pos, 8));
    }
  });
  $('#connection-input').addEventListener('focus', () => {
    if (loadCons().length > 0) toggleConnMenu(true);
  });
  $('#dropdown-arrow').addEventListener('click', e => {
    e.stopPropagation();
    toggleConnMenu();
  });
  document.addEventListener('click', e => {
    if (!$('#connection-dropdown').contains(e.target)) toggleConnMenu(false);
  });
}




// === 连接健康检查 ===
let _pingInterval = null;

function startHealthCheck() {
  stopHealthCheck();
  _pingInterval = setInterval(async () => {
    const c = conn();
    if (!c || !c.id) return;
    try {
      await api.ping(c.id);
    } catch {
      showToast('连接已断开，请重新连接', 'error');
      stopHealthCheck();
    }
  }, 30000);
}

function stopHealthCheck() {
  if (_pingInterval) {
    clearInterval(_pingInterval);
    _pingInterval = null;
  }
}
