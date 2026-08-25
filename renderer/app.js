// renderer/app.js — 入口文件

function init() {
  initModal();
  initToolbar();
  initGroups();
  initTable();
  initGold();
}

async function onReady() {
  await initPersistence();
  init();
  var url = typeof loadLastConn === 'function' ? loadLastConn() : '';
  if (url) {
    document.querySelector('#connection-input').value = url;
    connect();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', onReady);
} else {
  onReady();
}
