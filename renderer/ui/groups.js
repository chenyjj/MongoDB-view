let _moveSrc = null;

function renderGroups() {
  const c = conn();
  const ct = $('#groups-tree');
  if (!c) {
    ct.innerHTML = '<div class="empty-hint">点击 + 创建分组</div>';
    return;
  }
  let h = '';
  for (const g of c.groups) {
    const s = g.id === c.activeGroupId ? ' selected' : '';
    h += '<div class="group-item" data-group-id="' + g.id + '">'
      + '<div class="group-header' + s + '" data-group-id="' + g.id + '">'
      + '<span class="group-arrow' + (g.collapsed ? '' : ' expanded') + '">▸</span>'
      + '<span class="group-name">' + escHtml(g.name) + '</span>'
      + '<span class="group-delete" data-group-id="' + g.id + '" title="删除分组">×</span>'
      + '</div>'
      + '<div class="group-fields' + (g.collapsed ? ' collapsed' : '') + '" style="max-height:' + (g.collapsed ? '0' : (g.fields.length * 26 + 8) + 'px') + '">';
    for (const f of g.fields) {
      h += '<div class="group-field-item" data-group-id="' + g.id + '" data-field="' + escHtml(f) + '">'
        + '<span class="field-drag-handle">⋮</span>'
        + '<span>' + escHtml(f) + '</span>'
        + '<span class="group-field-remove" data-group-id="' + g.id + '" data-field="' + escHtml(f) + '">×</span></div>';
    }
    if (!g.fields.length) {
      h += '<div class="group-field-item" style="color:var(--text-muted);">点击字段旁的 ✓ 加入</div>';
    }
    h += '<div class="group-field-item group-field-dropzone" data-group-id="' + g.id + '" style="height:6px;opacity:0;padding:0;"></div>'
      + '</div></div>';
  }
  if (c.hiddenFields.length) {
    h += '<div class="group-item hidden-fields-section">'
      + '<div class="group-header" data-hidden="1">'
      + '<span class="group-arrow expanded">▸</span>'
      + '<span class="group-name" style="color:var(--text-muted);">已隐藏字段 (' + c.hiddenFields.length + ')</span>'
      + '</div><div class="group-fields">';
    for (const f of c.hiddenFields) {
      h += '<div class="group-field-item hidden-mgmt-item" data-field="' + escHtml(f) + '">'
        + '<span>' + escHtml(f) + '</span>'
        + '<button class="btn btn-small btn-secondary" data-action="unhide" data-field="' + escHtml(f) + '" title="显示字段">👁</button>'
        + '<button class="btn btn-small btn-danger" data-action="del" data-field="' + escHtml(f) + '" title="从数据库删除">🗑</button>'
        + '</div>';
    }
    h += '</div></div>';
  }
  if (!h) {
    ct.innerHTML = '<div class="empty-hint">点击 + 创建分组</div>';
    return;
  }
  ct.innerHTML = h;

  ct.querySelectorAll('.group-header').forEach(header => {
    header.addEventListener('click', e => {
      if (e.target.classList.contains('group-delete')) return;
      if (header.dataset.hidden !== undefined) {
        const fe = header.nextElementSibling;
        if (fe) {
          const a = header.querySelector('.group-arrow');
          const col = fe.classList.toggle('collapsed');
          a.classList.toggle('expanded', !col);
          fe.style.maxHeight = col ? '0' : fe.scrollHeight + 'px';
        }
        return;
      }
      onGroupClick(header.dataset.groupId);
    });
  });
  ct.querySelectorAll('.group-arrow').forEach(a => {
    a.addEventListener('click', e => {
      e.stopPropagation();
      toggleGroupColl(a.closest('.group-item').dataset.groupId);
    });
  });
  ct.querySelectorAll('.group-delete').forEach(b => {
    b.addEventListener('click', e => {
      e.stopPropagation();
      showGroupMenu(b.dataset.groupId);
    });
  });
  ct.querySelectorAll('.group-field-remove').forEach(b => {
    b.addEventListener('click', e => {
      e.stopPropagation();
      rmFieldFromGroup(b.dataset.groupId, b.dataset.field);
    });
  });
  ct.querySelectorAll('[data-action="unhide"]').forEach(b => {
    b.addEventListener('click', e => {
      e.stopPropagation();
      toggleHideField(b.dataset.field);
    });
  });
  ct.querySelectorAll('[data-action="del"]').forEach(b => {
    b.addEventListener('click', async e => {
      e.stopPropagation();
      if (!confirm('确定要删除？')) return;
      await delFieldDB(b.dataset.field);
    });
  });
  setupGroupReorder(ct);
}

async function clearGroupSel() {
  const c = conn();
  c.activeGroupId = null;
  $('#current-group-label').textContent = '全部字段';
  $('#btn-clear-group').style.display = 'none';
  c.currentPage = 1;
  renderGroups();
  queryData();
}

