import { openAiAssistant } from './aiAssistant.js';
import { getSettings, saveSettings } from '../data/settings.js';
import {
  normalizeFabConfig,
  fabSizePx,
  clampPosition,
  snapToEdge,
  ratioFromPixels,
  pixelsFromRatio,
} from './fabGeometry.js';

let currentFab = null;
let currentApp = null;
let mountToken = 0;

function vibrate(pattern = 10) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch (err) {
    // ignore
  }
}

function buildFab(config) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ai-fab';
  btn.dataset.size = config.size;
  btn.setAttribute('aria-label', 'AI 英语助手，可拖动');
  if (config.showText) btn.textContent = 'AI';
  else btn.innerHTML = '<span class="ai-fab-dot" aria-hidden="true">✦</span>';
  btn.style.opacity = String(config.opacity);
  return btn;
}

export async function mountAiFab(app) {
  const token = (mountToken += 1);
  unmountAiFab();
  currentApp = app;
  let settings;
  try {
    settings = await getSettings();
  } catch (err) {
    settings = {};
  }
  if (token !== mountToken) return;
  let config = normalizeFabConfig(settings.aiFab || {});
  if (!config.enabled) return;

  const btn = buildFab(config);
  document.body.appendChild(btn);
  currentFab = btn;

  const size = fabSizePx(config.size);
  const margin = 10;

  const applyPosition = (nextConfig) => {
    const rect = pixelsFromRatio({
      xRatio: nextConfig.xRatio,
      yRatio: nextConfig.yRatio,
      size,
      width: window.innerWidth,
      height: window.innerHeight,
      margin,
    });
    btn.style.left = `${rect.x}px`;
    btn.style.top = `${rect.y}px`;
    btn.style.width = `${size}px`;
    btn.style.height = `${size}px`;
    btn.style.opacity = String(nextConfig.opacity);
    btn.dataset.edge = nextConfig.edge || 'right';
  };
  applyPosition(config);

  let dragging = false;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let originLeft = 0;
  let originTop = 0;
  let longPressTimer = null;
  let moved = false;

  const clearLongPress = () => {
    if (longPressTimer) clearTimeout(longPressTimer);
    longPressTimer = null;
  };

  const onPointerDown = (event) => {
    if (event.button != null && event.button !== 0) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    originLeft = btn.offsetLeft;
    originTop = btn.offsetTop;
    moved = false;
    dragging = false;
    try { btn.setPointerCapture(pointerId); } catch (err) { /* ignore */ }
    longPressTimer = setTimeout(() => {
      dragging = true;
      btn.classList.add('dragging');
      vibrate(14);
    }, 320);
  };

  const onPointerMove = (event) => {
    if (pointerId == null || event.pointerId !== pointerId) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!dragging && Math.hypot(dx, dy) > 8) {
      moved = true;
      clearLongPress();
      dragging = true;
      btn.classList.add('dragging');
    }
    if (!dragging) return;
    event.preventDefault();
    const clamped = clampPosition({
      x: originLeft + dx,
      y: originTop + dy,
      size,
      width: window.innerWidth,
      height: window.innerHeight,
      margin,
    });
    btn.style.left = `${clamped.x}px`;
    btn.style.top = `${clamped.y}px`;
  };

  const finishDrag = async (event) => {
    if (pointerId == null) return;
    const wasDragging = dragging;
    const wasMoved = moved;
    clearLongPress();
    try { btn.releasePointerCapture(pointerId); } catch (err) { /* ignore */ }
    pointerId = null;
    dragging = false;
    btn.classList.remove('dragging');
    if (!wasDragging && !wasMoved) {
      openAiAssistant(currentApp, currentApp?.aiContext || null);
      return;
    }
    const snapped = snapToEdge({
      x: btn.offsetLeft,
      y: btn.offsetTop,
      size,
      width: window.innerWidth,
      height: window.innerHeight,
      margin,
    });
    const ratio = ratioFromPixels({
      x: snapped.x,
      y: snapped.y,
      size,
      width: window.innerWidth,
      height: window.innerHeight,
      margin,
    });
    config = normalizeFabConfig({ ...config, ...ratio, edge: snapped.edge });
    btn.style.left = `${snapped.x}px`;
    btn.style.top = `${snapped.y}px`;
    btn.dataset.edge = snapped.edge;
    try {
      await saveSettings({ aiFab: config });
    } catch (err) {
      // 保存失败不影响本次拖动
    }
  };

  btn.addEventListener('pointerdown', onPointerDown);
  btn.addEventListener('pointermove', onPointerMove);
  btn.addEventListener('pointerup', finishDrag);
  btn.addEventListener('pointercancel', finishDrag);
  btn.addEventListener('contextmenu', (event) => event.preventDefault());

  const onResize = () => {
    if (dragging) return;
    applyPosition(config);
  };
  window.addEventListener('resize', onResize);
  btn._aiFabCleanup = () => window.removeEventListener('resize', onResize);
}

export function unmountAiFab() {
  if (currentFab) {
    try { currentFab._aiFabCleanup?.(); } catch (err) { /* ignore */ }
    currentFab.remove();
    currentFab = null;
  }
  currentApp = null;
}

/** 设置页修改悬浮球参数后调用，立即生效。 */
export async function refreshAiFab(app) {
  unmountAiFab();
  if (app) await mountAiFab(app);
}

/** 若当前页已挂载悬浮球，立即套用最新设置（不改变是否挂载的页面策略）。 */
export async function updateAiFabAppearance() {
  if (!currentFab) return;
  let settings;
  try {
    settings = await getSettings();
  } catch (err) {
    return;
  }
  const config = normalizeFabConfig(settings.aiFab || {});
  if (!config.enabled) {
    unmountAiFab();
    return;
  }
  const size = fabSizePx(config.size);
  const margin = 10;
  const rect = pixelsFromRatio({
    xRatio: config.xRatio,
    yRatio: config.yRatio,
    size,
    width: window.innerWidth,
    height: window.innerHeight,
    margin,
  });
  currentFab.dataset.size = config.size;
  currentFab.style.left = `${rect.x}px`;
  currentFab.style.top = `${rect.y}px`;
  currentFab.style.width = `${size}px`;
  currentFab.style.height = `${size}px`;
  currentFab.style.opacity = String(config.opacity);
  if (config.showText) currentFab.textContent = 'AI';
  else currentFab.innerHTML = '<span class="ai-fab-dot" aria-hidden="true">✦</span>';
}

export function setAiContext(app, context) {
  if (app) app.aiContext = context;
}

export function setWordAiContext(app, word, {
  sentence = false,
  track = null,
  part = 0,
  stage = null,
  phase = '',
} = {}) {
  if (!app) return;
  const bankName = track?.plan?.bankName || track?.name || '';
  app.aiContext = {
    kind: sentence ? 'sentence' : 'word',
    bankName,
    part,
    stage,
    phase,
    word: sentence ? '' : (word?.word || ''),
    sentence: sentence ? (word?.word || '') : '',
    translation: sentence ? (word?.meaning || '') : '',
    meaning: sentence ? '' : (word?.meaning || ''),
    phonetic: sentence ? '' : (word?.phonetic || ''),
    pos: sentence ? '' : (word?.pos || ''),
    wordId: word?.id || '',
  };
}
