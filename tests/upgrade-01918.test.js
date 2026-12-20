import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { computeNonlinearScrollVelocity } from '../src/ui/dragReorder.js';
import { CoolApkDockSim, COOLAPK_DOCK_DEF } from '../src/ui/liquidGlass.js';

describe('0.19.18 portal drag-reorder, nonlinear edge auto-scroll & CoolApk WebGL Liquid Glass dock', () => {
  it('computes nonlinear edge auto-scroll velocity accurately', () => {
    const scrollerRect = { top: 100, bottom: 700, height: 600 };

    // 中间安全区不滚动
    expect(computeNonlinearScrollVelocity(400, scrollerRect, { edgeThresholdPx: 76 })).toBe(0);
    expect(computeNonlinearScrollVelocity(176, scrollerRect, { edgeThresholdPx: 76 })).toBe(0);
    expect(computeNonlinearScrollVelocity(624, scrollerRect, { edgeThresholdPx: 76 })).toBe(0);

    // 上边缘：负值向上滚；下边缘：正值向下滚
    const upSlow = computeNonlinearScrollVelocity(100 + 76 * 0.7, scrollerRect, { edgeThresholdPx: 76 });
    const upFast = computeNonlinearScrollVelocity(100 + 76 * 0.1, scrollerRect, { edgeThresholdPx: 76 });
    expect(upSlow).toBeLessThan(0);
    expect(upFast).toBeLessThan(upSlow);

    const downSlow = computeNonlinearScrollVelocity(700 - 76 * 0.7, scrollerRect, { edgeThresholdPx: 76 });
    const downFast = computeNonlinearScrollVelocity(700 - 76 * 0.1, scrollerRect, { edgeThresholdPx: 76 });
    expect(downSlow).toBeGreaterThan(0);
    expect(downFast).toBeGreaterThan(downSlow);

    // 验证非线性加速：t=0.9 相对 t=0.3 增速显著高于 3 倍线性比例
    const excessSlow = downSlow - 90;
    const excessFast = downFast - 90;
    expect(excessFast / excessSlow).toBeGreaterThan(6);
  });

  it('portals dragged bank card to document.body with GPU translate3d, no rotation, and independent sheet scroll container', () => {
    const dragJs = readFileSync(resolve('src/ui/dragReorder.js'), 'utf8');
    const css = readFileSync(resolve('src/styles.css'), 'utf8');

    expect(dragJs).toContain('document.body.appendChild(item)');
    expect(dragJs).toContain('computeNonlinearScrollVelocity');
    expect(dragJs).toContain('touchmove');
    expect(dragJs).toContain('flipTokens');
    expect(dragJs).toContain('is-autoscroll-up');
    expect(dragJs).toContain('is-autoscroll-down');

    // .sheet 固定头尾，.sheet-content 独立滚动
    expect(css).toMatch(/\.sheet\s*\{[\s\S]*?display:\s*flex;[\s\S]*?flex-direction:\s*column;[\s\S]*?overflow:\s*hidden;/);
    expect(css).toMatch(/\.sheet-content\s*\{[\s\S]*?overflow-y:\s*auto;/);

    // 移除生硬常驻倾角 rotate(1.2deg)
    expect(css).not.toContain('rotate(1.2deg)');
    expect(css).toContain('.sheet-content.is-autoscroll-down');
  });

  it('simulates CoolApk dock spring pop-out lens, velocity stretch, and underdamped overshoot snap', () => {
    const sim = new CoolApkDockSim(360, 0);
    expect(sim.slotX(0)).toBe(90);
    expect(sim.slotX(1)).toBe(270);

    // 按下后透镜迅速膨胀并凸出底栏高度（60px -> >70px）
    sim.press(90);
    for (let i = 0; i < 20; i += 1) sim.step(1 / 60);
    const pressedView = sim.view();
    expect(pressedView.lensA).toBeGreaterThan(0.8);
    expect(pressedView.lensH).toBeGreaterThan(COOLAPK_DOCK_DEF.barH + 10);

    // 快速拖动引发水平拉长
    sim.move(260);
    for (let i = 0; i < 3; i += 1) sim.step(1 / 60);
    const dragView = sim.view();
    expect(dragView.lensW).toBeGreaterThan(sim.lensW);

    // 松手后产生轻微过冲（超过目标 270px），最终准确收敛到第 2 栏（索引 1）
    const targetIdx = sim.release();
    expect(targetIdx).toBe(1);
    let maxX = -Infinity;
    for (let i = 0; i < 180; i += 1) {
      sim.step(1 / 60);
      if (sim.S.x > maxX) maxX = sim.S.x;
    }
    expect(maxX).toBeGreaterThan(sim.slotX(1));
    expect(Math.abs(sim.S.x - sim.slotX(1))).toBeLessThan(0.5);
    expect(sim.isSettled()).toBe(true);
    expect(sim.view().lensA).toBeLessThan(0.01);
  });

  it('renders full-width CoolApk WebGL Liquid Glass dock (16px side margins) with optics and zero ghosting', () => {
    const lgJs = readFileSync(resolve('src/ui/liquidGlass.js'), 'utf8');
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const css = readFileSync(resolve('src/styles.css'), 'utf8');

    // WebGL 放大 / 折射 / 彩边三段着色器逻辑
    expect(lgJs).toContain('① 放大');
    expect(lgJs).toContain('② 折射');
    expect(lgJs).toContain('③ 彩边');
    expect(lgJs).toContain('uLensP');
    expect(lgJs).toContain('MutationObserver');

    // Home 结构包含真实毛玻璃壳、透镜背板与紧凑 WebGL canvas
    expect(homeJs).toContain('coolapk-dock');
    expect(homeJs).toContain('home-dock-glass');
    expect(homeJs).toContain('data-lens-backdrop');
    expect(homeJs).toContain('data-dock-canvas');

    // 左右各留 16px（width: calc(100% - 32px)），并屏蔽 WebGL 激活下的 DOM 文字双影
    expect(css).toMatch(/\.home-tabs\s*\{[\s\S]*?width:\s*calc\(100%\s*-\s*32px\);/);
    expect(css).toContain('.home-tabs.is-gl-active .home-tab');
    expect(css).not.toContain('url(#qibianci-lg-lens)');
  });

  it('keeps version synced at 0.19.18 / versionCode 38 across all 3 locations', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    const gradleVer = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const diagVer = diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1];
    const vc = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);

    expect(pkg.version).toBe('0.19.18');
    expect(gradleVer).toBe('0.19.18');
    expect(diagVer).toBe('0.19.18');
    expect(vc).toBe(38);
  });
});
