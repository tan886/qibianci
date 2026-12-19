import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, it, expect } from 'vitest';
import {
  pushBackHandler,
  removeBackHandler,
  popBackHandler,
  closeAllBackHandlers,
  hasBackHandlers,
  resolveParentRoute,
  resetBackStackForTest,
} from '../src/ui/backStack.js';

beforeEach(() => {
  resetBackStackForTest();
});

describe('0.19.13 unified Android back gesture & overlay LIFO stack', () => {
  it('closes stacked overlays in strict LIFO order and ignores already-removed tokens', () => {
    const order = [];
    const t1 = pushBackHandler(() => order.push('sheet'));
    const t2 = pushBackHandler(() => order.push('confirm'));
    const t3 = pushBackHandler(() => order.push('ai'));

    expect(hasBackHandlers()).toBe(true);
    expect(removeBackHandler(t2)).toBe(true);
    expect(removeBackHandler(t2)).toBe(false);

    expect(popBackHandler()).toBe(true);
    expect(popBackHandler()).toBe(true);
    expect(popBackHandler()).toBe(false);
    expect(hasBackHandlers()).toBe(false);
    expect(order).toEqual(['ai', 'sheet']);
    void t1;
    void t3;
  });

  it('drains all open overlays cleanly on closeAllBackHandlers and survives throwing handlers', () => {
    const order = [];
    pushBackHandler(() => order.push('bottom'));
    pushBackHandler(() => {
      order.push('boom');
      throw new Error('close error');
    });
    pushBackHandler(() => order.push('top'));

    expect(closeAllBackHandlers()).toBe(3);
    expect(hasBackHandlers()).toBe(false);
    expect(order).toEqual(['top', 'boom', 'bottom']);
  });

  it('resolves deterministic parent routes for root, settings subpages, review sessions, and primary pages', () => {
    expect(resolveParentRoute('home')).toBeNull();
    expect(resolveParentRoute('')).toBeNull();

    for (const r of ['cloud-backup', 'models', 'ai-history', 'ai-performance', 'diagnostics']) {
      expect(resolveParentRoute(r)).toBe('settings');
    }

    expect(resolveParentRoute('review-session', new URLSearchParams('part=1&stage=2'))).toBe('review-list');
    expect(resolveParentRoute('review-session', new URLSearchParams('free=1&part=1'))).toBe('home');
    expect(resolveParentRoute('review-session', new URLSearchParams('marked=1&sort=markedAt'))).toBe('home');

    for (const r of ['wordlist', 'study', 'review-list', 'quickbrush', 'self-test', 'memory-check', 'settings', 'import', 'hard-created']) {
      expect(resolveParentRoute(r)).toBe('home');
    }
  });

  it('wires backStack into dom sheets, AI assistant, main backButton listener, memoryCheck, and settings cleanup', () => {
    const domJs = readFileSync(resolve('src/ui/dom.js'), 'utf8');
    const aiJs = readFileSync(resolve('src/ui/aiAssistant.js'), 'utf8');
    const mainJs = readFileSync(resolve('src/main.js'), 'utf8');
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    const settingsJs = readFileSync(resolve('src/ui/settings.js'), 'utf8');

    expect(domJs).toContain('pushBackHandler');
    expect(domJs).toContain('removeBackHandler');
    expect(aiJs).toContain('pushBackHandler');
    expect(aiJs).toContain('removeBackHandler');

    expect(mainJs).toContain("addListener('backButton'");
    expect(mainJs).toContain('popBackHandler');
    expect(mainJs).toContain('closeAllBackHandlers');
    expect(mainJs).toContain('resolveParentRoute');
    expect(mainJs).toContain('minimizeApp');
    expect(mainJs).toContain("e.key === 'Escape'");

    expect(mcJs).toContain('setBackHandler');
    expect(settingsJs).toContain("if (app.getRoute() !== 'settings') activeDrawerId = null;");
  });

  it('keeps version synced across package.json, build.gradle, and diagnosticsPage.js', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    const gradleVer = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const diagVer = diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1];
    const vc = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);

    expect(pkg.version).toBeTruthy();
    expect(gradleVer).toBe(pkg.version);
    expect(diagVer).toBe(pkg.version);
    expect(vc).toBeGreaterThanOrEqual(33);
  });
});
