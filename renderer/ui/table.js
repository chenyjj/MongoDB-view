let virtualScrollInstance = null;
let lastClickIdx = null;
let _hlRow = null, _hlColIdx = -1;

function highlightRowCol(td) {
  clearHighlight();
  const tr = td.closest('tr');
  if (!tr) return;
  tr.classList.add('row-highlight');
  _hlRow = tr;
  const colIdx = td.cellIndex;
  if (colIdx <= 0) return;
  _hlColIdx = colIdx;
  const tbody = tr.closest('tbody');
  if (!tbody) return;
  tbody.querySelectorAll('tr').forEach(row => {
    if (row.children[colIdx]) row.children[colIdx].classList.add('col-highlight');
  });
}

function clearHighlight() {
  if (_hlRow) { _hlRow.classList.remove('row-highlight'); _hlRow = null; }
  if (_hlColIdx > 0) {
    const tbody = $('#table-body');
    if (tbody) tbody.querySelectorAll('td.col-highlight').forEach(td => td.classList.remove('col-highlight'));
    _hlColIdx = -1;
  }
}

function renderTable() {
  const c = conn();
  const thead = $('#table-head');
  const tbody = $('#table-body');
  const fields = getDisp(c);
  clearHighlight();
  if (!c || !fields.length) {
    thead.innerHTML = '';
    tbody.innerHTML = '<tr><td colspan="10" class="empty-hint">没有可显示的字段</td></tr>';
    if (virtualScrollInstance) { virtualScrollInstance.destroy(); virtualScrollInstance = null; }
    return;
  }
  let hh = '<tr><th class="row-num">#</th>';
  for (const f of fields) {
    hh += '<th data-field="' + escHtml(f) + '" draggable="true">' + escHtml(f) + '</th>';
  }
  hh += '<th style="width:50px;cursor:default;">操作</th></tr>';
  thead.innerHTML = hh;
  setupHeaderDrag(thead);
  if (!c.docs.length) {
    tbody.innerHTML = '<tr><td colspan="' + (fields.length + 2) + '" class="empty-hint">暂无数据</td></tr>';
    if (virtualScrollInstance) { virtualScrollInstance.destroy(); virtualScrollInstance = null; }
    return;
  }
  const skip = c.pageSize > 0 ? (c.currentPage - 1) * c.pageSize : 0;
  let bh = '';
  for (let i = 0; i < c.docs.length; i++) {
    const doc = c.docs[i];
    const rowNum = skip + i + 1;
    bh += '<tr>';
    bh += '<td class="row-num">' + rowNum + '</td>';
    for (const f of fields) {
      const val = getGoldValue(doc, f);
      const disp = formatCell(val);
      const rt = val == null ? '' : String(val);
      let cls = '';
      if (f === '_id') cls = ' cell-id';
      if (f === '今日收入') cls = ' cell-income';
      if (f === '上期快照') cls = ' cell-prev-snap';
      bh += '<td class="' + cls + '" data-field="' + escHtml(f) + '" data-id="' + escHtml(String(doc._id)) + '" title="' + escHtml(rt) + '">' + disp + '</td>';
    }
    bh += '<td class="cell-actions"><button class="btn-icon delete" data-id="' + escHtml(String(doc._id)) + '" title="删除">🗑</button></td></tr>';
  }
  tbody.innerHTML = bh;
  if (virtualScrollInstance) { virtualScrollInstance.destroy(); virtualScrollInstance = null; }
  updateCopyBtn(c);
}

async function queryData() {
  const c = conn();
  if (!c || !c.dbName || !c.collectionName) return;
  let proj = null;
  if (c.activeGroupId) {
    const g = c.groups.find(x => x.id === c.activeGroupId);
    if (g && g.fields.length) {
      proj = {};
      for (const f of g.fields) proj[f] = 1;
      proj._id = 1;
    }
  }
  const filter = {};
  const text = c.filterText.trim();
  if (text) {
    const vis = getVis(c);
    if (vis.length) {
      filter.$or = vis.map(f => ({ [f]: { $regex: text, $options: 'i' } }));
    }
  }
  const skip = (c.currentPage - 1) * c.pageSize;
  const [qr, cr] = await Promise.all([
    api.query(c.id, c.dbName, c.collectionName, filter, proj, skip, c.pageSize),
    api.count(c.id, c.dbName, c.collectionName, filter)
  ]);
  if (qr.success) c.docs = qr.docs;
  if (cr.success) c.totalCount = cr.count;
  renderTable();
  updatePage();
  updateSearchStats();
  $('#doc-count').textContent = c.totalCount + ' 条';
}

