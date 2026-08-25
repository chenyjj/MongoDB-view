function getGoldCfg() {
  const c = conn();
  const key = c ? 'mongo-view-gold-cfg:' + c.url : null;
  if (!key) return { fieldId: '', goldPrice: 500 };
  try {
    const r = localStorage.getItem(key);
    return r ? JSON.parse(r) : { fieldId: '', goldPrice: 500 };
  } catch {
    return { fieldId: '', goldPrice: 500 };
  }
}

function saveGoldCfg(cfg) {
  const c = conn();
  const key = c ? 'mongo-view-gold-cfg:' + c.url : null;
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(cfg));
  } catch (e) {}
}

function getPeriod7am() {
  const n = new Date();
  const b = new Date(n.getFullYear(), n.getMonth(), n.getDate(), 7, 0, 0, 0);
  return n.getHours() < 7 ? b.getTime() / 1000 - 86400 : b.getTime() / 1000;
}

function calcTodayInc(fieldId, docId, currentValue) {
  if (!fieldId || !docId) return 0;
  const all = getAllDocSnaps(fieldId);
  const boundary = getPeriod7am();
  let pe = null;
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].ts < boundary) {
      pe = all[i];
      break;
    }
  }
  if (!pe) return currentValue;
  if (pe.docs) {
    const pv = pe.docs[String(docId)];
    if (pv !== undefined) {
      return currentValue - pv;
    }
  }
  const pv2 = getDocVals(fieldId);
  if (pv2) {
    const r = pv2[String(docId)];
    if (r !== undefined) {
      return currentValue - r;
    }
  }
  return 0;
}

function calcPrevSnap(doc) {
  const cfg = getGoldCfg();
  if (!cfg.fieldId) return null;
  const all = getAllDocSnaps(cfg.fieldId);
  const boundary = getPeriod7am();
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].ts < boundary) {
      const e = all[i];
      if (e.docs) {
        const pv = e.docs[String(doc._id)];
        return pv !== undefined ? pv : null;
      }
      const pv2 = getDocVals(cfg.fieldId);
      if (pv2) {
        const r = pv2[String(doc._id)];
        return r !== undefined ? r : null;
      }
      return null;
    }
  }
  return null;
}

function saveDocSnap(fieldId, docsMap, total) {
  const k = getDocSnapKey(fieldId);
  if (!k) return;
  const all = getAllDocSnaps(fieldId);
  const now = Math.floor(Date.now() / 1000);
  const p7 = getPeriod7am();
  const ei = all.findIndex(s => s.ts >= p7);
  const entry = { ts: now, total, docs: docsMap };
  if (ei >= 0) {
    all[ei] = entry;
  } else {
    all.push(entry);
  }
  const trimmed = all.length > 60 ? all.slice(all.length - 60) : all;
  try {
    localStorage.setItem(k, JSON.stringify(trimmed));
  } catch (e) {}
}

function getDocVals(fieldId) {
  const k = getDocValsKey(fieldId);
  if (!k) return null;
  try {
    const r = localStorage.getItem(k);
    return r ? JSON.parse(r) : null;
  } catch {
    return null;
  }
}

function saveDocVals(fieldId, vals) {
  if (!fieldId) return;
  const k = getDocValsKey(fieldId);
  if (!k) return;
  try {
    localStorage.setItem(k, JSON.stringify(vals));
  } catch (e) {}
}

async function updateGold() {
  const c = conn();
  if (!c || !c.collectionName) return;
  const cfg = getGoldCfg();
  if (!cfg.fieldId) return;
  try {
    const sum = await api.aggregateSum(c.id, c.dbName, c.collectionName, cfg.fieldId);
    if (!sum || !sum.success) return;
    const curTotal = Number(sum.total) || 0;
    $('#stats-total').textContent = curTotal.toLocaleString();
    const docSnaps = {};
    try {
      const fv = await api.listFieldValues(c.id, c.dbName, c.collectionName, cfg.fieldId);
      if (fv && fv.success && Array.isArray(fv.docs)) {
        for (const d of fv.docs) {
          if (typeof d.val === 'number') docSnaps[d._id] = d.val;
        }
      }
    } catch (e) {}
    saveDocSnap(cfg.fieldId, docSnaps, curTotal);
    window.__pdv = { fid: cfg.fieldId, snaps: docSnaps };
    const boundary = getPeriod7am();
    const prevTotal = getPrevTotal(cfg.fieldId, boundary);
    const todayNew = prevTotal !== null ? curTotal - prevTotal : curTotal;
    $('#stats-new').textContent = todayNew.toLocaleString();
    const price = parseFloat(cfg.goldPrice) || 500;
    const val = price > 0 ? curTotal / price : 0;
    $('#stats-value').textContent = val.toFixed(2);
  } catch (e) {}
}

function initStats() {
  const c = conn();
  if (!c || !c.collectionName) {
    $('#stats-bar').style.display = 'none';
    return;
  }
  $('#stats-bar').style.display = '';
  const sel = $('#stats-field-select');
  const cfg = getGoldCfg();
  sel.innerHTML = '<option value="">-- 选择金钱字段 --</option>';
  for (const f of c.fields) {
    const o = document.createElement('option');
    o.value = f;
    o.textContent = f;
    if (f === cfg.fieldId) o.selected = true;
    sel.appendChild(o);
  }
  $('#stats-gold-price').value = cfg.goldPrice;
  updateGold();
}

function initGold() {
  $('#stats-field-select').addEventListener('change', () => {
    const cfg = getGoldCfg();
    cfg.fieldId = $('#stats-field-select').value;
    saveGoldCfg(cfg);
    updateGold();
  });
  $('#stats-gold-price').addEventListener('change', () => {
    const cfg = getGoldCfg();
    cfg.goldPrice = parseFloat($('#stats-gold-price').value) || 500;
    saveGoldCfg(cfg);
    updateGold();
  });
}

function getAllDocSnaps(fieldId) {
  const k = getDocSnapKey(fieldId);
  if (!k) return [];
  try {
    const r = localStorage.getItem(k);
    return r ? JSON.parse(r) : [];
  } catch {
    return [];
  }
}

function getDocSnapKey(fieldId) {
  const c = conn();
  return c && fieldId ? 'mongo-view-gold-snapdocs:' + c.url + ':' + fieldId : null;
}

function getDocValsKey(fieldId) {
  const c = conn();
  return c && fieldId ? 'mongo-view-gold-docvals:' + c.url + ':' + fieldId : null;
}

function getPrevTotal(fieldId, boundary) {
  const all = getAllDocSnaps(fieldId);
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].ts < boundary && all[i].total !== undefined) {
      return all[i].total;
    }
  }
  return null;
}
