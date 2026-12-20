import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { CoolApkDockSim } from '../src/ui/liquidGlass.js';

describe('0.19.19 synchronized Home dual-pane ViewPager & zero-teleport CoolApk dock tap slide', () => {
  it('smoothly slides progress from 0 to 1 on tap without teleporting and settles with slight overshoot', () => {
    const sim = new CoolApkDockSim(360, 0);
    expect(sim.getProgress()).toBeCloseTo(0, 5);

    const changed = sim.select(1, { animate: true });
    expect(changed).toBe(true);
    // 第一帧绝不瞬移到 1，透镜开始弹出
    sim.step(1 / 60);
    expect(sim.getProgress()).toBeLessThan(0.2);
    expect(sim.view().lensA).toBeGreaterThan(0);

    let sawMid = false;
    let maxProgress = -Infinity;
    for (let i = 0; i < 180; i += 1) {
      sim.step(1 / 60);
      const p = sim.getProgress();
      if (p > 0.25 && p < 0.85) sawMid = true;
      if (p > maxProgress) maxProgress = p;
    }

    expect(sawMid).toBe(true);
    expect(maxProgress).toBeGreaterThan(1);
    expect(sim.getProgress()).toBeCloseTo(1, 2);
    expect(sim.isSettled()).toBe(true);
    expect(sim.view().lensA).toBeLessThan(0.01);
  });

  it('supports external Home swipe scrubbing synced 1:1 with dock lens and spring snap', () => {
    const sim = new CoolApkDockSim(360, 0);
    sim.startExternalScrub();
    sim.setExternalProgress(0.45);
    for (let i = 0; i < 12; i += 1) sim.step(1 / 60);

    expect(sim.getProgress()).toBeCloseTo(0.45, 2);
    expect(sim.view().lensA).toBeGreaterThan(0.5);

    sim.endExternalScrub(1, 2.0);
    for (let i = 0; i < 180; i += 1) sim.step(1 / 60);
    expect(sim.getProgress()).toBeCloseTo(1, 2);
    expect(sim.isSettled()).toBe(true);
  });

  it('wires dual-pane Home pager, single-spring progress sync, edge back guard, and scoped trend cards', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const lgJs = readFileSync(resolve('src/ui/liquidGlass.js'), 'utf8');
    const css = readFileSync(resolve('src/styles.css'), 'utf8');

    expect(homeJs).toContain('home-pager-viewport');
    expect(homeJs).toContain('home-pager-track');
    expect(homeJs).toContain('data-home-pane="word"');
    expect(homeJs).toContain('data-home-pane="sentence"');
    expect(homeJs).toContain('onProgress');
    expect(homeJs).toContain('attachHomePagerSwipe');
    expect(homeJs).toContain('clientX < 24 || clientX > vw - 24');
    expect(homeJs).toContain('data-trend-card');
    expect(homeJs).not.toContain('id="trend-card"');

    expect(lgJs).toContain('onProgress?.(v.progress, v)');
    expect(lgJs).toContain('dragEngaged');
    expect(lgJs).toContain('beginExternalScrub');
    expect(lgJs).toContain('commitExternalScrub');

    expect(css).toContain('.home-pager-viewport');
    expect(css).toContain('.home-pager-track');
    expect(css).toMatch(/\.home-pager-track\s*\{[\s\S]*?width:\s*200%;/);
    expect(css).toContain('.home-pane');
  });

  it('keeps version synced at 0.19.19 / versionCode 39 across all 3 locations', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    const gradleVer = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const diagVer = diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1];
    const vc = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);

    expect(pkg.version).toBe('0.19.19');
    expect(gradleVer).toBe('0.19.19');
    expect(diagVer).toBe('0.19.19');
    expect(vc).toBe(39);
  });
});
