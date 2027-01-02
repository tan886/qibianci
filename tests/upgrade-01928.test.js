import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { CoolApkDockSim } from '../src/ui/liquidGlass.js';
import { stepCriticalPager } from '../src/ui/home.js';

describe('v0.19.28 记忆检测排版重构 + 长按调序去手柄 + 首页切换防晃动与无瞬移过渡', () => {
  it('uses smooth critically-damped pursuit spring when dragging/long-pressing on bottom glass dock (no 1-frame teleport)', () => {
    const sim = new CoolApkDockSim(360, 1); // start on 句子 (x = 270)
    const startX = sim.S.x;
    expect(startX).toBe(270);

    // 模拟在句子页按住左半边「单词」并触发长按/拖动（目标 x = 90）
    sim.press(90);
    sim.step(1 / 60);
    const firstFrameX = sim.S.x;
    // 第一帧绝不瞬移到 90，而是平滑向左移动了一小段
    expect(firstFrameX).toBeLessThan(startX);
    expect(firstFrameX).toBeGreaterThan(200);
    expect(sim.view().down).toBe(true);
    expect(sim.view().externalScrub).toBe(false);

    // 中间帧连续过渡到目标附近
    for (let i = 0; i < 25; i += 1) sim.step(1 / 60);
    expect(sim.S.x).toBeGreaterThan(88);
    expect(sim.S.x).toBeLessThan(110);

    // 来回拖回「句子」方向同样连续过渡
    sim.move(270);
    sim.step(1 / 60);
    expect(sim.S.x).toBeGreaterThan(90);
    expect(sim.S.x).toBeLessThan(200);
    for (let i = 0; i < 30; i += 1) sim.step(1 / 60);
    expect(sim.S.x).toBeGreaterThan(255);

    // 松手仍保留欠阻尼吸附并最终收敛
    const idx = sim.release();
    expect(idx).toBe(1);
    for (let i = 0; i < 180; i += 1) sim.step(1 / 60);
    expect(sim.isSettled()).toBe(true);
    expect(Math.abs(sim.S.x - 270)).toBeLessThan(0.5);
  });

  it('glides upper home pager with zero overshoot and strictly clamps within [0, 1]', () => {
    // 0 -> 1
    let s = { value: 0, velocity: 0, target: 1, stiffness: 300 };
    let maxVal = -Infinity;
    let minVal = Infinity;
    for (let i = 0; i < 180; i += 1) {
      const next = stepCriticalPager(s, 1 / 60);
      maxVal = Math.max(maxVal, next.value);
      minVal = Math.min(minVal, next.value);
      s = { ...s, value: next.value, velocity: next.velocity };
      if (next.settled) break;
    }
    expect(minVal).toBeGreaterThanOrEqual(0);
    expect(maxVal).toBeLessThanOrEqual(1);
    expect(s.value).toBe(1);

    // 1 -> 0
    s = { value: 1, velocity: 0, target: 0, stiffness: 300 };
    maxVal = -Infinity;
    minVal = Infinity;
    for (let i = 0; i < 180; i += 1) {
      const next = stepCriticalPager(s, 1 / 60);
      maxVal = Math.max(maxVal, next.value);
      minVal = Math.min(minVal, next.value);
      s = { ...s, value: next.value, velocity: next.velocity };
      if (next.settled) break;
    }
    expect(minVal).toBeGreaterThanOrEqual(0);
    expect(maxVal).toBeLessThanOrEqual(1);
    expect(s.value).toBe(0);
  });

  it('fixes .mc-hard-banner vertical layout, locks horizontal overflow, and unifies timeout card', () => {
    const css = readFileSync(resolve('src/styles.css'), 'utf8');
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');

    expect(css).toMatch(/\.mc-check-page\s*\{[\s\S]*?overflow-x:\s*hidden;/);
    expect(css).toMatch(/\.mc-hard-banner\s*\{[\s\S]*?flex-direction:\s*column;[\s\S]*?align-items:\s*stretch;/);
    expect(css).toContain('.mc-hard-top-row');
    expect(css).toContain('.mc-time-card');
    expect(css).toContain('.mc-time-scope-tab');

    expect(mcJs).toContain('mc-hard-top-row');
    expect(mcJs).toContain('mc-hard-stat-line');
    expect(mcJs).toContain('data-time-tab="unit"');
    expect(mcJs).toContain('data-time-tab="hard"');
    expect(mcJs).toContain('data-time-tab-sec=');
    expect(mcJs).toContain('activeTimeScope');
  });

  it('removes 6-dot drag handle from bank switcher and keeps safe optional handleSelector guard', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const dragJs = readFileSync(resolve('src/ui/dragReorder.js'), 'utf8');

    expect(homeJs).not.toContain('data-drag-handle');
    expect(homeJs).not.toContain('bank-drag-handle');
    expect(homeJs).not.toContain('⠿');
    expect(homeJs).toContain('handleSelector: null');
    expect(homeJs).toContain('longPressMs: 260');
    expect(homeJs).toContain('长按任意词库卡片即可上下拖动排序');
    expect(dragJs).toContain('Boolean(handleSelector && e.target.closest?.(handleSelector))');
  });

  it('keeps home pager decoupled from dock overshoot and supports relative active-slot drag', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const lgJs = readFileSync(resolve('src/ui/liquidGlass.js'), 'utf8');

    expect(homeJs).toContain('createHomePagerMotion');
    expect(homeJs).toContain('stepCriticalPager');
    expect(homeJs).toContain('pagerMotion?.syncFromDock(progress, view)');
    expect(lgJs).toContain('pressedOnActive');
    expect(lgJs).toContain('pressAnchorGlassX');
    expect(lgJs).toContain('longPressTimer');
  });

  it('keeps version synced at 0.19.28 / versionCode 48 across all 3 locations', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    expect(pkg.version).toMatch(/^0\.19\.\d+$/);
    expect(gradle.match(/versionName\s+"([^"]+)"/)?.[1]).toBe(pkg.version);
    expect(diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1]).toBe(pkg.version);
    expect(Number(gradle.match(/versionCode\s+(\d+)/)?.[1])).toBeGreaterThanOrEqual(48);
  });
});