function updatePage() {
  const c = conn();
  if (!c) return;
  const tp = c.pageSize <= 0 ? 1 : Math.ceil(c.totalCount / c.pageSize) || 1;
  $('#page-info').textContent = c.pageSize <= 0 ? '全部 ' + c.totalCount + ' 条' : '第 ' + c.currentPage + ' 页 / 共 ' + tp + ' 页';
  $('#btn-prev').disabled = c.currentPage <= 1;
  $('#btn-next').disabled = c.currentPage >= tp;
  $('#page-input').value = c.currentPage;
  const pageInput = $('#page-input');
  const gotoBtn = $('#btn-goto');
  if (c.pageSize <= 0) {
    pageInput.disabled = true;
    gotoBtn.disabled = true;
  } else {
    pageInput.disabled = false;
    gotoBtn.disabled = false;
  }
}

function goPage(p) {
  const c = conn();
  if (!c) return;
  const tp = c.pageSize <= 0 ? 1 : Math.ceil(c.totalCount / c.pageSize) || 1;
  const n = parseInt(p, 10);
  if (isNaN(n) || n < 1 || n > tp) return;
  c.currentPage = n;
  queryData();
}

function startEdit(td) {
  if (td.classList.contains('editing')) return;
  const field = td.dataset.field;
  const id = td.dataset.id;
  if (field === '_id' || field === '今日收入' || field === '上期快照') return;
  const ov = td.textContent;
  const c = conn();
  let isTs = false;
  if (c) {
    const d = c.docs.find(x => String(x._id) === id);
    if (d) {
      const raw = getNested(d, field);
      isTs = typeof raw === 'number' && raw > 1000000000 && raw < 2000000000;
    }
  }
  td.classList.add('editing');
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.value = ov;
  td.textContent = '';
  td.appendChild(inp);
  inp.focus();
  inp.select();
  let esc = false;
  const save = async () => {
    if (esc) return;
    const nv = inp.value;
    td.classList.remove('editing');
    if (nv === ov) { td.innerHTML = escHtml(ov); return; }
    const c2 = conn();
    const data = {};
    let finalVal = nv;
    if (isTs && /^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}$/.test(nv)) {
      const [datePart, timePart] = nv.split(' ');
      const [y, m, d2] = datePart.split('-').map(Number);
      const [hh, mm] = timePart.split(':').map(Number);
      finalVal = Math.floor(new Date(y, m - 1, d2, hh, mm).getTime() / 1000);
    } else if (nv === 'null' || nv === '') finalVal = null;
    else if (nv === 'true') finalVal = true;
    else if (nv === 'false') finalVal = false;
    else if (/^-?\d+$/.test(nv)) finalVal = parseInt(nv);
    else if (/^-?\d+\.\d+$/.test(nv)) finalVal = parseFloat(nv);
    data[field] = finalVal;
    const r = await api.update(c2.id, c2.dbName, c2.collectionName, id, data);
    if (r.success) {
      const doc = c2.docs.find(d => String(d._id) === id);
      if (doc) doc[field] = finalVal;
      td.innerHTML = formatCell(finalVal);
      showToast('已更新', 'success');
    } else {
      showToast('更新失败: ' + r.error, 'error');
      td.innerHTML = escHtml(ov);
    }
  };
  inp.addEventListener('blur', save);
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') inp.blur();
    if (e.key === 'Escape') { esc = true; td.classList.remove('editing'); td.innerHTML = escHtml(ov); }
  });
}

function copySelCells() {
  const c = conn();
  if (!c || !Object.keys(c.selCells).length) return;
  let text = '';
  for (const key in c.selCells) {
    text += c.selCells[key] + '\t';
  }
  navigator.clipboard.writeText(text.trim()).then(() => {
    showToast('已复制', 'success');
  });
}