function initGroups() {
  $('#btn-add-group').addEventListener('click', createGroup);
  $('#btn-import-groups').addEventListener('click', importGroups);
  $('#btn-clear-group').addEventListener('click', clearGroupSel);
  $('#groups-tree').addEventListener('dblclick', e => {
    const gn = e.target.closest('.group-name');
    if (!gn) return;
    const gi = gn.closest('.group-item');
    if (!gi || !gi.dataset.groupId) return;
    const cc = conn();
    const g = cc.groups.find(x => x.id === gi.dataset.groupId);
    if (!g) return;
    showModal('重命名分组', () =>
      '<div class="form-group"><label class="form-label">新名称</label>'
      + '<input type="text" id="rename-input" class="form-input" value="' + escHtml(g.name) + '"></div>',
      () => {
        $('#modal-footer').innerHTML = '<button class="btn btn-secondary" id="modal-cancel-btn">取消</button><button class="btn btn-primary" id="modal-confirm-btn">保存</button>';
        $('#modal-cancel-btn').addEventListener('click', hideModal);
        $('#modal-confirm-btn').addEventListener('click', async () => {
          const nv = $('#rename-input').value.trim();
          if (nv) {
            g.name = nv;
            saveLoc(cc);
            renderFields();
            renderGroups();
            if (cc.activeGroupId === gi.dataset.groupId) {
              $('#current-group-label').textContent = nv;
            }
          }
          hideModal();
        });
      }
    );
  });
}

async function onGroupClick(id) {
  const c = conn();
  if (!c) return;
  if (c.activeGroupId === id) {
    c.activeGroupId = null;
    $('#current-group-label').textContent = '全部字段';
    $('#btn-clear-group').style.display = 'none';
  } else {
    c.activeGroupId = id;
    const g = c.groups.find(x => x.id === id);
    $('#current-group-label').textContent = g ? g.name : '分组';
    $('#btn-clear-group').style.display = '';
  }
  c.currentPage = 1;
  renderFields();
  renderGroups();
  queryData();
}

function toggleGroupColl(id) {
  const c = conn();
  const g = c.groups.find(x => x.id === id);
  if (g) {
    g.collapsed = !g.collapsed;
    saveLoc(c);
    renderGroups();
  }
}

async function showGroupMenu(gid) {
  const cc = conn();
  const g = cc.groups.find(x => x.id === gid);
  if (!g) return;
  showModal('分组操作', () =>
    '<div style="display:flex;flex-direction:column;gap:8px;">'
    + '<button class="btn btn-secondary" id="act-rename" style="text-align:left;padding:8px 12px;">✏ 改名</button>'
    + '<button class="btn btn-danger" id="act-delgroup" style="text-align:left;padding:8px 12px;">× 删除分组</button>'
    + '</div>',
    () => {
      $('#modal-footer').innerHTML = '<button class="btn btn-secondary" id="mcc">取消</button>';
      $('#mcc').addEventListener('click', hideModal);
      $('#act-rename').addEventListener('click', () => {
        hideModal();
        showModal('重命名分组', () =>
          '<div class="form-group"><label class="form-label">新名称</label>'
          + '<input type="text" id="rename-input" class="form-input" value="' + escHtml(g.name) + '"></div>',
          () => {
            $('#modal-footer').innerHTML = '<button class="btn btn-secondary" id="mcb">取消</button><button class="btn btn-primary" id="mcs">保存</button>';
            $('#mcb').addEventListener('click', hideModal);
            $('#mcs').addEventListener('click', async () => {
              const nv = $('#rename-input').value.trim();
              if (nv) {
                g.name = nv;
                saveLoc(cc);
                renderFields();
                renderGroups();
                if (cc.activeGroupId === gid) {
                  $('#current-group-label').textContent = nv;
                }
              }
              hideModal();
            });
          }
        );
      });
      $('#act-delgroup').addEventListener('click', () => {
        hideModal();
        delGroup(gid);
      });
    }
  );
}

async function delGroup(id) {
  const c = conn();
  if (!confirm('确定要删除这个分组吗？')) return;
  c.groups = c.groups.filter(g => g.id !== id);
  if (c.activeGroupId === id) {
    c.activeGroupId = null;
    $('#current-group-label').textContent = '全部字段';
    $('#btn-clear-group').style.display = 'none';
    c.currentPage = 1;
    queryData();
  }
  saveLoc(c);
  renderFields();
  renderGroups();
}

async function rmFieldFromGroup(gid, f) {
  const c = conn();
  const g = c.groups.find(x => x.id === gid);
  if (g) {
    g.fields = g.fields.filter(x => x !== f);
    saveLoc(c);
    renderFields();
    renderGroups();
    if (c.activeGroupId === gid) {
      queryData();
    }
  }
}

function createGroup() {
  showModal('新建分组', () =>
    '<div class="form-group"><label class="form-label">分组名称</label>'
    + '<input type="text" id="new-group-name" class="form-input" placeholder="例如：基本信息"></div>',
    () => {
      $('#modal-footer').innerHTML = '<button class="btn btn-secondary" id="modal-cancel-btn">取消</button><button class="btn btn-primary" id="modal-confirm-btn">创建</button>';
      $('#modal-cancel-btn').addEventListener('click', hideModal);
      $('#modal-confirm-btn').addEventListener('click', async () => {
        const c = conn();
        const name = $('#new-group-name').value.trim();
        if (!name) {
          showToast('请输入分组名称', 'error');
          return;
        }
        if (c.groups.some(g => g.name === name)) {
          showToast('分组名称已存在', 'error');
          return;
        }
        c.groups.push({ id: genId(), name, collapsed: false, fields: [] });
        saveLoc(c);
        renderFields();
        renderGroups();
        hideModal();
      });
    }
  );
}

