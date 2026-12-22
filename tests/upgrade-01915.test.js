import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { shuffleParts, splitIntoParts } from '../src/core/split.js';
import {
  deleteDB,
  createBankFromItems,
  createPlan,
  resplitPlan,
  getTrack,
} from '../src/data/db.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

const makeItems = (n) => Array.from({ length: n }, (_, i) => ({
  word: `word${String(i + 1).padStart(2, '0')}`,
  meaning: `释义${i + 1}`,
}));

describe('0.19.15 Plan A genuine shuffle mode in split dialog & plan creation', () => {
  it('shuffleParts genuinely reorders words even for 1 part and preserves all items', () => {
    const words = makeItems(12).map((x, i) => ({ id: `w${i}`, ...x }));
    const onePart = shuffleParts(words, 1);
    expect(onePart).toHaveLength(1);
    expect(onePart[0]).toHaveLength(12);
    expect(new Set(onePart[0].map((w) => w.id))).toEqual(new Set(words.map((w) => w.id)));
    expect(onePart[0].map((w) => w.id)).not.toEqual(words.map((w) => w.id));

    const threeParts = splitIntoParts(words, 3, 'shuffle', () => 0);
    expect(threeParts.map((p) => p.length)).toEqual([4, 4, 4]);
    expect(new Set(threeParts.flat().map((w) => w.id))).toEqual(new Set(words.map((w) => w.id)));
  });

  it('reorders track.words in IndexedDB when createPlan/resplitPlan uses mode=shuffle, even with 1 part', async () => {
    const items = makeItems(10);
    const originalOrder = items.map((x) => x.word);
    const { bank } = await createBankFromItems('lesson-shuffle', items);

    await createPlan(bank.id, { partCount: 1, mode: 'shuffle' });
    const afterCreate = await getTrack(bank.id);
    const shuffledOrder = afterCreate.words.map((w) => w.word);
    expect(new Set(shuffledOrder)).toEqual(new Set(originalOrder));
    expect(shuffledOrder).not.toEqual(originalOrder);
    expect(afterCreate.words.every((w) => w.part === 1)).toBe(true);

    // resplitPlan with mode=shuffle also reorders & assigns balanced parts
    await resplitPlan(bank.id, { partCount: 2, mode: 'shuffle' });
    const afterResplit = await getTrack(bank.id);
    expect(afterResplit.words.filter((w) => w.part === 1)).toHaveLength(5);
    expect(afterResplit.words.filter((w) => w.part === 2)).toHaveLength(5);
    expect(afterResplit.words.map((w) => w.word)).not.toEqual(shuffledOrder);
  });

  it('keeps exact original order when createPlan uses mode=sequential', async () => {
    const items = makeItems(10);
    const { bank } = await createBankFromItems('lesson-seq', items);
    await createPlan(bank.id, { partCount: 2, mode: 'sequential' });
    const track = await getTrack(bank.id);
    expect(track.words.map((w) => w.word)).toEqual(items.map((x) => x.word));
    expect(track.words.slice(0, 5).every((w) => w.part === 1)).toBe(true);
    expect(track.words.slice(5, 10).every((w) => w.part === 2)).toBe(true);
  });

  it('updates splitDialog.js to support frequency front/even cards plus sequential override toggle', () => {
    const dlg = readFileSync(resolve('src/ui/splitDialog.js'), 'utf8');
    expect(dlg).toContain('高频词集中前几份');
    expect(dlg).toContain('均匀分配到每份');
    expect(dlg).toContain('不打乱单词顺序');
    expect(dlg).toContain('data-split-mode="freq-front"');
    expect(dlg).toContain('data-split-mode="freq-even"');
  });

  it('keeps version synced across all 3 locations (at least versionCode 35)', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    const gradleVer = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const diagVer = diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1];
    const vc = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);

    expect(gradleVer).toBe(pkg.version);
    expect(diagVer).toBe(pkg.version);
    expect(vc).toBeGreaterThanOrEqual(35);
  });
});
