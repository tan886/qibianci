import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  createPlan,
  getTrack,
  listBanks,
  moveBankOrder,
  resetBankProgress,
  updatePlan,
  exportAll,
  importAll,
  syncUnitHardMarksToUnifiedBank,
  toggleMark,
  getUnifiedHardBank,
} from '../src/data/db.js';
import {
  putTtsEntry,
  getTtsStats,
  clearTtsCache,
  importTtsEntries,
  countTtsEntries,
} from '../src/data/ttsCache.js';
import { enrichWords, putDictBatch, clearDictCache } from '../src/data/dict.js';

beforeEach(async () => {
  clearDictCache();
  await deleteDB();
});

afterAll(async () => {
  clearDictCache();
  await deleteDB();
});

describe('0.19.16 auto-speak fixes, settings instant-open, perf & bank reordering', () => {
  it('removes module-level autoSpoken Sets and clears dedupe key on undo + stopPlaying on card switch', () => {
    const studyJs = readFileSync(resolve('src/ui/study.js'), 'utf8');
    expect(studyJs).not.toContain('const autoSpokenCards = new Set()');
    expect(studyJs).toContain('let lastAutoSpokenKey = \'\'');
    expect(studyJs).toMatch(/handleUndo[\s\S]*?lastAutoSpokenKey = ''/);
    expect(studyJs).toMatch(/showCurrentStudyWord[\s\S]*?stopPlaying\(\);\s*if \(sentence\)/);
    expect(studyJs).toMatch(/showReviewCard[\s\S]*?stopPlaying\(\);\s*if \(sentence\)/);

    const reviewJs = readFileSync(resolve('src/ui/reviewPage.js'), 'utf8');
    expect(reviewJs).not.toContain('const autoSpokenReviewCards = new Set()');
    expect(reviewJs).not.toContain('let reviewAutoScope = 0');
    expect(reviewJs).toContain('let lastAutoSpokenKey = \'\'');
    expect(reviewJs).toMatch(/handleUndo[\s\S]*?lastAutoSpokenKey = ''/);
    expect(reviewJs).toMatch(/showCard[\s\S]*?stopPlaying\(\);\s*if \(sentence\)/);
  });

  it('fixes selfTest cn-en ansSpeakTimer cancellation and re-speaks on undo question', () => {
    const selfTestJs = readFileSync(resolve('src/ui/selfTest.js'), 'utf8');
    const stopIdx = selfTestJs.indexOf('stopNextTimer();\n\n    // 看中想英');
    const ansTimerIdx = selfTestJs.indexOf('ansSpeakTimer = setTimeout');
    expect(stopIdx).toBeGreaterThan(-1);
    expect(ansTimerIdx).toBeGreaterThan(stopIdx);

    const undoFn = selfTestJs.match(/function handleUndoQuestion\(\)[\s\S]*?^  \}/m)?.[0] || '';
    expect(undoFn).not.toContain('skipAutoSpeak: true');
    expect(undoFn).toContain('renderQuestion()');
  });

  it('allows unstudied marked words in quickbrush 只看难词', () => {
    const qbJs = readFileSync(resolve('src/ui/quickbrush.js'), 'utf8');
    expect(qbJs).toContain('!!progress[w.id]?.marked');
    expect(qbJs).not.toContain('Number(p.stage) > 0 && p.marked');
  });

  it('zeros plan completion metadata in resetBankProgress', async () => {
    const { bank } = await createBankFromItems('lesson-reset', [{ word: 'apple', meaning: '苹果' }]);
    await createPlan(bank.id, { partCount: 1, mode: 'sequential' });
    await updatePlan(bank.id, {
      currentPart: 2,
      partCompletedAt: 123456,
      partCompletedPart: 1,
      lastStudyTime: 123456,
    });
    await resetBankProgress(bank.id);
    const track = await getTrack(bank.id);
    expect(track.plan.currentPart).toBe(1);
    expect(track.plan.partCompletedAt).toBe(0);
    expect(track.plan.partCompletedPart).toBe(0);
    expect(track.plan.lastStudyTime).toBe(0);
  });

  it('supports moveBankOrder up/down within same kind, isolates word/sentence, and survives backup', async () => {
    const w1 = (await createBankFromItems('W1', [{ word: 'a', meaning: '1' }])).bank;
    const w2 = (await createBankFromItems('W2', [{ word: 'b', meaning: '2' }])).bank;
    const w3 = (await createBankFromItems('W3', [{ word: 'c', meaning: '3' }])).bank;
    const s1 = (await createBankFromItems('S1', [{ word: 'Hi.', meaning: '你好' }], { kind: 'sentence' })).bank;
    const s2 = (await createBankFromItems('S2', [{ word: 'Bye.', meaning: '再见' }], { kind: 'sentence' })).bank;

    expect((await moveBankOrder(w1.id, 'up')).moved).toBe(false);
    expect((await moveBankOrder(w3.id, 'down')).moved).toBe(false);

    expect((await moveBankOrder(w3.id, 'up')).moved).toBe(true);
    expect((await listBanks()).filter((b) => b.kind === 'word').map((b) => b.name)).toEqual(['W1', 'W3', 'W2']);
    expect((await listBanks()).filter((b) => b.kind === 'sentence').map((b) => b.name)).toEqual(['S1', 'S2']);

    expect((await moveBankOrder(s2.id, 'up')).moved).toBe(true);
    expect((await listBanks()).filter((b) => b.kind === 'sentence').map((b) => b.name)).toEqual(['S2', 'S1']);

    // New bank appends at end
    await createBankFromItems('W4', [{ word: 'd', meaning: '4' }]);
    expect((await listBanks()).filter((b) => b.kind === 'word').map((b) => b.name)).toEqual(['W1', 'W3', 'W2', 'W4']);

    // Backup roundtrip preserves order
    const snapshot = await exportAll();
    await deleteDB();
    await importAll(snapshot);
    expect((await listBanks()).filter((b) => b.kind === 'word').map((b) => b.name)).toEqual(['W1', 'W3', 'W2', 'W4']);
    expect((await listBanks()).filter((b) => b.kind === 'sentence').map((b) => b.name)).toEqual(['S2', 'S1']);
  });

  it('keeps ttsCache stats metadata accurate across put, overwrite, clear, import, and deleteDB', async () => {
    expect(await getTtsStats()).toEqual({ count: 0, bytes: 0 });
    await putTtsEntry({ key: 'k1', blob: new Blob(['abcd']), meta: { provider: 'baidu', voiceId: '0' } });
    expect(await getTtsStats()).toEqual({ count: 1, bytes: 4 });
    await putTtsEntry({ key: 'k2', blob: new Blob(['123456']), meta: { provider: 'baidu', voiceId: '1' } });
    expect(await getTtsStats()).toEqual({ count: 2, bytes: 10 });
    // Overwrite k1 with larger blob
    await putTtsEntry({ key: 'k1', blob: new Blob(['abcdefgh']), meta: { provider: 'baidu', voiceId: '0' } });
    expect(await getTtsStats()).toEqual({ count: 2, bytes: 14 });
    expect(await countTtsEntries()).toBe(2);

    // Clear only non-matching voice
    const removed = await clearTtsCache({ provider: 'baidu', voiceId: '0' });
    expect(removed).toBe(1);
    expect(await getTtsStats()).toEqual({ count: 1, bytes: 8 });

    // Import skips existing k1 and adds k3
    const imp = await importTtsEntries([
      { key: 'k1', blob: new Blob(['xx']), meta: { provider: 'baidu', voiceId: '0', size: 2 } },
      { key: 'k3', blob: new Blob(['xyz']), meta: { provider: 'tencent', voiceId: '101050', size: 3 } },
    ]);
    expect(imp).toEqual({ imported: 1, skipped: 1 });
    expect(await getTtsStats()).toEqual({ count: 2, bytes: 11 });

    // Clear all
    expect(await clearTtsCache()).toBe(2);
    expect(await getTtsStats()).toEqual({ count: 0, bytes: 0 });
  });

  it('syncUnitHardMarksToUnifiedBank skips words already in unified hard bank idempotently', async () => {
    const { bank, track } = await createBankFromItems('Unit1', [
      { word: 'alpha', meaning: '阿尔法' },
      { word: 'beta', meaning: '贝塔' },
    ]);
    await toggleMark(bank.id, track.words[0].id, 0);
    const first = await syncUnitHardMarksToUnifiedBank();
    const second = await syncUnitHardMarksToUnifiedBank();
    expect(second).toBe(0);
    const hard = await getUnifiedHardBank();
    expect(hard.track.words.map((w) => w.word)).toEqual(['alpha']);
    expect(first).toBeGreaterThanOrEqual(0);
  });

  it('enrichWords skips DB overwrite when word already has both phonetic and meaning', async () => {
    await putDictBatch([{ word: 'apple', phonetic: '/dict/', meaning: '词典苹果' }, { word: 'pear', phonetic: '/peə/', meaning: '梨' }]);
    const words = [
      { id: '1', word: 'apple', phonetic: '/own/', meaning: '自带苹果' },
      { id: '2', word: 'pear', phonetic: '', meaning: '' },
    ];
    const map = await enrichWords(words);
    expect(map.get('1').phonetic).toBe('/own/');
    expect(map.get('1').meaning).toBe('自带苹果');
    expect(map.get('2').phonetic).toBe('/peə/');
    expect(map.get('2').meaning).toBe('梨');
  });

  it('keeps Settings instant-open wiring and bank reorder controls present', () => {
    const settingsJs = readFileSync(resolve('src/ui/settings.js'), 'utf8');
    expect(settingsJs).toContain('ttsSettingsSkeleton(');
    expect(settingsJs).toContain('hydrateTtsSettings(');
    expect(settingsJs).toContain('ensureSystemTtsLoaded(');
    expect(settingsJs).toContain('loadDevPreview');

    const ttsJs = readFileSync(resolve('src/ui/ttsSettings.js'), 'utf8');
    expect(ttsJs).not.toContain('getSystemTtsVoices');

    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    expect(homeJs).toContain('moveBankOrder');
    expect(homeJs).toContain('data-move-bank=');
    expect(homeJs).toContain('data-move-dir="up"');
    expect(homeJs).toContain('data-move-dir="down"');
  });

  it('keeps version synced at >= versionCode 36 across all 3 locations', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    const gradleVer = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const diagVer = diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1];
    const vc = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);

    expect(gradleVer).toBe(pkg.version);
    expect(diagVer).toBe(pkg.version);
    expect(vc).toBeGreaterThanOrEqual(36);
  });
});
