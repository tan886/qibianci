import { describe, it, expect } from 'vitest';
import {
  normalizeFabConfig,
  fabSizePx,
  clampPosition,
  snapToEdge,
  ratioFromPixels,
  pixelsFromRatio,
  FAB_SIZES,
} from '../src/ui/fabGeometry.js';

const viewport = { width: 400, height: 800 };

describe('R11 悬浮球几何', () => {
  it('尺寸档位固定且默认中号', () => {
    expect(FAB_SIZES.small).toBeLessThan(FAB_SIZES.medium);
    expect(FAB_SIZES.medium).toBeLessThan(FAB_SIZES.large);
    expect(fabSizePx('unknown')).toBe(FAB_SIZES.medium);
    expect(normalizeFabConfig({}).size).toBe('medium');
  });

  it('非法配置会被收敛到安全范围', () => {
    const config = normalizeFabConfig({
      size: 'huge',
      opacity: 9,
      xRatio: -3,
      yRatio: 8,
      enabled: false,
      showText: false,
    });
    expect(config.size).toBe('medium');
    expect(config.opacity).toBe(1);
    expect(config.xRatio).toBe(0);
    expect(config.yRatio).toBe(1);
    expect(config.enabled).toBe(false);
    expect(config.showText).toBe(false);
  });

  it('拖动越界会被限制在屏幕内', () => {
    const clamped = clampPosition({ x: 9999, y: -50, size: 56, ...viewport, margin: 10 });
    expect(clamped.x).toBe(viewport.width - 56 - 10);
    expect(clamped.y).toBe(10);
  });

  it('松手吸附到最近边缘，纵向位置保留', () => {
    const left = snapToEdge({ x: 40, y: 300, size: 56, ...viewport, margin: 10 });
    expect(left.edge).toBe('left');
    expect(left.x).toBe(10);
    expect(left.y).toBe(300);

    const right = snapToEdge({ x: 330, y: 300, size: 56, ...viewport, margin: 10 });
    expect(right.edge).toBe('right');
    expect(right.x).toBe(viewport.width - 56 - 10);
  });

  it('像素与比例互转可还原位置', () => {
    const ratio = ratioFromPixels({ x: 120, y: 260, size: 56, ...viewport, margin: 10 });
    const px = pixelsFromRatio({ ...ratio, size: 56, ...viewport, margin: 10 });
    expect(Math.round(px.x)).toBe(120);
    expect(Math.round(px.y)).toBe(260);
  });

  it('有安全区时不会顶到刘海或导航条', () => {
    const clamped = clampPosition({
      x: 20,
      y: 790,
      size: 56,
      ...viewport,
      margin: 10,
      safeTop: 30,
      safeBottom: 40,
    });
    expect(clamped.y).toBeGreaterThanOrEqual(40);
    expect(clamped.y).toBeLessThanOrEqual(viewport.height - 56 - 10 - 40);
  });
});
