import { pushBackHandler, removeBackHandler } from './backStack.js';

export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

let toastTimer = 0;

export function toast(message, duration = 2200) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

export function formatRemaining(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '现在';
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.ceil(minutes / 60);
  if (hours < 24) return `${hours} 小时`;
  return `${Math.ceil(hours / 24)} 天`;
}

export function formatClock(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function openSheet({ title, subtitle = '', body, footer = '', onClose } = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'sheet-backdrop';
  overlay.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-grip"></div>
      <div class="sheet-head">
        <div class="sheet-head-text">
          <div class="sheet-title">${esc(title)}</div>
          ${subtitle ? `<div class="sheet-sub">${esc(subtitle)}</div>` : ''}
        </div>
        <button class="sheet-close" type="button" aria-label="关闭">✕</button>
      </div>
      <div class="sheet-content"></div>
      ${footer ? '<div class="sheet-footer"></div>' : ''}
    </div>
  `;
  const content = overlay.querySelector('.sheet-content');
  if (typeof body === 'string') content.innerHTML = body;
  else if (body) content.appendChild(body);

  const footerEl = overlay.querySelector('.sheet-footer');
  if (footerEl) footerEl.innerHTML = footer;

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('open'));

  const sheetEl = overlay.querySelector('.sheet');
  const dragHandle = overlay.querySelector('.sheet-head');
  const gripEl = overlay.querySelector('.sheet-grip');

  let closed = false;
  let backToken = 0;
  const close = () => {
    if (closed) return;
    closed = true;
    if (backToken) {
      removeBackHandler(backToken);
      backToken = 0;
    }
    overlay.classList.remove('open');
    setTimeout(() => overlay.remove(), 220);
    onClose?.();
  };
  backToken = pushBackHandler(() => close());

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  overlay.querySelector('.sheet-close').addEventListener('click', close);

  // #12 底部抽屉手势：支持下拉跟手关闭、上拉半屏/全屏两档切换
  let dragging = false;
  let startY = 0;
  let deltaY = 0;
  const startDrag = (e) => {
    if (e.target.closest('.sheet-close')) return;
    dragging = true;
    startY = e.clientY;
    deltaY = 0;
    sheetEl.classList.add('dragging');
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const moveDrag = (e) => {
    if (!dragging) return;
    deltaY = e.clientY - startY;
    if (deltaY > 0) {
      sheetEl.style.transform = `translateY(${deltaY}px)`;
    } else {
      sheetEl.style.transform = `translateY(${Math.max(-24, deltaY * 0.25)}px)`;
    }
  };
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    sheetEl.classList.remove('dragging');
    const threshold = Math.min(120, Math.max(72, sheetEl.offsetHeight * 0.28));
    if (deltaY < -44) {
      sheetEl.style.transform = '';
      sheetEl.classList.add('sheet-expanded');
    } else if (deltaY > threshold) {
      if (sheetEl.classList.contains('sheet-expanded')) {
        sheetEl.style.transform = '';
        sheetEl.classList.remove('sheet-expanded');
      } else {
        sheetEl.style.transform = '';
        close();
      }
    } else {
      sheetEl.style.transform = '';
    }
  };

  [gripEl, dragHandle].forEach((el) => {
    if (!el) return;
    el.addEventListener('pointerdown', startDrag);
    el.addEventListener('pointermove', moveDrag);
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
  });

  return {
    overlay,
    content,
    footer: footerEl,
    close,
  };
}

export function confirmDialog({
  title,
  message,
  confirmText = '确定',
  cancelText = '取消',
  danger = false,
}) {
  return new Promise((resolve) => {
    let settled = false;
    const body = document.createElement('div');
    body.innerHTML = `<p class="dialog-message">${esc(message)}</p>`;
    const footer = `
      <button class="btn-ghost" type="button" data-cancel>${esc(cancelText)}</button>
      <button class="${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-ok>${esc(confirmText)}</button>
    `;
    const sheet = openSheet({
      title,
      body,
      footer,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    });
    sheet.footer.querySelector('[data-cancel]').addEventListener('click', () => sheet.close());
    sheet.footer.querySelector('[data-ok]').addEventListener('click', () => {
      if (settled) return;
      settled = true;
      sheet.close();
      resolve(true);
    });
  });
}
