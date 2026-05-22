const state={activeConnId:null,connections:{}};
function $(s){return document.querySelector(s)}
function $$(s){return document.querySelectorAll(s)}
function conn(){return state.activeConnId?state.connections[state.activeConnId]:null}
function showToast(m,t){let x=$('.toast');if(x)x.remove();x=document.createElement('div');x.className='toast toast-'+t;x.textContent=m;document.body.appendChild(x);setTimeout(()=>x.remove(),2500)}
function genId(){return Date.now().toString(36)+Math.random().toString(36).slice(2,8)}
function makeLabel(u){let m;if(/localhost|127\.0\.0\.1/i.test(u))return '\u672c\u673a';if(m=u.match(/@([^:/]+)/)){return /^\d+\.\d+\.\d+\.\d+$/.test(m[1])?'IP_'+m[1].split('.').pop():m[1]}if(m=u.match(/\/\/([^:/]+)/)){if(m[1]==='localhost'||m[1]==='127.0.0.1')return '\u672c\u673a';return /^\d+\.\d+\.\d+\.\d+$/.test(m[1])?'IP_'+m[1].split('.').pop():m[1]}return '\u8fde\u63a5'}
function sKey(c,s){return 'mongo-view-'+s+':'+c.url+':'+c.dbName+':'+c.collectionName}
function loadCons(){try{return JSON.parse(localStorage.getItem('mongo-view-connections')||'[]')}catch(e){return[]}}
function saveCons(l){try{localStorage.setItem('mongo-view-connections',JSON.stringify(l))}catch(e){}}
function addCons(u){let l=loadCons().filter(x=>x!==u);l.unshift(u);if(l.length>20)l.length=20;saveCons(l)}
function rmCons(u){saveCons(loadCons().filter(x=>x!==u))}
function saveLoc(c){if(!c.dbName||!c.collectionName)return;try{localStorage.setItem(sKey(c,'groups'),JSON.stringify(c.groups));localStorage.setItem(sKey(c,'hidden'),JSON.stringify(c.hiddenFields));localStorage.setItem(sKey(c,'order'),JSON.stringify(c.fieldOrder))}catch(e){}}
function loadLoc(c){if(!c.dbName||!c.collectionName)return;try{let g=localStorage.getItem(sKey(c,'groups'));c.groups=g?JSON.parse(g):[];let h=localStorage.getItem(sKey(c,'hidden'));c.hiddenFields=h?JSON.parse(h):[];let o=localStorage.getItem(sKey(c,'order'));c.fieldOrder=o?JSON.parse(o):[]}catch(e){c.groups=[];c.hiddenFields=[];c.fieldOrder=[]}}
function mkState(id,url){return{id,url,label:makeLabel(url),dbName:'',collectionName:'',fields:[],hiddenFields:[],fieldOrder:[],showHidden:false,docs:[],currentPage:1,pageSize:50,totalCount:0,groups:[],activeGroupId:null,filterText:''}}
function escHtml(s){let m={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};return String(s).replace(/[&<>"']/g,c=>m[c])}
function getNested(o,p){if(!p.includes('.'))return o[p];return p.split('.').reduce((a,k)=>a==null?void 0:a[k],o)}
function actConn(id){state.activeConnId=id;let c=conn();renderTabs();if(!c){clearUI();return}
$('#db-select').value=c.dbName;$('#collection-select').value=c.collectionName;$('#filter-input').value=c.filterText;$('#filter-bar').style.display=c.collectionName?'':'none'
if(c.activeGroupId){let g=c.groups.find(x=>x.id===c.activeGroupId);$('#current-group-label').textContent=g?g.name:'\u5168\u90e8\u5b57\u6bb5';$('#btn-clear-group').style.display=g?'':'none'}
else{$('#current-group-label').textContent='\u5168\u90e8\u5b57\u6bb5';$('#btn-clear-group').style.display='none'}
renderFields();renderGroups();if(c.docs.length>0||c.collectionName){renderTable();updatePage();$('#doc-count').textContent=c.totalCount+' \u6761'}
updateTool()}
function updateTool(){let c=conn(),h=!!c;$('#db-select').disabled=!h;$('#btn-add-group').disabled=!h;$('#btn-refresh').disabled=!h;$('#btn-add-doc').disabled=!(h&&c&&c.collectionName)}
function clearUI(){$('#db-select').innerHTML='<option value="">-- \u9009\u62e9\u6570\u636e\u5e93 --</option>';$('#db-select').disabled=true;$('#collection-select').innerHTML='<option value="">-- \u9009\u62e9\u96c6\u5408 --</option>';$('#collection-select').disabled=true;$('#fields-list').innerHTML='<div class="empty-hint">\u8bf7\u5148\u9009\u62e9\u96c6\u5408</div>';$('#groups-tree').innerHTML='<div class="empty-hint">\u70b9\u51fb + \u521b\u5efa\u5206\u7ec4</div>';$('#field-count').textContent='0';$('#doc-count').textContent='0 \u6761';$('#current-group-label').textContent='\u5168\u90e8\u5b57\u6bb5';$('#btn-clear-group').style.display='none';$('#filter-bar').style.display='none';$('#filter-input').value='';$('#table-head').innerHTML='';$('#table-body').innerHTML='<tr><td colspan="10" class="empty-hint">\u8bf7\u9009\u62e9\u96c6\u5408\u5e76\u67e5\u8be2\u6570\u636e</td></tr>';$('#page-info').textContent='\u7b2c 1 \u9875';$('#btn-prev').disabled=true;$('#btn-next').disabled=true;$('#btn-add-doc').disabled=true}
function renderTabs(){let ct=$('#connection-tabs'),tb=$('#tabs-bar'),cs=Object.values(state.connections);if(!cs.length){tb.style.display='none';return}
tb.style.display='';let h='';for(let c of cs){let a=c.id===state.activeConnId?' active':'';h+='<div class="connection-tab'+a+'" data-conn-id="'+c.id+'"><span class="tab-label">'+escHtml(c.label)+'</span><span class="tab-url" title="'+escHtml(c.url)+'">'+escHtml(c.url)+'</span><span class="tab-close" data-conn-id="'+c.id+'">\u00d7</span></div>'}
ct.innerHTML=h;ct.querySelectorAll('.connection-tab').forEach(t=>t.addEventListener('click',e=>{if(!e.target.classList.contains('tab-close'))actConn(t.dataset.connId)}));ct.querySelectorAll('.tab-close').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();disConn(b.dataset.connId)}))}
function renderFields(){let c=conn(),ct=$('#fields-list');if(!c||!c.fields.length){ct.innerHTML='<div class="empty-hint">\u8bf7\u5148\u9009\u62e9\u96c6\u5408</div>';$('#field-count').textContent='0';return}
let vis=c.fields.filter(f=>!c.hiddenFields.includes(f)).length;$('#field-count').textContent=vis+(c.hiddenFields.length?'/'+c.fields.length:'')
let h='';for(let f of c.fields){let hid=c.hiddenFields.includes(f);if(hid&&!c.showHidden)continue;let ing=c.activeGroupId?(c.groups.find(g=>g.id===c.activeGroupId)?.fields.includes(f)||false):c.groups.some(g=>g.fields.includes(f))
h+='<div class="field-item'+(hid?' hidden-field':'')+'" data-field="'+escHtml(f)+'"><span class="field-icon">\u25b8</span><span class="field-name" title="'+escHtml(f)+'">'+escHtml(f)+'</span><span class="field-check'+(ing?' checked':'')+'" data-field="'+escHtml(f)+'">\u2713</span><span class="field-hide" data-field="'+escHtml(f)+'" title="'+(hid?'\u53d6\u6d88\u9690\u85cf':'\u9690\u85cf\u5b57\u6bb5')+'">'+(hid?'\ud83d\udc41':'\u00d7')+'</span></div>'}
ct.innerHTML=h;ct.querySelectorAll('.field-check').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();toggleField(b.dataset.field)}));ct.querySelectorAll('.field-hide').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();showFieldAct(b.dataset.field)}))}
function toggleField(f){let c=conn();if(!c)return;if(c.activeGroupId){let g=c.groups.find(x=>x.id===c.activeGroupId);if(g){let i=g.fields.indexOf(f);if(i>=0)g.fields.splice(i,1);else g.fields.push(f)}saveLoc(c);renderFields();renderGroups();queryData();return}
let eg=c.groups.find(g=>g.fields.includes(f));if(eg){eg.fields=eg.fields.filter(x=>x!==f)}else{if(!c.groups.length){showToast('\u8bf7\u5148\u521b\u5efa\u4e00\u4e2a\u5206\u7ec4','error');return}if(c.groups.length===1){c.groups[0].fields.push(f)}else{showGroupPicker(f);return}}
saveLoc(c);renderFields();renderGroups()}
function updatePage(){let c=conn();if(!c)return;let tp=Math.ceil(c.totalCount/c.pageSize)||1;$('#page-info').textContent='\u7b2c '+c.currentPage+' \u9875 / \u5171 '+tp+' \u9875';$('#btn-prev').disabled=c.currentPage<=1;$('#btn-next').disabled=c.currentPage>=tp;$('#page-input').value=c.currentPage}
function goPage(p){let c=conn();if(!c)return;let tp=Math.ceil(c.totalCount/c.pageSize)||1;p=Math.max(1,Math.min(p,tp));if(p===c.currentPage)return;c.currentPage=p;queryData()}
function showModal(t,bFn,fFn){$('#modal-title').textContent=t;$('#modal-body').innerHTML=bFn();if(fFn)fFn();else $('#modal-footer').innerHTML='';$('#modal-overlay').style.display='flex'}
function hideModal(){$('#modal-overlay').style.display='none'}async function connect() {
  const url = $('#'+'connection-input').value.trim();
  if (!url || url === 'mongodb://') { showToast('\u8bf7\u8f93\u5165\u8fde\u63a5\u5b57\u7b26\u4e32', 'error'); return; }
}
async function connect() {
  const url = $('#'+'connection-input').value.trim();
  if (!url || url === 'mongodb://') { showToast('\u8bf7\u8f93\u5165\u8fde\u63a5\u5b57\u7b26\u4e32', 'error'); return; }
  $('#'+'btn-connect').disabled = true;
  $('#'+'btn-connect').textContent = '\u8fde\u63a5\u4e2d...';
  try {
    const result = await window.mongoAPI.connect(url);
    if (result.success) {
      addCons(url);
      const c = mkState(result.connectionId, url);
      state.connections[result.connectionId] = c;
      state.activeConnId = result.connectionId;
      $('#'+'connection-input').value = 'mongodb://';
      renderTabs();
      showToast('\u8fde\u63a5\u6210\u529f: ' + c.label, 'success');
      saveLastConn(url);
      await loadDBs();
    } else {
      showToast('\u8fde\u63a5\u5931\u8d25: ' + result.error, 'error');
    }
  } catch (err) {
    showToast('\u8fde\u63a5\u5931\u8d25: ' + err.message, 'error');
  }
  $('#'+'btn-connect').disabled = false;
  $('#'+'btn-connect').textContent = '\u8fde\u63a5';
}
async function disConn(id) {
  let c = state.connections[id]; if (!c) return;
  await window.mongoAPI.disconnect(id);
  delete state.connections[id];
  if (state.activeConnId === id) {
    let r = Object.keys(state.connections);
    state.activeConnId = r.length ? r[r.length - 1] : null;
  }
  renderTabs();
  actConn(state.activeConnId);
  if (!state.activeConnId) {
    $('#'+'connection-input').disabled = false;
    $('#'+'dropdown-arrow').style.pointerEvents = '';
    $('#'+'dropdown-arrow').style.opacity = '1';
    clearUI();
  }
}
async function loadDBs() {
  let c = conn(); if (!c) return;
  let r = await window.mongoAPI.listDatabases(c.id);
  let sel = $('#'+'db-select');
  sel.innerHTML = '<option value=>-- \u9009\u62e9\u6570\u636e\u5e93 --</option>';
  if (r.success && r.databases.length) {
    for (let db of r.databases) { let o = document.createElement('option'); o.value = db; o.textContent = db; sel.appendChild(o); }
    sel.disabled = false;
    if (r.databases.length === 1) { sel.value = r.databases[0]; await loadCols(); }
  }
  updateTool();
}
async function loadCols() {
  let c = conn(); if (!c) return;
  let db = $('#'+'db-select').value;
  if (!db) { $('#'+'collection-select').innerHTML = '<option value=>-- \u9009\u62e9\u96c6\u5408 --</option>'; $('#'+'collection-select').disabled = true; c.dbName = ''; return; }
  c.dbName = db;
  let r = await window.mongoAPI.listCollections(c.id, db);
  let sel = $('#'+'collection-select');
  sel.innerHTML = '<option value=>-- \u9009\u62e9\u96c6\u5408 --</option>';
  if (r.success && r.collections.length) {
    for (let col of r.collections) { let o = document.createElement('option'); o.value = col; o.textContent = col; sel.appendChild(o); }
    sel.disabled = false;
    if (r.collections.length === 1) { sel.value = r.collections[0]; await loadColl(); }
  }
  updateTool();
}
async function loadColl() {
  let c = conn(); if (!c) return;
  let cn = $('#'+'collection-select').value;
  if (!cn) { c.collectionName = ''; c.fields = []; c.hiddenFields = []; c.fieldOrder = []; c.docs = []; renderFields(); renderGroups(); renderTable(); $('#'+'stats-bar').style.display = 'none'; return; }
  c.collectionName = cn; c.currentPage = 1; c.activeGroupId = null; c.filterText = '';
  $('#'+'current-group-label').textContent = '\u5168\u90e8\u5b57\u6bb5';
  $('#'+'btn-clear-group').style.display = 'none';
  $('#'+'filter-input').value = ''; $('#'+'filter-bar').style.display = '';
  let fr = await window.mongoAPI.getFields(c.id, c.dbName, cn);
  if (fr.success) {
    c.fields = fr.fields;
    let cfg = getGoldCfg();
    if (cfg.fieldId) { if (!c.fields.includes('今日收入')) c.fields.push('今日收入'); if (!c.fields.includes('上期快照')) c.fields.push('上期快照'); }
  }
  loadLoc(c); renderFields(); renderGroups();
  await updateGold(); await queryData(); updateTool(); initStats();
  if (window.__pdv) { let {fid, snaps} = window.__pdv; saveDocVals(fid, snaps); delete window.__pdv; }
}
async function queryData() {
  let c = conn(); if (!c || !c.dbName || !c.collectionName) return;
  let proj = null;
  if (c.activeGroupId) { let g = c.groups.find(x => x.id === c.activeGroupId); if (g && g.fields.length) { proj = {}; for (let f of g.fields) proj[f] = 1; proj._id = 1; } }
  let filter = {}, text = c.filterText.trim();
  if (text) { let vis = getVis(c); if (vis.length) filter = { $or: vis.map(f => ({ [f]: { $regex: text, $options: 'i' } })) }; }
  let skip = (c.currentPage - 1) * c.pageSize;
  let [qr, cr] = await Promise.all([
    window.mongoAPI.query(c.id, c.dbName, c.collectionName, filter, proj, skip, c.pageSize),
    window.mongoAPI.count(c.id, c.dbName, c.collectionName, filter)
  ]);
  if (qr.success) c.docs = qr.docs;
  if (cr.success) c.totalCount = cr.count;
  renderTable(); updatePage(); $('#'+'doc-count').textContent = c.totalCount + ' \u6761';
  updateSearchStats();
}
function getVis(c) {
  let f = c.fields;
  if (c.fieldOrder && c.fieldOrder.length) { let o = c.fieldOrder.filter(x => f.includes(x)); let r = f.filter(x => !o.includes(x)); f = [...o, ...r]; }
  return c.showHidden ? f : f.filter(x => !c.hiddenFields.includes(x));
}
function getDisp(c) {
  if (!c) return [];
  if (c.activeGroupId) { let g = c.groups.find(x => x.id === c.activeGroupId); if (g && g.fields.length) return g.fields; }
  return getVis(c);
}
function formatCell(v) {
  if (v == null) return '';
  if (typeof v === 'object') return '<span style=color:var(--warning);>' + escHtml(JSON.stringify(v)) + '</span>';
  if (typeof v === 'number' && v > 1000000000 && v < 2000000000) {
    let d = new Date(v * 1000); let pad = n => String(n).padStart(2, '0');
    return '<span style=color:var(--text-secondary);>' + d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + '</span>';
  }
  if (typeof v === 'boolean') return '<span style=color:var(--accent);>' + v + '</span>';
  return escHtml(String(v));
}
function renderTable() {
  let c = conn(), thead = $('#'+'table-head'), tbody = $('#'+'table-body'), fields = getDisp(c);
  if (!c || !fields.length) { thead.innerHTML = ''; tbody.innerHTML = '<tr><td colspan="10" class="empty-hint">\u6ca1\u6709\u53ef\u663e\u793a\u7684\u5b57\u6bb5</td></tr>'; return; }
  let hh = '<tr>';
  for (let f of fields) hh += '<th data-field="' + escHtml(f) + '">' + escHtml(f) + '</th>';
  hh += '<th style="width:50px;cursor:default;">\u64cd\u4f5c</th></tr>';
  thead.innerHTML = hh;
  if (!c.docs.length) { tbody.innerHTML = '<tr><td colspan="' + (fields.length + 1) + '" class="empty-hint">\u6682\u65e0\u6570\u636e</td></tr>'; return; }
  let bh = '';
  for (let doc of c.docs) {
    bh += '<tr>';
    for (let f of fields) {
      let val, cfg2 = getGoldCfg();
      if (f === '今日收入') { let cg = getNested(doc, cfg2.fieldId); let gv = typeof cg === 'number' ? cg : 0; val = calcTodayInc(cfg2.fieldId, doc._id, gv); }
      else if (f === '上期快照') { val = calcPrevSnap(doc); }
      else val = getNested(doc, f);
      let disp = formatCell(val);
      let rt = val == null ? '' : String(val);
      let cls = '';
      if (f === '_id') cls = ' cell-id';
      if (f === '今日收入') cls = ' cell-income';
      if (f === '上期快照') cls = ' cell-prev-snap';
      bh += '<td class="' + cls + '" data-field="' + escHtml(f) + '" data-id="' + escHtml(String(doc._id)) + '" title="' + escHtml(rt) + '">' + disp + '</td>';
    }
    bh += '<td class="cell-actions"><button class="btn-icon delete" data-id="' + escHtml(String(doc._id)) + '" title="\u5220\u9664">\ud83d\uddd1</button></td></tr>';
  }
  tbody.innerHTML = bh;
  tbody.querySelectorAll('td:not(.cell-actions)').forEach(td => {
    td.addEventListener('dblclick', () => startEdit(td));
    td.addEventListener('click', (e) => onCellClick(e, td));
  });
  tbody.querySelectorAll('.btn-icon.delete').forEach(btn => btn.addEventListener('click', () => delDoc(btn.dataset.id)));
}
let _lastClicked = null;
function onCellClick(e, td) {
  if (td.classList.contains('editing') || td.closest('.cell-actions')) return;
  let c = conn(); if (!c) return;
  if (!c.selCells) c.selCells = {};
  let key = td.dataset.id + ':' + td.dataset.field;
  if (e.ctrlKey || e.metaKey) {
    if (c.selCells[key]) { delete c.selCells[key]; td.classList.remove('selected'); }
    else { c.selCells[key] = td.textContent.trim(); td.classList.add('selected'); }
  } else if (e.shiftKey && _lastClicked) {
    if (_lastClicked.dataset.field !== td.dataset.field) return;
    if(e.button!==2)return;e.preventDefault();
    let rows = [...td.closest('tbody').querySelectorAll('tr')];
    let ci = rows.indexOf(td.closest('tr')), pi = rows.indexOf(_lastClicked.closest('tr'));
    if (ci < 0 || pi < 0) return;
    let s = Math.min(pi, ci), e2 = Math.max(pi, ci);
    for (let i = s; i <= e2; i++) { let cell = rows[i].querySelector('td[data-field="' + td.dataset.field + '"]'); if (cell) { let k = cell.dataset.id + ':' + cell.dataset.field; c.selCells[k] = cell.textContent.trim(); cell.classList.add('selected'); } }
  } else {
    clearAllSel(c);
    c.selCells[key] = td.textContent.trim(); td.classList.add('selected');
  }
  _lastClicked = td; updateCopyBtn(c);
}
$('#'+'data-table').addEventListener('click', (e) => {
  let th = e.target.closest('#data-table th');
  if (th && th.dataset.field !== undefined) {
    let c = conn(); if (!c) return; if (!c.selCells) c.selCells = {}; clearAllSel(c);
    document.querySelectorAll('#data-table tbody td[data-field="' + th.dataset.field + '"]').forEach(td => { c.selCells[td.dataset.id + ':' + td.dataset.field] = td.textContent.trim(); td.classList.add('selected'); });
    updateCopyBtn(c); return;
  }
  if (e.target === $('#'+'data-table') || e.target.tagName === 'TBODY') { let c = conn(); if (c) clearAllSel(c); }
});
function clearAllSel(c) { if (!c || !c.selCells) return; c.selCells = {}; document.querySelectorAll('#data-table td.selected').forEach(td => td.classList.remove('selected')); updateCopyBtn(c); }
function updateCopyBtn(c) { if (!c || !c.selCells) return; let n = Object.keys(c.selCells).length; if (n > 0) { $('#'+'btn-copy-selected').textContent = '\ud83d\udccb \u590d\u5236\u9009\u4e2d (' + n + ')'; $('#'+'btn-copy-selected').style.display = ''; } else { $('#'+'btn-copy-selected').style.display = 'none'; } }
function copySelCells() {
  let c = conn(); if (!c || !c.selCells) return;
  let vals = Object.values(c.selCells).filter(v => v);
  if (!vals.length) return;
  let text = vals.join('\n');
  navigator.clipboard.writeText(text).then(() => showToast('\u5df2\u590d\u5236 ' + vals.length + ' \u4e2a\u503c', 'success'))
  .catch(() => { let ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); showToast('\u5df2\u590d\u5236 ' + vals.length + ' \u4e2a\u503c', 'success'); });
}
function toggleHideField(f) { let c = conn(); if (!c) return; if (c.hiddenFields.includes(f)) c.hiddenFields = c.hiddenFields.filter(x => x !== f); else c.hiddenFields.push(f); saveLoc(c); renderFields(); renderGroups(); renderTable(); }
function showFieldAct(f) { showModal('字段操作: '+f, ()=>'<div style="display:flex;flex-direction:column;gap:8px;"><button class="btn btn-secondary" id="act-hide" style="text-align:left;padding:8px 12px;">\ud83d\udc41 隐藏字段（仅界面隐藏）</button><button class="btn btn-danger" id="act-del" style="text-align:left;padding:8px 12px;">\ud83d\uddd1 从数据库删除此字段</button><button class="btn btn-secondary" id="act-clr" style="text-align:left;padding:8px 12px;">\u2716 清空此字段所有值</button></div>', ()=>{ $('#'+'modal-footer').innerHTML = '<button class="btn btn-secondary" id="modal-cancel-btn">取消</button>'; $('#'+'modal-cancel-btn').addEventListener('click', hideModal); $('#'+'act-hide').addEventListener('click', ()=>{ hideModal(); toggleHideField(f); }); $('#'+'act-del').addEventListener('click', async ()=>{ hideModal(); if (!confirm('确定要从数据库中永久删除字段 "' + f + '" 的所有数据？')) return; await delFieldDB(f); }); $('#'+'act-clr').addEventListener('click', async ()=>{ hideModal(); if (!confirm('确定要将字段 "' + f + '" 的所有值清空为 null？')) return; await clrFieldDB(f); }); }); }
async function delFieldDB(f) { let c = conn(); if (!c) return; try { let r = await window.mongoAPI.deleteField(c.id, c.dbName, c.collectionName, f); if (r.success) { showToast('字段 "' + f + '" 已删除（影响 ' + r.modifiedCount + ' 条文档）', 'success'); c.fields = c.fields.filter(x => x !== f); c.hiddenFields = c.hiddenFields.filter(x => x !== f); for (let g of c.groups) g.fields = g.fields.filter(x => x !== f); saveLoc(c); renderFields(); renderGroups(); queryData(); } else showToast('删除失败: ' + r.error, 'error'); } catch(e) { showToast('删除失败: ' + e.message, 'error'); } }
async function clrFieldDB(f) { let c = conn(); if (!c) return; try { let filter={}, text=c.filterText.trim(); if(text){let vis=getVis(c);if(vis.length)filter={$or:vis.map(x=>({[x]:{$regex:text,$options:'i'}}))}} let r = await window.mongoAPI.clearField(c.id, c.dbName, c.collectionName, f, filter); if (r.success) { showToast('字段 "' + f + '" 已清空（影响 ' + r.modifiedCount + ' 条文档）', 'success'); queryData(); } else showToast('清空失败: ' + r.error, 'error'); } catch(e) { showToast('清空失败: ' + e.message, 'error'); } }
function renderGroups() { let c = conn(), ct = $('#'+'groups-tree'); if (!c) { ct.innerHTML = '<div class="empty-hint">点击 + 创建分组</div>'; return; }
  let h = '';
  for (let g of c.groups) { let s = g.id === c.activeGroupId ? ' selected' : '';
    h += '<div class="group-item" data-group-id="' + g.id + '"><div class="group-header' + s + '" data-group-id="' + g.id + '"><span class="group-arrow' + (g.collapsed?'':' expanded') + '">\u25b6</span><span class="group-name">' + escHtml(g.name) + '</span><span class="group-delete" data-group-id="' + g.id + '" title="删除分组">\u00d7</span></div><div class="group-fields' + (g.collapsed?' collapsed':'') + '" style="max-height:' + (g.collapsed?'0':(g.fields.length*26+8)+'px') + '">';
    for (let f of g.fields) h += '<div class="group-field-item" draggable="true" data-group-id="' + g.id + '" data-field="' + escHtml(f) + '"><span class="field-drag-handle">\u283f</span><span>' + escHtml(f) + '</span><span class="group-field-remove" data-group-id="' + g.id + '" data-field="' + escHtml(f) + '">\u00d7</span></div>';
    if (!g.fields.length) h += '<div class="group-field-item" style="color:var(--text-muted);">点击字段旁的 \u2713 加入</div>';
    h += '<div class="group-field-item group-field-dropzone" data-group-id="' + g.id + '" style="height:6px;opacity:0;padding:0;"></div></div></div>';
  }
  if (c.hiddenFields.length) {
    h += '<div class="group-item hidden-fields-section"><div class="group-header" data-hidden="1"><span class="group-arrow expanded">\u25b6</span><span class="group-name" style="color:var(--text-muted);">已隐藏字段 (' + c.hiddenFields.length + ')</span></div><div class="group-fields">';
    for (let f of c.hiddenFields) h += '<div class="group-field-item hidden-mgmt-item" data-field="' + escHtml(f) + '"><span>' + escHtml(f) + '</span><button class="btn btn-small btn-secondary" data-action="unhide" data-field="' + escHtml(f) + '" title="显示字段">\ud83d\udc41</button><button class="btn btn-small btn-danger" data-action="del" data-field="' + escHtml(f) + '" title="从数据库删除">\ud83d\uddd1</button></div>';
    h += '</div></div>';
  }
  if (!h) { ct.innerHTML = '<div class="empty-hint">点击 + 创建分组</div>'; return; }
  ct.innerHTML = h;
  ct.querySelectorAll('.group-header').forEach(header => { header.addEventListener('click', e => { if (e.target.classList.contains('group-delete')) return; if (header.dataset.hidden !== undefined) { let fe = header.nextElementSibling; if (fe) { let a = header.querySelector('.group-arrow'); let c2 = fe.classList.toggle('collapsed'); a.classList.toggle('expanded', !c2); fe.style.maxHeight = c2 ? '0' : fe.scrollHeight + 'px'; } return; } onGroupClick(header.dataset.groupId); }); });
  ct.querySelectorAll('.group-arrow').forEach(a => a.addEventListener('click', e => { e.stopPropagation(); toggleGroupColl(a.closest('.group-item').dataset.groupId); }));
  ct.querySelectorAll('.group-delete').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); showGroupMenu(b.dataset.groupId); }));ct.querySelectorAll('.group-field-remove').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); rmFieldFromGroup(b.dataset.groupId, b.dataset.field); }));
  ct.querySelectorAll('[data-action=unhide]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); toggleHideField(b.dataset.field); }));
  ct.querySelectorAll('[data-action=del]').forEach(b => b.addEventListener('click', async e => { e.stopPropagation(); if (!confirm('确定要删除？')) return; await delFieldDB(b.dataset.field); }));
  setupGroupDrag(ct);
}
function onGroupClick(id) { let c = conn(); if (!c) return; if (c.activeGroupId === id) { c.activeGroupId = null; $('#current-group-label').textContent = '\u5168\u90e8\u5b57\u6bb5'; $('#'+'btn-clear-group').style.display = 'none'; } else { c.activeGroupId = id; let g = c.groups.find(x => x.id === id); $('#current-group-label').textContent = g ? g.name : '\u5206\u7ec4'; $('#'+'btn-clear-group').style.display = ''; } c.currentPage = 1; renderFields(); renderGroups(); queryData(); }
function toggleGroupColl(id) { let c = conn(); let g = c.groups.find(x => x.id === id); if (g) { g.collapsed = !g.collapsed; saveLoc(c); renderGroups(); } }
let _dragSrc = null;
function setupGroupDrag(ct) {
  let items = ct.querySelectorAll('.group-field-item[draggable="true"]');
  items.forEach(item => {
    item.addEventListener('dragstart', e => { _dragSrc = { groupId: item.dataset.groupId, field: item.dataset.field }; item.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', JSON.stringify(_dragSrc)); e.stopPropagation(); });
    item.addEventListener('dragend', () => { items.forEach(i => i.classList.remove('drag-over', 'dragging')); _dragSrc = null; });
    item.addEventListener('dragenter', e => { e.preventDefault(); if (item.dataset.field !== _dragSrc?.field) item.classList.add('drag-over'); });
    item.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
    item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
    item.addEventListener('drop', e => { e.preventDefault(); item.classList.remove('drag-over'); e.stopPropagation();
      let raw = e.dataTransfer.getData('text/plain'); let src; try { src = JSON.parse(raw); } catch { src = _dragSrc; } if (!src) return;
      let c = conn(); if (!c) return; let g = c.groups.find(x => x.id === src.groupId); if (!g) return;
      if (item.classList.contains('group-field-dropzone')) { if (src.field === g.fields[g.fields.length - 1]) return; let si = g.fields.indexOf(src.field); if (si < 0) return; g.fields.splice(si, 1); g.fields.push(src.field); saveLoc(c); renderGroups(); if (c.activeGroupId === src.groupId) queryData(); return; }
      let tf = item.dataset.field; if (src.field === tf) return; let si2 = g.fields.indexOf(src.field), ti = g.fields.indexOf(tf); if (si2 < 0 || ti < 0) return;
      g.fields.splice(si2, 1); let ati = si2 < ti ? ti - 1 : ti; g.fields.splice(ati, 0, src.field);
      saveLoc(c); renderGroups(); if (c.activeGroupId === src.groupId) queryData();
    });
  });
}
function createGroup() { showModal('新建分组', () => '<div class="form-group"><label class="form-label">分组名称</label><input type="text" id="new-group-name" class="form-input" placeholder="例如：基本信息"></div>', () => { $('#'+'modal-footer').innerHTML = '<button class="btn btn-secondary" id="modal-cancel-btn">取消</button><button class="btn btn-primary" id="modal-confirm-btn">创建</button>'; $('#'+'modal-cancel-btn').addEventListener('click', hideModal); $('#'+'modal-confirm-btn').addEventListener('click', () => { let c = conn(), name = $('#'+'new-group-name').value.trim(); if (!name) { showToast('请输入分组名称', 'error'); return; } if (c.groups.some(g => g.name === name)) { showToast('分组名称已存在', 'error'); return; } c.groups.push({ id: genId(), name, collapsed: false, fields: [] }); saveLoc(c); renderFields(); renderGroups(); hideModal(); }); }); }
function showGroupMenu(gid) { var cc=conn(); var g=cc.groups.find(function(x){return x.id===gid}); if(!g)return; showModal('\u5206\u7ec4\u64cd\u4f5c',function(){return'<div style="display:flex;flex-direction:column;gap:8px;"><button class="btn btn-secondary" id="act-rename" style="text-align:left;padding:8px 12px;">\u270f \u6539\u540d</button><button class="btn btn-danger" id="act-delgroup" style="text-align:left;padding:8px 12px;">\u00d7 \u5220\u9664\u5206\u7ec4</button></div>'},function(){document.getElementById('modal-footer').innerHTML='<button class="btn btn-secondary" id="mcc">\u53d6\u6d88</button>';document.getElementById('mcc').addEventListener('click',hideModal);document.getElementById('act-rename').addEventListener('click',function(){hideModal();showModal('\u91cd\u547d\u540d\u5206\u7ec4',function(){return'<div class="form-group"><label class="form-label">\u65b0\u540d\u79f0</label><input type="text" id="rename-input" class="form-input" value="'+escHtml(g.name)+'"></div>'},function(){document.getElementById('modal-footer').innerHTML='<button class="btn btn-secondary" id="mcb">\u53d6\u6d88</button><button class="btn btn-primary" id="mcs">\u4fdd\u5b58</button>';document.getElementById('mcb').addEventListener('click',hideModal);document.getElementById('mcs').addEventListener('click',function(){var nv=document.getElementById('rename-input').value.trim();if(nv){g.name=nv;saveLoc(cc);renderFields();renderGroups();actConn(cc.id)}hideModal()})})});document.getElementById('act-delgroup').addEventListener('click',function(){hideModal();delGroup(gid)})})} function delGroup(id) { let c = conn(); if (!confirm('确定要删除这个分组吗？')) return; c.groups = c.groups.filter(g => g.id !== id); if (c.activeGroupId === id) { c.activeGroupId = null; $('#current-group-label').textContent = '\u5168\u90e8\u5b57\u6bb5'; $('#'+'btn-clear-group').style.display = 'none'; c.currentPage = 1; queryData(); } saveLoc(c); renderFields(); renderGroups(); }
function rmFieldFromGroup(gid, f) { let c = conn(); let g = c.groups.find(x => x.id === gid); if (g) { g.fields = g.fields.filter(x => x !== f); saveLoc(c); renderFields(); renderGroups(); if (c.activeGroupId === gid) queryData(); } }
function clearGroupSel() { let c = conn(); c.activeGroupId = null; $('#current-group-label').textContent = '\u5168\u90e8\u5b57\u6bb5'; $('#'+'btn-clear-group').style.display = 'none'; c.currentPage = 1; renderGroups(); queryData(); }
function onFilterInput() { let c = conn(); if (!c) return; c.filterText = $('#'+'filter-input').value; c.currentPage = 1; queryData(); updateSearchStats(); }
function clearFilter() { let c = conn(); if (!c) return; c.filterText = ''; $('#'+'filter-input').value = ''; c.currentPage = 1; queryData(); updateSearchStats(); }
function showGroupPicker(f) { showModal('选择分组', () => { let c = conn(); let h = '<p style="color:var(--text-secondary);margin-bottom:10px;">将字段 "<strong>' + escHtml(f) + '</strong>" 添加到哪个分组？</p>'; for (let g of c.groups) h += '<div class="field-item" style="padding:8px 12px;cursor:pointer;" data-group-id="' + g.id + '"><span>' + escHtml(g.name) + '</span></div>'; return h; }, () => { $$('#modal-body .field-item').forEach(item => { item.addEventListener('click', () => { let c = conn(); let g = c.groups.find(x => x.id === item.dataset.groupId); if (g && !g.fields.includes(f)) { g.fields.push(f); saveLoc(c); renderFields(); renderGroups(); if (c.activeGroupId) queryData(); } hideModal(); }); }); }); }
function renderConnMenu() { let menu = $('#'+'connection-menu'), list = loadCons(); if (!list.length) { menu.innerHTML = '<div class="connection-menu-empty">暂无历史记录</div>'; return; } let h = ''; for (let u of list) h += '<div class="connection-menu-item" data-url="' + escHtml(u) + '"><span class="menu-url" title="' + escHtml(u) + '">' + escHtml(u) + '</span><span class="menu-delete" data-url="' + escHtml(u) + '" title="删除此地址">\u00d7</span></div>'; menu.innerHTML = h; menu.querySelectorAll('.connection-menu-item').forEach(item => item.addEventListener('click', e => { if (e.target.classList.contains('menu-delete')) return; $('#'+'connection-input').value = item.dataset.url; toggleConnMenu(false); })); menu.querySelectorAll('.menu-delete').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); rmCons(btn.dataset.url); renderConnMenu(); if (!loadCons().length) toggleConnMenu(false); })); }
function toggleConnMenu(show) { let m = $('#'+'connection-menu'); if (show === undefined) show = m.style.display === 'none'; if (show) { renderConnMenu(); m.style.display = ''; } else m.style.display = 'none'; }
async function delDoc(id) { let c = conn(); if (!confirm('确定要删除这条文档吗？')) return; let r = await window.mongoAPI.delete(c.id, c.dbName, c.collectionName, id); if (r.success) { showToast('删除成功', 'success'); await queryData(); } else showToast('删除失败: ' + r.error, 'error'); }
async function insertDoc() { let c = conn(); showModal('新增文档', () => { let f = getDisp(c).filter(x => x !== '_id' && x !== '今日收入' && x !== '上期快照'); if (!f.length) return '<p style="color:var(--text-muted);">没有可用的字段</p>'; return f.map(x => '<div class="form-group"><label class="form-label">' + escHtml(x) + '</label><input type="text" class="form-input insert-field" data-field="' + escHtml(x) + '" placeholder="输入 ' + escHtml(x) + ' 的值"></div>').join(''); }, () => { $('#'+'modal-footer').innerHTML = '<button class="btn btn-secondary" id="modal-cancel-btn">取消</button><button class="btn btn-primary" id="modal-confirm-btn">插入</button>'; $('#'+'modal-cancel-btn').addEventListener('click', hideModal); $('#'+'modal-confirm-btn').addEventListener('click', async () => { let cc = conn(); let doc = {}; let inputs = $$('.insert-field'); let has = false; inputs.forEach(inp => { let v = inp.value.trim(); if (v !== '') has = true; if (v === '') doc[inp.dataset.field] = null; else if (v === 'true') doc[inp.dataset.field] = true; else if (v === 'false') doc[inp.dataset.field] = false; else if (/^-?\d+$/.test(v)) doc[inp.dataset.field] = parseInt(v); else if (/^-?\d+\.\d+$/.test(v)) doc[inp.dataset.field] = parseFloat(v); else doc[inp.dataset.field] = v; }); if (!has) { showToast('请至少填写一个字段', 'error'); return; } let r = await window.mongoAPI.insert(cc.id, cc.dbName, cc.collectionName, doc); if (r.success) { showToast('插入成功', 'success'); hideModal(); await queryData(); } else showToast('插入失败: ' + r.error, 'error'); }); }); }
function startEdit(td) {
  if (td.classList.contains('editing')) return;
  let f = td.dataset.field, id = td.dataset.id;
  if (f === '_id' || f === '今日收入' || f === '上期快照') return;
  let ov = td.textContent, esc = false;
  // check if timestamp
  let c0 = conn(), isTs = false;
  if (c0) { let d = c0.docs.find(x => String(x._id) === id); if (d) { let ov2 = getNested(d, f); isTs = typeof ov2 === 'number' && ov2 > 1000000000 && ov2 < 2000000000; } }
  td.classList.add('editing');
  let inp = document.createElement('input');
  inp.value = ov; td.innerHTML = ''; td.appendChild(inp); inp.focus(); inp.select();
  let save = async () => {
    if (esc) return;
    let c = conn(), nv = inp.value.trim();
    td.classList.remove('editing');
    if (nv === ov) { td.innerHTML = escHtml(ov); return; }
    let pv = nv;
    if (isTs && /^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}$/.test(nv)) { let [dp, tp] = nv.split(' '); let [y, m, d2] = dp.split('-').map(Number); let [hh, mm] = tp.split(':').map(Number); pv = Math.floor(new Date(y, m - 1, d2, hh, mm).getTime() / 1000); }
    else if (nv === 'null' || nv === '') pv = null;
    else if (nv === 'true') pv = true;
    else if (nv === 'false') pv = false;
    else if (/^-?\d+$/.test(nv)) pv = parseInt(nv);
    else if (/^-?\d+\.\d+$/.test(nv)) pv = parseFloat(nv);
    let r = await window.mongoAPI.update(c.id, c.dbName, c.collectionName, id, { [f]: pv });
    if (r.success && r.modifiedCount > 0) { showToast('更新成功', 'success');
      let d = c.docs.find(x => String(x._id) === id);
      if (d) { let ks = f.split('.'); let t = d; for (let i = 0; i < ks.length - 1; i++) { if (!t[ks[i]] || typeof t[ks[i]] !== 'object') t[ks[i]] = {}; t = t[ks[i]]; } t[ks[ks.length - 1]] = pv; }
      td.innerHTML = formatCell(pv);
    } else if (r.success && r.modifiedCount === 0) { showToast('未匹配到文档，更新未执行', 'error'); td.innerHTML = escHtml(ov); }
    else { showToast('更新失败: ' + r.error, 'error'); td.innerHTML = escHtml(ov); }
  };
  inp.addEventListener('blur', save);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { esc = true; td.classList.remove('editing'); td.innerHTML = escHtml(ov); } });
}
function getGoldCfg() { let c = conn(); let key = c ? 'mongo-view-gold-cfg:' + c.url : null; if (!key) return { fieldId: '', goldPrice: 500 }; try { let r = localStorage.getItem(key); return r ? JSON.parse(r) : { fieldId: '', goldPrice: 500 }; } catch { return { fieldId: '', goldPrice: 500 }; } }
function saveGoldCfg(cfg) { let c = conn(); let key = c ? 'mongo-view-gold-cfg:' + c.url : null; if (!key) return; try { localStorage.setItem(key, JSON.stringify(cfg)); } catch(e) {} }
function getSnapKey() { let c = conn(); return c ? 'mongo-view-gold-snap:' + c.url : null; }
function getGoldSnaps() { let k = getSnapKey(); if (!k) return []; try { let r = localStorage.getItem(k); return r ? JSON.parse(r) : []; } catch { return []; } }
function saveGoldSnaps(s) { let k = getSnapKey(); if (!k) return; if (s.length > 7) s = s.slice(s.length - 7); try { localStorage.setItem(k, JSON.stringify(s)); } catch(e) {} }
function getDocSnapKey(fid) { let c = conn(); return c && fid ? 'mongo-view-gold-snapdocs:' + c.url + ':' + fid : null; }
function getAllDocSnaps(fid) { let k = getDocSnapKey(fid); if (!k) return []; try { let r = localStorage.getItem(k); return r ? JSON.parse(r) : []; } catch { return []; } }
function saveDocSnap(fid, docsMap, total) { let k = getDocSnapKey(fid); if (!k) return; let all = getAllDocSnaps(fid); let now = Math.floor(Date.now() / 1000); let p7 = getPeriod7am(); let ei = all.findIndex(s => s.ts >= p7); let e = { ts: now, total: total, docs: docsMap }; if (ei >= 0) all[ei] = e; else all.push(e); if (all.length > 60) all = all.slice(all.length - 60); try { localStorage.setItem(k, JSON.stringify(all)); } catch(e) {} }
function getPrevTotal(fid, b) { let all = getAllDocSnaps(fid); for (let i = all.length - 1; i >= 0; i--) { if (all[i].ts < b && all[i].total !== undefined) return all[i].total; } return null; }
function getDocValsKey(fid) { let c = conn(); return c && fid ? 'mongo-view-gold-docvals:' + c.url + ':' + fid : null; }
function saveDocVals(fid, vals) { if (!fid) return; let k = getDocValsKey(fid); if (!k) return; try { localStorage.setItem(k, JSON.stringify(vals)); } catch(e) {} }
function getDocVals(fid) { let k = getDocValsKey(fid); if (!k) return null; try { let r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch { return null; } }
function getPeriod7am() { let n = new Date(); let b = new Date(n.getFullYear(), n.getMonth(), n.getDate(), 7, 0, 0, 0); return n.getHours() < 7 ? b.getTime() / 1000 - 86400 : b.getTime() / 1000; }
function calcPrevSnap(doc) {
  let cfg = getGoldCfg(); if (!cfg.fieldId) return null;
  let all = getAllDocSnaps(cfg.fieldId); let boundary = getPeriod7am();
  for (let i = all.length - 1; i >= 0; i--) { if (all[i].ts < boundary) { let e = all[i]; if (e.docs) { let pv = e.docs[String(doc._id)]; return pv !== undefined ? pv : null; } let pv2 = getDocVals(cfg.fieldId); if (pv2) { let r = pv2[String(doc._id)]; return r !== undefined ? r : null; } return null; } }
  return null;
}
function calcTodayInc(fid, did, cv) {
  if (!fid || !did) return 0; let all = getAllDocSnaps(fid); let boundary = getPeriod7am();
  let pe = null; for (let i = all.length - 1; i >= 0; i--) { if (all[i].ts < boundary) { pe = all[i]; break; } }
  if (!pe) return cv;
  if (pe.docs) { let pv = pe.docs[String(did)]; if (pv !== undefined) { let inc = cv - pv; return inc; } }
  let pv2 = getDocVals(fid); if (pv2) { let r = pv2[String(did)]; if (r !== undefined) { let inc = cv - r; return inc; } }
  return 0;
}
async function updateGold() {
  let c = conn(); if (!c || !c.collectionName) return;
  let cfg = getGoldCfg(); if (!cfg.fieldId) return;
  let sum = await window.mongoAPI.aggregateSum(c.id, c.dbName, c.collectionName, cfg.fieldId);
  if (!sum.success) return;
  let curTotal = sum.total; _gct = curTotal;
  $('#'+'stats-total').textContent = curTotal.toLocaleString();
  let boundary = getPeriod7am();
  let docSnaps = {};
  if (cfg.fieldId) { try { let fv = await window.mongoAPI.listFieldValues(c.id, c.dbName, c.collectionName, cfg.fieldId); if (fv.success) { for (let d of fv.docs) { if (typeof d.val === 'number') docSnaps[d._id] = d.val; } } } catch(e) {} }
  if (cfg.fieldId) { saveDocSnap(cfg.fieldId, docSnaps, curTotal); window.__pdv = { fid: cfg.fieldId, snaps: docSnaps }; }
  let prevTotal = getPrevTotal(cfg.fieldId, boundary);
  let todayNew = prevTotal !== null ? curTotal - prevTotal : curTotal;
  $('#'+'stats-new').textContent = todayNew.toLocaleString();
  let price = parseFloat(cfg.goldPrice) || 500; let val = price > 0 ? curTotal / price : 0;
  $('#'+'stats-value').textContent = val.toFixed(2);
}
let _gct = 0;
function initStats() {
  let c = conn(); if (!c || !c.collectionName) { $('#'+'stats-bar').style.display = 'none'; return; }
  $('#'+'stats-bar').style.display = ''; let sel = $('#'+'stats-field-select'); let cfg = getGoldCfg();
  sel.innerHTML = '<option value=>-- 选择金钱字段 --</option>';
  for (let f of c.fields) { let o = document.createElement('option'); o.value = f; o.textContent = f; if (f === cfg.fieldId) o.selected = true; sel.appendChild(o); }
  $('#'+'stats-gold-price').value = cfg.goldPrice;
  updateGold();
}
function updateSearchStats() {
  let c = conn(); if (!c || !c.collectionName) { $('#'+'stats-search-row').style.display = 'none'; return; }
  let cfg = getGoldCfg(); if (!cfg.fieldId) { $('#'+'stats-search-row').style.display = 'none'; return; }
  let text = (c.filterText || '').trim(); if (!text) { $('#'+'stats-search-row').style.display = 'none'; return; }
  $('#'+'stats-search-row').style.display = '';
  let filter = {}; let vis = getVis(c);
  if (vis.length) filter = { $or: vis.map(f => ({ [f]: { $regex: text, $options: 'i' } })) };
  window.mongoAPI.listFieldValues(c.id, c.dbName, c.collectionName, cfg.fieldId, filter).then(r => {
    if (!r.success) return;
    let total = 0, tn = 0;
    for (let d of r.docs) { if (typeof d.val === 'number') total += d.val; tn += calcTodayInc(cfg.fieldId, d._id, d.val); }
    $('#'+'stats-search-total').textContent = total.toLocaleString();
    $('#'+'stats-search-new').textContent = tn.toLocaleString();
    let price = parseFloat(cfg.goldPrice) || 500; let val = price > 0 ? total / price : 0;
    $('#'+'stats-search-value').textContent = val.toFixed(2);
  });
}
function saveLastConn(url) { try { localStorage.setItem('mongo-view-last-connection', url); } catch(e) {} }
function loadLastConn() { try { return localStorage.getItem('mongo-view-last-connection') || ''; } catch(e) { return ''; } }
// Event listeners
$('#'+'btn-connect').addEventListener('click', connect);
$('#'+'db-select').addEventListener('change', loadCols);
$('#'+'collection-select').addEventListener('change', loadColl);
$('#'+'btn-refresh').addEventListener('click', async () => {
  let c = conn();
  if (c && c.dbName && c.collectionName) {
    let fr = await window.mongoAPI.getFields(c.id, c.dbName, c.collectionName, true);
    if (fr.success) { c.fields = fr.fields; let cfg = getGoldCfg(); if (cfg.fieldId) { if (!c.fields.includes('今日收入')) c.fields.push('今日收入'); if (!c.fields.includes('上期快照')) c.fields.push('上期快照'); } }
    renderFields(); renderGroups();
  }
  await updateGold(); queryData();
  if (window.__pdv) { let {fid, snaps} = window.__pdv; saveDocVals(fid, snaps); delete window.__pdv; }
});
$('#'+'btn-add-group').addEventListener('click', createGroup);
$('#'+'btn-add-doc').addEventListener('click', insertDoc);
$('#'+'btn-clear-group').addEventListener('click', clearGroupSel);
$('#'+'btn-prev').addEventListener('click', () => { let c = conn(); if (c) { c.currentPage--; queryData(); } });
$('#'+'btn-next').addEventListener('click', () => { let c = conn(); if (c) { c.currentPage++; queryData(); } });
$('#'+'btn-goto').addEventListener('click', () => goPage(parseInt($('#'+'page-input').value) || 1));
$('#'+'page-input').addEventListener('keydown', e => { if (e.key === 'Enter') goPage(parseInt($('#'+'page-input').value) || 1); });
$('#'+'btn-clear-filter').addEventListener('click', clearFilter);
$('#'+'btn-copy-selected').addEventListener('click', copySelCells);
$('#'+'modal-close').addEventListener('click', hideModal);
$('#'+'modal-overlay').addEventListener('click', e => { if (e.target === $('#'+'modal-overlay')) hideModal(); });
$('#'+'connection-input').addEventListener('keydown', e => { if (e.key === 'Enter') connect(); });
$('#'+'connection-input').addEventListener('input', () => { let inp = $('#'+'connection-input'); if (!inp.value.startsWith('mongodb://')) { let pos = inp.selectionStart; inp.value = 'mongodb://' + inp.value.replace(/^mongodb:\/*/i, ''); inp.setSelectionRange(Math.max(pos, 8), Math.max(pos, 8)); } });
$('#'+'connection-input').addEventListener('focus', () => { if (loadCons().length > 0) toggleConnMenu(true); });
$('#'+'dropdown-arrow').addEventListener('click', e => { e.stopPropagation(); toggleConnMenu(); });
document.addEventListener('click', e => { if (!$('#'+'connection-dropdown').contains(e.target)) toggleConnMenu(false); });
$('#'+'filter-input').addEventListener('input', onFilterInput);
$('#'+'stats-field-select').addEventListener('change', () => { let cfg = getGoldCfg(); cfg.fieldId = $('#'+'stats-field-select').value; saveGoldCfg(cfg); updateGold(); });
$('#'+'stats-gold-price').addEventListener('change', () => { let cfg = getGoldCfg(); cfg.goldPrice = parseFloat($('#'+'stats-gold-price').value) || 500; saveGoldCfg(cfg); updateGold(); });
$('#'+'groups-tree').addEventListener('dblclick',function(e){var gn=e.target.closest('.group-name');if(!gn)return;var gi=gn.closest('.group-item');if(!gi||!gi.dataset.groupId)return;var cc=conn();var g=cc.groups.find(function(x){return x.id===gi.dataset.groupId});if(!g)return;showModal('\u91cd\u547d\u540d\u5206\u7ec4',function(){return'<div class="form-group"><label class="form-label">\u65b0\u540d\u79f0</label><input type="text" id="rename-input" class="form-input" value="'+escHtml(g.name)+'"></div>'},function(){$('#'+'modal-footer').innerHTML='<button class="btn btn-secondary" id="modal-cancel-btn">\u53d6\u6d88</button><button class="btn btn-primary" id="modal-confirm-btn">\u4fdd\u5b58</button>';$('#'+'modal-cancel-btn').addEventListener('click',hideModal);$('#'+'modal-confirm-btn').addEventListener('click',function(){var nv=$('#'+'rename-input').value.trim();if(nv){g.name=nv;saveLoc(cc);renderFields();renderGroups();actConn(cc.id)}hideModal()})})});setTimeout(() => { let u = loadLastConn(); if (u) { $('#'+'connection-input').value = u; connect(); } }, 300);
