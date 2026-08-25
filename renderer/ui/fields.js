let _delegated = false;

function renderFields() {
  const c = conn();
  const ct = $('#fields-list');
  if (!c || !c.fields.length) {
    ct.innerHTML = '<div class="empty-hint">请先选择集合</div>';
    $('#field-count').textContent = '0';
    return;
  }
  const vis = c.fields.filter(f => !c.hiddenFields.includes(f)).length;
  $('#field-count').textContent = vis + (c.hiddenFields.length ? '/' + c.fields.length : '');
  let h = '';
  for (const f of c.fields) {
    const hid = c.hiddenFields.includes(f);
    if (hid && !c.showHidden) continue;
    const ing = c.activeGroupId
      ? (c.groups.find(g => g.id === c.activeGroupId)?.fields.includes(f) || false)
      : c.groups.some(g => g.fields.includes(f));
    h += '<div class="field-item' + (hid ? ' hidden-field' : '') + '" data-field="' + escHtml(f) + '">'
      + '<span class="field-icon">▸</span>'
      + '<span class="field-name" title="' + escHtml(f) + '">' + escHtml(f) + '</span>'
      + '<span class="field-check' + (ing ? ' checked' : '') + '" data-field="' + escHtml(f) + '">✓</span>'
      + '<span class="field-hide" data-field="' + escHtml(f) + '" title="' + (hid ? '取消隐藏' : '隐藏字段') + '">'
      + (hid ? '👁' : '×') + '</span></div>';
  }
  ct.innerHTML = h;
  if (!_delegated) {
    _delegated = true;
    ct.addEventListener('click', e => {
      const check = e.target.closest('.field-check');
      if (check) {
        e.stopPropagation();
        toggleField(check.dataset.field);
        return;
      }
      const hide = e.target.closest('.field-hide');
      if (hide) {
        e.stopPropagation();
        showFieldAct(hide.dataset.field);
      }
    });
  }
}

async function toggleField(f) {
  const c = conn();
  if (!c) return;
  if (c.activeGroupId) {
    const g = c.groups.find(x => x.id === c.activeGroupId);
    if (g) {
      const i = g.fields.indexOf(f);
      if (i >= 0) g.fields.splice(i, 1);
      else g.fields.push(f);
    }
    saveLoc(c);
    renderFields();
    renderGroups();
    queryData();
    return;
  }
  const eg = c.groups.find(g => g.fields.includes(f));
  if (eg) {
    eg.fields = eg.fields.filter(x => x !== f);
  } else {
    if (!c.groups.length) {
      showToast('请先创建一个分组', 'error');
      return;
    }
    if (c.groups.length === 1) {
      c.groups[0].fields.push(f);
    } else {
      showGroupPicker(f);
      return;
    }
  }
  saveLoc(c);
  renderFields();
  renderGroups();
}

function showFieldAct(f) {
  showModal('字段操作: ' + f, () =>
    '<div style="display:flex;flex-direction:column;gap:8px;">'
    + '<button class="btn btn-secondary" id="act-hide" style="text-align:left;padding:8px 12px;">👁 隐藏字段（仅界面隐藏）</button>'
    + '<button class="btn btn-danger" id="act-del" style="text-align:left;padding:8px 12px;">🗑 从数据库删除此字段</button>'
    + '<button class="btn btn-secondary" id="act-clr" style="text-align:left;padding:8px 12px;">✖ 清空此字段所有值</button>'
    + '</div>',
    () => {
      $('#modal-footer').innerHTML = '<button class="btn btn-secondary" id="modal-cancel-btn">取消</button>';
      $('#modal-cancel-btn').addEventListener('click', hideModal);
      $('#act-hide').addEventListener('click', () => { hideModal(); toggleHideField(f); });
      $('#act-del').addEventListener('click', async () => {
        hideModal();
        if (!confirm('确定要从数据库中永久删除字段 "' + f + '" 的所有数据？')) return;
        await delFieldDB(f);
      });
      $('#act-clr').addEventListener('click', async () => {
        hideModal();
        if (!confirm('确定要将字段 "' + f + '" 的所有值清空为 null？')) return;
        await clrFieldDB(f);
      });
    }
  );
}

async function clrFieldDB(f) {
  const c = conn();
  if (!c) return;
  try {
    let filter = {};
    const text = c.filterText.trim();
    if (text) {
      const vis = getVis(c);
      if (vis.length) filter = { $or: vis.map(x => ({ [x]: { $regex: text, $options: 'i' } })) };
    }
    const r = await api.clearField(c.id, c.dbName, c.collectionName, f, filter);
    if (r.success) {
      showToast('字段 "' + f + '" 已清空（影响 ' + r.modifiedCount + ' 条文档）', 'success');
      queryData();
    } else {
      showToast('清空失败: ' + r.error, 'error');
    }
  } catch (e) {
    showToast('清空失败: ' + e.message, 'error');
  }
}

function showGroupPicker(f) {
  showModal('选择分组', () => {
    const c = conn();
    let h = '<p style="color:var(--text-secondary);margin-bottom:10px;">将字段 "<strong>' + escHtml(f) + '</strong>" 添加到哪个分组？</p>';
    for (const g of c.groups) {
      h += '<div class="field-item" style="padding:8px 12px;cursor:pointer;" data-group-id="' + g.id + '"><span>' + escHtml(g.name) + '</span></div>';
    }
    return h;
  }, () => {
    $('#modal-body').querySelectorAll('.field-item').forEach(item => {
      item.addEventListener('click', async () => {
        const c = conn();
        const g = c.groups.find(x => x.id === item.dataset.groupId);
        if (g && !g.fields.includes(f)) {
          g.fields.push(f);
          saveLoc(c);
          renderFields();
          renderGroups();
          if (c.activeGroupId) {
            queryData();
          }
        }
        hideModal();
      });
    });
  });
}