function initTable() {
  const tbody = $('#table-body');
  tbody.addEventListener('click', e => {
    const td = e.target.closest('td');
    if (!td) return;
    if (e.target.classList.contains('delete')) {
      const id = e.target.dataset.id;
      if (id && confirm('确认删除此文档？')) delDoc(id);
      return;
    }
    if (!td.classList.contains('cell-actions') && !td.classList.contains('row-num')) onCellClick(e, td);
  });
  tbody.addEventListener('dblclick', e => {
    const td = e.target.closest('td');
    if (td && !td.classList.contains('cell-actions') && !td.classList.contains('row-num')) startEdit(td);
  });
  $('#data-table').addEventListener('click', e => {
    const th = e.target.closest('#data-table th');
    if (th && th.dataset.field !== undefined) {
      const c = conn();
      if (!c) return;
      if (!c.selCells) c.selCells = {};
      clearAllSel(c);
      document.querySelectorAll('#data-table tbody td[data-field="' + th.dataset.field + '"]').forEach(td => {
        c.selCells[td.dataset.id + ':' + td.dataset.field] = td.textContent.trim();
        td.classList.add('selected');
      });
      updateCopyBtn(c);
      return;
    }
    if (e.target === $('#data-table') || e.target.tagName === 'TBODY') {
      const c = conn();
      if (c) clearAllSel(c);
    }
  });
  $('#btn-prev').addEventListener('click', () => { const c = conn(); if (c && c.currentPage > 1) goPage(c.currentPage - 1); });
  $('#btn-next').addEventListener('click', () => { const c = conn(); if (c) goPage(c.currentPage + 1); });
  $('#page-input').addEventListener('keydown', e => { if (e.key === 'Enter') goPage(e.target.value); });
  $('#btn-goto').addEventListener('click', () => goPage($('#page-input').value));
  $('#btn-copy-selected').addEventListener('click', copySelCells);
  $('#page-size-select').addEventListener('change', e => {
    const c = conn();
    if (!c) return;
    const val = parseInt(e.target.value, 10);
    c.pageSize = val || 0;
    c.currentPage = 1;
    queryData();
  });
}

let _dragField = null;

function setupHeaderDrag(thead) {
  thead.querySelectorAll('th[draggable]').forEach(th => {
    th.addEventListener('dragstart', e => {
      _dragField = th.dataset.field;
      th.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', th.dataset.field);
    });
    th.addEventListener('dragend', () => {
      _dragField = null;
      th.classList.remove('dragging');
      thead.querySelectorAll('th').forEach(h => h.classList.remove('drag-over'));
    });
    th.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });
    th.addEventListener('dragenter', e => {
      e.preventDefault();
      if (th.dataset.field !== _dragField) th.classList.add('drag-over');
    });
    th.addEventListener('dragleave', () => th.classList.remove('drag-over'));
    th.addEventListener('drop', e => {
      e.preventDefault();
      th.classList.remove('drag-over');
      const srcField = e.dataTransfer.getData('text/plain');
      const dstField = th.dataset.field;
      if (!srcField || srcField === dstField) return;
      const c = conn();
      if (!c) return;
      // 更新 fieldOrder
      if (!c.fieldOrder || !c.fieldOrder.length) {
        c.fieldOrder = [...c.fields];
      }
      const si = c.fieldOrder.indexOf(srcField);
      const di = c.fieldOrder.indexOf(dstField);
      if (si < 0 || di < 0) return;
      c.fieldOrder.splice(si, 1);
      c.fieldOrder.splice(di, 0, srcField);
      saveLoc(c);
      renderTable();
    });
  });
}

function getGoldValue(doc, field) {
  const cfg = getGoldCfg();
  if (field === '今日收入') {
    const raw = getNested(doc, cfg.fieldId);
    const gv = typeof raw === 'number' ? raw : 0;
    return calcTodayInc(cfg.fieldId, doc._id, gv);
  }
  if (field === '上期快照') {
    return calcPrevSnap(doc);
  }
  return getNested(doc, field);
}

function renderRow(doc, fields, index) {
  const tr = document.createElement('tr');
  for (const f of fields) {
    const val = getGoldValue(doc, f);
    const disp = formatCell(val);
    const rt = val == null ? '' : String(val);
    let cls = '';
    if (f === '_id') cls = ' cell-id';
    if (f === '今日收入') cls = ' cell-income';
    if (f === '上期快照') cls = ' cell-prev-snap';
    const td = document.createElement('td');
    td.className = cls;
    td.dataset.field = f;
    td.dataset.id = String(doc._id);
    td.title = rt;
    td.innerHTML = disp;
    tr.appendChild(td);
  }
  const actTd = document.createElement('td');
  actTd.className = 'cell-actions';
  actTd.innerHTML = '<button class="btn-icon delete" data-id="' + escHtml(String(doc._id)) + '" title="删除">🗑</button>';
  tr.appendChild(actTd);
  return tr;
}

function renderRowHTML(doc, fields, index) {
  let h = '<tr>';
  for (const f of fields) {
    const val = getGoldValue(doc, f);
    const disp = formatCell(val);
    const rt = val == null ? '' : String(val);
    let cls = '';
    if (f === '_id') cls = ' cell-id';
    if (f === '今日收入') cls = ' cell-income';
    if (f === '上期快照') cls = ' cell-prev-snap';
    h += '<td class="' + cls + '" data-field="' + escHtml(f) + '" data-id="' + escHtml(String(doc._id)) + '" title="' + escHtml(rt) + '">' + disp + '</td>';
  }
  h += '<td class="cell-actions"><button class="btn-icon delete" data-id="' + escHtml(String(doc._id)) + '" title="删除">🗑</button></td></tr>';
  return h;
}

