/**
 * 显示弹窗
 * @param {string} title - 弹窗标题
 * @param {function} bodyFn - 返回 HTML 字符串的函数
 * @param {function} [footerFn] - 可选，渲染 footer 的函数
 */
function showModal(title, bodyFn, footerFn) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyFn();
  if (footerFn) {
    footerFn();
  } else {
    $('#modal-footer').innerHTML = '';
  }
  $('#modal-overlay').style.display = 'flex';
}

/**
 * 隐藏弹窗
 */
function hideModal() {
  $('#modal-overlay').style.display = 'none';
}

/**
 * 初始化弹窗事件（关闭按钮 + 点击遮罩关闭）
 */
function initModal() {
  $('#modal-close').addEventListener('click', hideModal);
  $('#modal-overlay').addEventListener('click', e => {
    if (e.target === $('#modal-overlay')) hideModal();
  });
}
