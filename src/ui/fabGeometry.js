/**
 * 悬浮球纯几何逻辑（可单测，不依赖 DOM）。
 * 位置以“可用区域比例”保存，旋转屏幕或换分辨率后仍能落回合理位置。
 */

export const FAB_SIZES = {
  small: 44,
  medium: 56,
  large: 68,
};

export const FAB_SIZE_LABELS = {
  small: '小号',
  medium: '中号',
  large: '大号',
};

export const DEFAULT_FAB = {
  enabled: true,
  size: 'medium',
  opacity: 0.9,
  showText: true,
  xRatio: 0.92,
  yRatio: 0.72,
  edge: 'right',
};

export function fabSizePx(size) {
  return FAB_SIZES[size] || FAB_SIZES.medium;
}

export function normalizeFabConfig(input = {}) {
  const size = FAB_SIZES[input.size] ? input.size : DEFAULT_FAB.size;
  const opacity = Number(input.opacity);
  const xRatio = Number(input.xRatio);
  const yRatio = Number(input.yRatio);
  return {
    enabled: input.enabled !== false,
    size,
    opacity: Number.isFinite(opacity) ? Math.max(0.3, Math.min(1, opacity)) : DEFAULT_FAB.opacity,
    showText: input.showText !== false,
    xRatio: Number.isFinite(xRatio) ? Math.max(0, Math.min(1, xRatio)) : DEFAULT_FAB.xRatio,
    yRatio: Number.isFinite(yRatio) ? Math.max(0, Math.min(1, yRatio)) : DEFAULT_FAB.yRatio,
    edge: input.edge === 'left' ? 'left' : 'right',
  };
}

/**
 * 把像素坐标限制在安全区域内。
 * safeTop / safeBottom 用于避开刘海与系统导航条。
 */
export function clampPosition({
  x,
  y,
  size,
  width,
  height,
  margin = 8,
  safeTop = 0,
  safeBottom = 0,
}) {
  const maxX = Math.max(margin, width - size - margin);
  const minY = margin + Math.max(0, safeTop);
  const maxY = Math.max(minY, height - size - margin - Math.max(0, safeBottom));
  return {
    x: Math.max(margin, Math.min(maxX, Number(x) || margin)),
    y: Math.max(minY, Math.min(maxY, Number(y) || minY)),
  };
}

/** 松手后吸附到最近的左右边缘，纵向位置保留。 */
export function snapToEdge({ x, y, size, width, height, margin = 8, safeTop = 0, safeBottom = 0 }) {
  const clamped = clampPosition({ x, y, size, width, height, margin, safeTop, safeBottom });
  const center = clamped.x + size / 2;
  const edge = center < width / 2 ? 'left' : 'right';
  const snappedX = edge === 'left' ? margin : Math.max(margin, width - size - margin);
  return { x: snappedX, y: clamped.y, edge };
}

export function ratioFromPixels({ x, y, size, width, height, margin = 8, safeTop = 0, safeBottom = 0 }) {
  const clamped = clampPosition({ x, y, size, width, height, margin, safeTop, safeBottom });
  const minY = margin + Math.max(0, safeTop);
  const maxY = Math.max(minY, height - size - margin - Math.max(0, safeBottom));
  const spanX = Math.max(1, width - size - margin * 2);
  const spanY = Math.max(1, maxY - minY);
  return {
    xRatio: Math.max(0, Math.min(1, (clamped.x - margin) / spanX)),
    yRatio: Math.max(0, Math.min(1, (clamped.y - minY) / spanY)),
  };
}

export function pixelsFromRatio({
  xRatio,
  yRatio,
  size,
  width,
  height,
  margin = 8,
  safeTop = 0,
  safeBottom = 0,
}) {
  const minY = margin + Math.max(0, safeTop);
  const maxY = Math.max(minY, height - size - margin - Math.max(0, safeBottom));
  const spanX = Math.max(1, width - size - margin * 2);
  const spanY = Math.max(1, maxY - minY);
  return {
    x: margin + Math.max(0, Math.min(1, xRatio)) * spanX,
    y: minY + Math.max(0, Math.min(1, yRatio)) * spanY,
  };
}