function renderNormalTable(c, fields) {
  const tbody = $('#table-body');
  let bh = '';
  for (const doc of c.docs) {
    bh += renderRowHTML(doc, fields, 0);
  }
  tbody.innerHTML = bh;
  if (virtualScrollInstance) { virtualScrollInstance.destroy(); virtualScrollInstance = null; }
}

function renderWithVirtualScroll(c, fields) {
  const tbody = $('#table-body');
  tbody.innerHTML = '';
  if (!virtualScrollInstance) {
    const viewport = document.createElement('div');
    viewport.className = 'virtual-viewport';
    tbody.appendChild(viewport);
    virtualScrollInstance = new VirtualScroll(tbody, viewport, (doc, flds, idx) => renderRow(doc, flds, idx));
  }
  virtualScrollInstance.setData(c.docs, fields);
}

function onCellClick(e, td) {
  const c = conn();
  if (!c) return;
  const key = td.dataset.id + ':' + td.dataset.field;
  if (e.ctrlKey || e.metaKey) {
    if (c.selCells[key]) {
      delete c.selCells[key];
      td.classList.remove('selected');
    } else {
      c.selCells[key] = td.textContent;
      td.classList.add('selected');
    }
  } else if (e.shiftKey) {
    const allTds = Array.from($('#table-body').querySelectorAll('td[data-field]'));
    const curIdx = allTds.indexOf(td);
    if (lastClickIdx !== null && lastClickIdx !== curIdx) {
      const start = Math.min(lastClickIdx, curIdx);
      const end = Math.max(lastClickIdx, curIdx);
      clearAllSel(c);
      for (let i = start; i <= end; i++) {
        const t = allTds[i];
        const k = t.dataset.id + ':' + t.dataset.field;
        c.selCells[k] = t.textContent;
        t.classList.add('selected');
      }
    }
  } else {
    clearAllSel(c);
    c.selCells[key] = td.textContent;
    td.classList.add('selected');
    lastClickIdx = Array.from($('#table-body').querySelectorAll('td[data-field]')).indexOf(td);
  }
  highlightRowCol(td);
  updateCopyBtn(c);
}

function clearAllSel(c) {
  c.selCells = {};
  const sel = $('#table-body').querySelectorAll('.selected');
  for (const el of sel) el.classList.remove('selected');
  clearHighlight();
}

function updateCopyBtn(c) {
  if (!c || !c.selCells) return;
  const n = Object.keys(c.selCells).length;
  const btn = $('#btn-copy-selected');
  if (btn) {
    if (n > 0) {
      btn.textContent = '📋 复制选中 (' + n + ')';
      btn.style.display = '';
    } else {
      btn.style.display = 'none';
    }
  }
}

async function delDoc(id) {
  const c = conn();
  if (!c) return;
  const r = await api.del(c.id, c.dbName, c.collectionName, id);
  if (r.success) {
    showToast('已删除', 'success');
    queryData();
  } else {
    showToast('删除失败: ' + r.error, 'error');
  }
}

async function insertDoc() {
  const c = conn();
  if (!c) return;
  const r = await api.insert(c.id, c.dbName, c.collectionName, {});
  if (r.success) {
    showToast('已插入', 'success');
    queryData();
  } else {
    showToast('插入失败: ' + r.error, 'error');
  }
}

function updateSearchStats() {
  const c = conn();
  if (!c || !c.collectionName) {
    $('#stats-search-row').style.display = 'none';
    return;
  }
  const cfg = getGoldCfg();
  if (!cfg.fieldId) {
    $('#stats-search-row').style.display = 'none';
    return;
  }
  const text = (c.filterText || '').trim();
  if (!text) {
    $('#stats-search-row').style.display = 'none';
    return;
  }
  $('#stats-search-row').style.display = '';
  const filter = {};
  const vis = getVis(c);
  if (vis.length) filter.$or = vis.map(f => ({ [f]: { $regex: text, $options: 'i' } }));
  api.listFieldValues(c.id, c.dbName, c.collectionName, cfg.fieldId, filter).then(r => {
    if (!r.success) return;
    let total = 0, tn = 0;
    for (const d of r.docs) {
      if (typeof d.val === 'number') total += d.val;
      tn += calcTodayInc(cfg.fieldId, d._id, d.val);
    }
    $('#stats-search-total').textContent = total.toLocaleString();
    $('#stats-search-new').textContent = tn.toLocaleString();
    const price = parseFloat(cfg.goldPrice) || 500;
    const val = price > 0 ? total / price : 0;
    $('#stats-search-value').textContent = val.toFixed(2);
  });
}
