/**
 * 统一返回栈（0.19.13）：
 * 管理所有弹窗/底部抽屉/确认框/AI 助手面板的 LIFO 关闭顺序，
 * 并提供路由级父页面映射，解决 Android 侧边返回手势/物理返回键
 * 在打开弹窗或二级页时无反应或“连人带罩一起退”的问题。
 */

const overlayStack = [];
let nextId = 1;

export function pushBackHandler(closeFn) {
  if (typeof closeFn !== 'function') return 0;
  const id = nextId++;
  overlayStack.push({ id, close: closeFn });
  return id;
}

export function removeBackHandler(id) {
  if (!id) return false;
  const idx = overlayStack.findIndex((entry) => entry.id === id);
  if (idx === -1) return false;
  overlayStack.splice(idx, 1);
  return true;
}

export function hasBackHandlers() {
  return overlayStack.length > 0;
}

export function popBackHandler() {
  if (!overlayStack.length) return false;
  const entry = overlayStack.pop();
  try {
    entry.close();
  } catch (err) {
    // 忽略单个浮层关闭异常，保证栈状态干净
  }
  return true;
}

export function closeAllBackHandlers() {
  let count = 0;
  while (overlayStack.length > 0) {
    const entry = overlayStack.pop();
    count += 1;
    try {
      entry.close();
    } catch (err) {
      // 忽略异常继续关闭其余浮层
    }
  }
  return count;
}

const SETTINGS_SUB_ROUTES = new Set([
  'cloud-backup',
  'models',
  'ai-history',
  'ai-performance',
  'diagnostics',
]);

export function resolveParentRoute(route, query = new URLSearchParams()) {
  const r = String(route || '').trim();
  if (!r || r === 'home') return null;
  if (SETTINGS_SUB_ROUTES.has(r)) return 'settings';
  if (r === 'review-session') {
    const isFree = query?.get?.('free') === '1';
    const isMarked = query?.get?.('marked') === '1';
    return (isFree || isMarked) ? 'home' : 'review-list';
  }
  return 'home';
}

export function resetBackStackForTest() {
  overlayStack.length = 0;
  nextId = 1;
}
