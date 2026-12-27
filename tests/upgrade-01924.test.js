import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  createPlan,
  createShuffleTrack,
  getTrack,
  getUnifiedHardBank,
  toggleMark,
  deleteWordFromBank,
  deleteBank,
  updateWordInBank,
  repairBrokenAccentedWords,
  kvGet,
  kvSet,
} from '../src/data/db.js';
import {
  HARD_META_KEY,
  getHardMetaMap,
  saveHardMetaEntry,
} from '../src/data/hardMeta.js';
import {
  CONFUSABLE_PAIRS_KEY,
  bindConfusablePair,
  getConfusablePairsMap,
} from '../src/data/confusables.js';
import {
  WORD_COLLOCATIONS_KEY,
  saveWordCollocations,
  getWordCollocationsMap,
} from '../src/data/collocationsStore.js';
import {
  FRONT_COLLOCATION_SCENES,
  normalizeFrontCollocationScenes,
  isFrontCollocationEnabled,
  getSettings,
  saveSettings,
} from '../src/data/settings.js';
import { buildFrontCollocationHintHtml } from '../src/ui/collocationSheet.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.24 hardening (B1-B4) & per-scene English-only front collocation hint', () => {
  it('B1: clears watching hardWordMeta on manual hard-bank delete, preserves graduated, supports clearHardMeta:false and resets on re-mark', async () => {
    const { bank, track } = await createBankFromItems('Unit1', [
      { word: 'evade', meaning: 'v. 逃避' },
      { word: 'adapt', meaning: 'v. 适应' },
    ]);
    await toggleMark(bank.id, track.words[0].id, 0);
    await toggleMark(bank.id, track.words[1].id, 0);

    await saveHardMetaEntry('evade', { word: 'evade', tier: 'watching', watchStage: 2, nextCheckAt: 99999 });
    await saveHardMetaEntry('adapt', { word: 'adapt', tier: 'graduated', watchStage: 3, graduatedAt: 88888 });

    const hard = await getUnifiedHardBank();
    const evadeHard = hard.track.words.find((w) => w.word === 'evade');
    const adaptHard = hard.track.words.find((w) => w.word === 'adapt');

    // 默认从总难词本手动删除：清理 watching，保留 graduated
    await deleteWordFromBank(hard.bank.id, evadeHard.id);
    await deleteWordFromBank(hard.bank.id, adaptHard.id);

    let meta = await getHardMetaMap();
    expect(meta.evade).toBeUndefined();
    expect(meta.adapt?.tier).toBe('graduated');

    // 重新在单元里标为难词：graduated 重置回 hard
    await toggleMark(bank.id, track.words[1].id, 0);
    meta = await getHardMetaMap();
    expect(meta.adapt?.tier).toBe('hard');
    expect(meta.adapt?.watchStage).toBe(0);

    // clearHardMeta: false（供记忆检测毕业/撤回流程自行管理）保留 watching
    await saveHardMetaEntry('adapt', { word: 'adapt', tier: 'watching', watchStage: 1, nextCheckAt: 77777 });
    const hard2 = await getUnifiedHardBank();
    const adaptHard2 = hard2.track.words.find((w) => w.word === 'adapt');
    await deleteWordFromBank(hard2.bank.id, adaptHard2.id, { syncUnits: false, clearHardMeta: false });
    meta = await getHardMetaMap();
    expect(meta.adapt?.tier).toBe('watching');
  });

  it('B2: cleans orphaned unified hard-bank entries and markedReviewLog on deleteWordFromBank/deleteBank without affecting shared marks', async () => {
    const u1 = await createBankFromItems('Unit1', [
      { word: 'solo', meaning: 'adj. 单独的' },
      { word: 'shared', meaning: 'adj. 共有的' },
    ]);
    const u2 = await createBankFromItems('Unit2', [
      { word: 'shared', meaning: 'adj. 共有的' },
    ]);
    await toggleMark(u1.bank.id, u1.track.words[0].id, 0);
    await toggleMark(u1.bank.id, u1.track.words[1].id, 0);
    await toggleMark(u2.bank.id, u2.track.words[0].id, 0);
    await kvSet(`markedReviewLog:${u1.bank.id}`, [{ ts: 1 }]);

    // 删除 Unit1 的 solo（仅在 Unit1 标记）→ 总难词本同步清除；deleteBank(Unit1) 保留 shared（Unit2 仍标记）
    await deleteWordFromBank(u1.bank.id, u1.track.words[0].id);
    let hard = await getUnifiedHardBank();
    expect(hard.track.words.map((w) => w.word)).toEqual(['shared']);

    await deleteBank(u1.bank.id);
    expect(await kvGet(`markedReviewLog:${u1.bank.id}`, null)).toBeNull();
    hard = await getUnifiedHardBank();
    expect(hard.track.words.map((w) => w.word)).toEqual(['shared']);

    // 再删 Unit2，shared 失去全部来源标记 → 总难词本同步清空
    await deleteBank(u2.bank.id);
    hard = await getUnifiedHardBank();
    expect(hard.track.words).toHaveLength(0);
  });

  it('B2: migrates hardWordMeta, wordCollocations, and confusablePairs keys on rename and accented word repair', async () => {
    const { bank, track } = await createBankFromItems('RenameBank', [
      { word: 'colour', meaning: 'n. 颜色' },
      { word: 'r', phonetic: 'a:(r)', meaning: 'ésumé n. 摘要；个人简历' },
    ]);
    await createPlan(bank.id, { partCount: 1, mode: 'sequential' });
    await createShuffleTrack(bank.id);

    await saveHardMetaEntry('colour', { word: 'colour', tier: 'watching', watchStage: 1, nextCheckAt: 123 });
    await saveWordCollocations('colour', [{ phrase: 'bright colour', zh: '鲜艳的颜色' }], { source: 'manual' });
    await bindConfusablePair('colour', 'collar');

    await updateWordInBank(bank.id, track.words[0].id, { word: 'color' });
    expect((await getHardMetaMap()).colour).toBeUndefined();
    expect((await getHardMetaMap()).color?.word).toBe('color');
    expect((await getWordCollocationsMap()).colour).toBeUndefined();
    expect((await getWordCollocationsMap()).color?.items[0].phrase).toBe('bright colour');
    const pairsAfterRename = await getConfusablePairsMap();
    expect(pairsAfterRename.colour).toBeUndefined();
    expect(pairsAfterRename.color).toContain('collar');
    expect(pairsAfterRename.collar).toContain('color');

    // 验证重音词自愈同步迁移关联 KV 键
    await saveHardMetaEntry('r', { word: 'r', tier: 'hard', watchStage: 0 });
    await saveWordCollocations('r', [{ phrase: 'send a resume', zh: '投简历' }], { source: 'manual' });
    await bindConfusablePair('r', 'assume');
    const repaired = await repairBrokenAccentedWords();
    expect(repaired.repairedWords).toEqual(['résumé']);
    expect((await kvGet(HARD_META_KEY, {})).r).toBeUndefined();
    expect((await kvGet(HARD_META_KEY, {}))['résumé']?.word).toBe('résumé');
    expect((await kvGet(WORD_COLLOCATIONS_KEY, {})).r).toBeUndefined();
    expect((await kvGet(WORD_COLLOCATIONS_KEY, {}))['résumé']?.items[0].phrase).toBe('send a resume');
    expect((await kvGet(CONFUSABLE_PAIRS_KEY, {})).r).toBeUndefined();
    expect((await kvGet(CONFUSABLE_PAIRS_KEY, {}))['résumé']).toContain('assume');
    expect((await kvGet(CONFUSABLE_PAIRS_KEY, {})).assume).toContain('résumé');
  });

  it('supports per-scene front collocation settings and renders English-only phrase (zero Chinese leak)', async () => {
    expect(FRONT_COLLOCATION_SCENES.map((s) => s.id)).toEqual([
      'study',
      'review',
      'quickbrush',
      'memoryCheck',
      'selfTest',
    ]);
    const defaults = await getSettings();
    for (const sc of FRONT_COLLOCATION_SCENES) {
      expect(isFrontCollocationEnabled(defaults, sc.id)).toBe(true);
    }

    await saveSettings({ frontCollocationScenes: { memoryCheck: false, selfTest: false } });
    const updated = await getSettings();
    expect(isFrontCollocationEnabled(updated, 'study')).toBe(true);
    expect(isFrontCollocationEnabled(updated, 'review')).toBe(true);
    expect(isFrontCollocationEnabled(updated, 'quickbrush')).toBe(true);
    expect(isFrontCollocationEnabled(updated, 'memoryCheck')).toBe(false);
    expect(isFrontCollocationEnabled(updated, 'selfTest')).toBe(false);
    expect(normalizeFrontCollocationScenes({ study: false }).study).toBe(false);

    const map = {
      aware: {
        items: [{ phrase: 'be aware of', zh: '意识到' }],
        source: 'manual',
        schemaVersion: 2,
      },
    };
    const html = buildFrontCollocationHintHtml({ word: 'aware' }, map, { enabled: true });
    expect(html).toContain('be aware of');
    expect(html).toContain('data-colloc-speak="be aware of"');
    expect(html).not.toContain('意识到');
    expect(buildFrontCollocationHintHtml({ word: 'aware' }, map, { enabled: false })).toBe('');
    expect(buildFrontCollocationHintHtml({ word: 'zzzznonexistentword' }, {}, { enabled: true })).toBe('');
  });

  it('B3/B4 & UI wiring: escapes main.js error fallback, clarifies export note, wires all 5 scenes, and syncs 0.19.24 / vc44', () => {
    const mainJs = readFileSync(resolve('src/main.js'), 'utf8');
    const settingsJs = readFileSync(resolve('src/ui/settings.js'), 'utf8');
    const cardJs = readFileSync(resolve('src/ui/card.js'), 'utf8');
    const studyJs = readFileSync(resolve('src/ui/study.js'), 'utf8');
    const reviewJs = readFileSync(resolve('src/ui/reviewPage.js'), 'utf8');
    const qbJs = readFileSync(resolve('src/ui/quickbrush.js'), 'utf8');
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    const stJs = readFileSync(resolve('src/ui/selfTest.js'), 'utf8');
    const css = readFileSync(resolve('src/styles.css'), 'utf8');

    expect(mainJs).toContain('esc(String(err?.message || err || \'\'))');
    expect(settingsJs).toContain('离线词典库（换机请在「云端自动备份」单独上传/恢复词典或重新导入）');
    expect(settingsJs).toContain('data-front-colloc-scene');
    expect(settingsJs).toContain('frontCollocationMaster');

    expect(cardJs).toContain('data-cz-front-colloc-slot');
    expect(studyJs).toContain("isFrontCollocationEnabled(settings, 'study')");
    expect(reviewJs).toContain("isFrontCollocationEnabled(settings, 'review')");
    expect(qbJs).toContain('data-qb-front-colloc-slot');
    expect(qbJs).toContain('data-qb-back-colloc-slot');
    expect(qbJs).toContain("isFrontCollocationEnabled(settings, 'quickbrush')");
    expect(mcJs).toContain('data-mc-front-colloc-slot');
    expect(mcJs).toContain("isFrontCollocationEnabled(settings, 'memoryCheck')");
    expect(stJs).toContain('data-st-front-colloc-slot');
    expect(stJs).toContain("isFrontCollocationEnabled(settings, 'selfTest')");

    expect(css).toContain('.mc-front-colloc-btn');
    expect(css).toContain('.front-colloc-pill');

    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');
    expect(pkg.version).toBeTruthy();
    expect(gradle.match(/versionName\s+"([^"]+)"/)?.[1]).toBe(pkg.version);
    expect(diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1]).toBe(pkg.version);
    expect(Number(gradle.match(/versionCode\s+(\d+)/)?.[1])).toBeGreaterThanOrEqual(44);
  });
});