function listExternalGroupSources() {
  // 扫描所有已保存的分组（mongo-view-loc:{url}:{db}:{coll}），
  // 排除当前连接(URL)的分组，返回 [{ key, desc, groups }]
  const cur = conn();
  const sourceList = [];
  const ownPrefix = cur ? 'mongo-view-loc:' + cur.url + ':' : '__none__';
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith('mongo-view-loc:')) continue;
    if (key.startsWith(ownPrefix)) continue; // 同连接(URL)，跳过
    let data;
    try {
      data = JSON.parse(localStorage.getItem(key));
    } catch {
      continue;
    }
    const groups = data && Array.isArray(data.groups) ? data.groups : [];
    if (!groups.length) continue;
    sourceList.push({ key, desc: key.slice('mongo-view-loc:'.length), groups });
  }
  return sourceList;
}

function importGroups() {
  const c = conn();
  if (!c) return;
  const sources = listExternalGroupSources();
  if (!sources.length) {
    showToast('没有找到其他连接的可用分组', 'error');
    return;
  }
  let html = '';
  sources.forEach(s => {
    html += '<div class="import-source">'
      + '<div class="import-source-title" title="' + escHtml(s.desc) + '">出处: ' + escHtml(s.desc) + '</div>';
    for (const g of s.groups) {
      html += '<label class="import-item">'
        + '<input type="checkbox" class="import-grp" data-name="' + escHtml(g.name) + '"'
        + ' data-fields="' + escHtml(JSON.stringify(g.fields || [])) + '"'
        + ' data-collapsed="' + (g.collapsed ? 1 : 0) + '"> '
        + escHtml(g.name) + '</label>';
    }
    html += '</div>';
  });
  showModal('导入分组（来自其他连接）', () =>
    '<p style="color:var(--text-muted);margin-bottom:8px;">勾选要导入的分组，将作为副本复制到当前连接。</p>' + html,
    () => {
      $('#modal-footer').innerHTML = '<button class="btn btn-secondary" id="modal-cancel-btn">取消</button><button class="btn btn-primary" id="modal-confirm-btn">导入所选</button>';
      $('#modal-cancel-btn').addEventListener('click', hideModal);
      $('#modal-confirm-btn').addEventListener('click', () => {
        const cc = conn();
        if (!cc) return;
        const checked = document.querySelectorAll('.import-grp:checked');
        const existing = new Set(cc.groups.map(g => g.name));
        let added = 0, skipped = 0;
        checked.forEach(cb => {
          const name = cb.dataset.name;
          if (existing.has(name)) { skipped++; return; }
          let fields = [];
          try { fields = JSON.parse(cb.dataset.fields || '[]'); } catch {}
          cc.groups.push({ id: genId(), name, collapsed: cb.dataset.collapsed === '1', fields });
          existing.add(name);
          added++;
        });
        saveLoc(cc);
        renderFields();
        renderGroups();
        hideModal();
        showToast('导入 ' + added + ' 个分组' + (skipped ? '，跳过已存在 ' + skipped + ' 个' : ''), added ? 'success' : 'error');
      });
    }
  );
}

function setupGroupReorder(ct) {
  if (_moveSrc) {
    ct.querySelectorAll('.group-field-item').forEach(item => {
      if (item.dataset.field === _moveSrc.field && item.dataset.groupId === _moveSrc.groupId) {
        item.classList.add('moving-source');
      }
    });
  }
  ct.querySelectorAll('.group-field-item').forEach(item => {
    if (!item.dataset.groupId || !item.dataset.field) return;
    if (item.classList.contains('hidden-mgmt-item')) return;
    item.addEventListener('click', function(e) {
      if (e.target.classList.contains('group-field-remove')) return;
      const field = this.dataset.field;
      const gid = this.dataset.groupId;
      if (!_moveSrc) {
        _moveSrc = { groupId: gid, field: field };
        this.classList.add('moving-source');
        showToast('点击目标位置的字段以完成移动', 'success');
        return;
      }
      if (_moveSrc.field === field && _moveSrc.groupId === gid) {
        this.classList.remove('moving-source');
        _moveSrc = null;
        return;
      }
      const c = conn();
      if (!c) return;
      const g = c.groups.find(x => x.id === _moveSrc.groupId);
      if (!g) return;
      const si = g.fields.indexOf(_moveSrc.field);
      const ti = g.fields.indexOf(field);
      if (si < 0 || ti < 0) { _moveSrc = null; return; }
      g.fields.splice(si, 1);
      const nti = g.fields.indexOf(field);
      g.fields.splice(nti, 0, _moveSrc.field);
      saveLoc(c);
      _moveSrc = null;
      renderGroups();
      if (c.activeGroupId === gid) queryData();
    });
  });
}
