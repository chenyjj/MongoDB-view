let _tabsActConn, _tabsDisConn;

function setTabActions(actConnFn, disConnFn) {
  _tabsActConn = actConnFn;
  _tabsDisConn = disConnFn;
}

function renderTabs() {
  const ct = $('#connection-tabs');
  const tb = $('#tabs-bar');
  const cs = Object.values(state.connections);
  if (!cs.length) {
    tb.style.display = 'none';
    return;
  }
  tb.style.display = '';
  let h = '';
  for (const c of cs) {
    const a = c.id === state.activeConnId ? ' active' : '';
    h += '<div class="connection-tab' + a + '" data-conn-id="' + c.id + '">'
      + '<span class="tab-label">' + escHtml(c.label) + '</span>'
      + '<span class="tab-url" title="' + escHtml(c.url) + '">' + escHtml(c.url) + '</span>'
      + '<span class="tab-close" data-conn-id="' + c.id + '">×</span></div>';
  }
  ct.innerHTML = h;
  ct.querySelectorAll('.connection-tab').forEach(t => {
    t.addEventListener('click', e => {
      if (!e.target.classList.contains('tab-close')) _tabsActConn(t.dataset.connId);
    });
  });
  ct.querySelectorAll('.tab-close').forEach(b => {
    b.addEventListener('click', e => {
      e.stopPropagation();
      _tabsDisConn(b.dataset.connId);
    });
  });
}
