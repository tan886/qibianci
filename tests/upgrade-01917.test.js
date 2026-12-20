import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  listBanks,
  reorderBanks,
  exportAll,
  importAll,
} from '../src/data/db.js';
import { computeDropIndex, isOutsideDropZone } from '../src/ui/dragReorder.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.17 Neumorphism segmented tab bar, drag-to-reorder banks & clickable due badge', () => {
  it('reorderBanks persists arbitrary order within same kind, preserves unlisted banks, and survives backup', async () => {
    const w1 = (await createBankFromItems('W1', [{ word: 'a', meaning: '1' }])).bank;
    const w2 = (await createBankFromItems('W2', [{ word: 'b', meaning: '2' }])).bank;
    const w3 = (await createBankFromItems('W3', [{ word: 'c', meaning: '3' }])).bank;
    const s1 = (await createBankFromItems('S1', [{ word: 'Hi.', meaning: '你好' }], { kind: 'sentence' })).bank;
    const s2 = (await createBankFromItems('S2', [{ word: 'Bye.', meaning: '再见' }], { kind: 'sentence' })).bank;

    const r1 = await reorderBanks([w3.id, w1.id], 'word');
    expect(r1.changed).toBe(true);
    expect((await listBanks()).filter((b) => b.kind === 'word').map((b) => b.name)).toEqual(['W3', 'W1', 'W2']);
    expect((await listBanks()).filter((b) => b.kind === 'sentence').map((b) => b.name)).toEqual(['S1', 'S2']);

    // Same order is a no-op
    const rSame = await reorderBanks([w3.id, w1.id, w2.id], 'word');
    expect(rSame.changed).toBe(false);

    // Sentence reordering is isolated
    const rSent = await reorderBanks([s2.id, s1.id], 'sentence');
    expect(rSent.changed).toBe(true);
    expect((await listBanks()).filter((b) => b.kind === 'sentence').map((b) => b.name)).toEqual(['S2', 'S1']);

    // Backup roundtrip preserves sortOrder
    const snap = await exportAll();
    await deleteDB();
    await importAll(snap);
    expect((await listBanks()).filter((b) => b.kind === 'word').map((b) => b.name)).toEqual(['W3', 'W1', 'W2']);
    expect((await listBanks()).filter((b) => b.kind === 'sentence').map((b) => b.name)).toEqual(['S2', 'S1']);
  });

  it('computes drag drop slot index and invalid snap-back zone accurately', () => {
    const rects = [
      { top: 100, height: 60 },
      { top: 168, height: 60 },
      { top: 236, height: 60 },
    ];
    expect(computeDropIndex(90, rects)).toBe(0);
    expect(computeDropIndex(129, rects)).toBe(0);
    expect(computeDropIndex(131, rects)).toBe(1);
    expect(computeDropIndex(210, rects)).toBe(2);
    expect(computeDropIndex(290, rects)).toBe(3);

    const box = { left: 20, right: 340, top: 100, bottom: 500 };
    expect(isOutsideDropZone(180, 250, box)).toBe(false);
    expect(isOutsideDropZone(-40, 250, box)).toBe(true);
    expect(isOutsideDropZone(410, 250, box)).toBe(true);
    expect(isOutsideDropZone(180, 40, box)).toBe(true);
    expect(isOutsideDropZone(180, 560, box)).toBe(true);
  });

  it('uses single-layer text Neumorphism segmented tab bar without duplicate floating lens text', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const lgJs = readFileSync(resolve('src/ui/liquidGlass.js'), 'utf8');
    const css = readFileSync(resolve('src/styles.css'), 'utf8');

    expect(homeJs).toContain('neu-seg');
    expect(homeJs).toContain('data-tab-thumb');
    expect(homeJs).not.toContain('home-tab-lens-inner');
    expect(homeJs).not.toContain('lens-copy');

    expect(lgJs).toContain('data-tab-thumb');
    expect(lgJs).not.toContain('data-tab-lens-inner');
    expect(css).toContain('--neu-seg-well');
    expect(css).toContain('.home-tab-thumb');
    expect(css).toContain('.home-tabs.is-pressed .home-tab-thumb');
  });

  it('replaces arrow reorder buttons with drag-to-reorder handle + placeholder/auto-scroll/snap-back', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const dragJs = readFileSync(resolve('src/ui/dragReorder.js'), 'utf8');
    const css = readFileSync(resolve('src/styles.css'), 'utf8');

    expect(homeJs).toContain('attachDragReorder');
    expect(homeJs).toContain('reorderBanks');
    expect(homeJs).toContain('data-drag-handle');
    expect(homeJs).not.toContain('data-move-bank=');
    expect(homeJs).not.toContain('data-move-dir=');

    expect(dragJs).toContain('drag-placeholder');
    expect(dragJs).toContain('is-dragging');
    expect(dragJs).toContain('is-invalid');
    expect(dragJs).toContain('stepAutoScroll');

    expect(css).toContain('.bank-drag-handle');
    expect(css).toContain('.drag-placeholder');
    expect(css).toContain('.drag-status-bar');
  });

  it('makes Home red due badge clickable to list and switch to due banks', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    expect(homeJs).toContain('collectDueBanks');
    expect(homeJs).toContain('data-action="due-banks"');
    expect(homeJs).toContain('openDueBanksSheet');
    expect(homeJs).toContain('data-due-switch=');
    expect(homeJs).toContain('data-due-go-review=');
    expect(homeJs).not.toContain('<span class="due-badge">');
  });

  it('keeps version synced at >= versionCode 37 across all 3 locations', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    const gradleVer = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const diagVer = diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1];
    const vc = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);

    expect(gradleVer).toBe(pkg.version);
    expect(diagVer).toBe(pkg.version);
    expect(vc).toBeGreaterThanOrEqual(37);
  });
});
