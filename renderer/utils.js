/**
 * 查询单个元素
 * @param {string} selector - CSS 选择器
 * @returns {Element|null}
 */
function $(selector) {
  return document.querySelector(selector);
}

/**
 * 查询所有匹配元素
 * @param {string} selector - CSS 选择器
 * @returns {NodeListOf<Element>}
 */
function $$(selector) {
  return document.querySelectorAll(selector);
}

/**
 * HTML 转义，防止 XSS
 * @param {*} s - 需要转义的值
 * @returns {string}
 */
function escHtml(s) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(s).replace(/[&<>"']/g, c => map[c]);
}

/**
 * 获取嵌套对象属性，支持 a.b.c 路径
 * @param {object} obj - 目标对象
 * @param {string} path - 属性路径（用 . 分隔）
 * @returns {*} 属性值，路径无效时返回 undefined
 */
function getNested(obj, path) {
  if (!path.includes('.')) return obj[path];
  return path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), obj);
}

/**
 * 格式化单元格值
 * @param {*} v - 原始值
 * @returns {string} 格式化后的 HTML 字符串
 */
function formatCell(v) {
  if (v == null) return '';
  if (typeof v === 'object')
    return '<span style=color:var(--warning);>' + escHtml(JSON.stringify(v)) + '</span>';
  if (typeof v === 'number' && v > 1000000000 && v < 2000000000) {
    const d = new Date(v * 1000);
    const pad = n => String(n).padStart(2, '0');
    return '<span style=color:var(--text-secondary);>' +
      d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + '</span>';
  }
  if (typeof v === 'boolean')
    return '<span style=color:var(--accent);>' + v + '</span>';
  return escHtml(String(v));
}

/**
 * 将 “YYYY-MM-DD[ HH:MM[:SS]]” 等时间字符串解析为 Unix 秒（时间戳）。
 * 与 formatCell 的本地时间显示保持一致，保证“显示→编辑→回写”往返不漂移。
 * 兼容格式：2026-08-25、2026-08-25 14:30、2026-08-25 14:30:06、2026-08-25T14:30
 * @param {string} s - 时间字符串
 * @returns {number|null} Unix 秒；格式无效返回 null
 */
function parseLocalTs(s) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(String(s).trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const hh = m[4] !== undefined ? +m[4] : 0;
  const mm = m[5] !== undefined ? +m[5] : 0;
  const ss = m[6] !== undefined ? +m[6] : 0;
  const t = new Date(y, mo - 1, d, hh, mm, ss).getTime() / 1000;
  return Number.isFinite(t) ? Math.floor(t) : null;
}

/**
 * 显示 toast 通知
 * @param {string} message - 通知内容
 * @param {string} type - 类型（success / error）
 */
function showToast(message, type) {
  const old = $('.toast');
  if (old) old.remove();
  const el = document.createElement('div');
  el.className = 'toast toast-' + type;
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2500);
}

/**
 * 生成唯一 ID
 * @returns {string}
 */
function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/**
 * 从 URL 生成可读标签
 * @param {string} url - MongoDB 连接地址
 * @returns {string} 可读标签
 */
function makeLabel(url) {
  let m;
  if (/localhost|127\.0\.0\.1/i.test(url)) return '本机';
  if ((m = url.match(/@([^:/]+)/))) {
    return /^\d+\.\d+\.\d+\.\d+$/.test(m[1]) ? 'IP_' + m[1].split('.').pop() : m[1];
  }
  if ((m = url.match(/\/\/([^:/]+)/))) {
    if (m[1] === 'localhost' || m[1] === '127.0.0.1') return '本机';
    return /^\d+\.\d+\.\d+\.\d+$/.test(m[1]) ? 'IP_' + m[1].split('.').pop() : m[1];
  }
  return '连接';
}

/**
 * 生成 localStorage key
 * @param {object} conn - 连接对象（需包含 url, dbName, collectionName）
 * @param {string} suffix - key 后缀
 * @returns {string}
 */
function sKey(conn, suffix) {
  return 'mongo-view-' + suffix + ':' + conn.url + ':' + conn.dbName + ':' + conn.collectionName;
}
