import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { deleteDB, createBankFromItems, createPlan, getTrack, exportAll, importAll } from '../src/data/db.js';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from '../src/data/settings.js';
import { getWordFrequencyInfo, summarizeWordFrequencies } from '../src/core/wordFrequency.js';
import { splitIntoParts, frequencyFrontParts, frequencyEvenParts } from '../src/core/split.js';
import { parseCsv } from '../src/core/importer.js';
import {
  HARD_CHECK_DEFAULT_SEC,
  classifyMemorySpeed,
  advanceHardMeta,
  summarizeHardTiers,
  isWatchDue,
  WATCH_STAGE_OFFSETS_MS,
} from '../src/data/hardMeta.js';
import { nextHardEliminationState } from '../src/core/memoryCheck.js';
import {
  damerauLevenshtein,
  findAutoConfusables,
  highlightWordDiffHtml,
  bindConfusablePair,
  unbindConfusablePair,
  getConfusablePairsMap,
  interleaveConfusablePairs,
} from '../src/data/confusables.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.20 ZSB frequency split, 3-tier hard word transition & confusable pairs', () => {
  it('ranks ZSB core/high-frequency words ahead of obscure words and respects explicit/dict freq', () => {
    const high = getWordFrequencyInfo({ word: 'abandon' });
    const highAdapt = getWordFrequencyInfo({ word: 'adapt' });
    const inflected = getWordFrequencyInfo({ word: 'adapting' });
    const obscure = getWordFrequencyInfo({ word: 'zephyrousness' });

    expect(high.tier).toBe('high');
    expect(high.isZsbCore).toBe(true);
    expect(highAdapt.tier).toBe('high');
    expect(inflected.rank).toBeLessThan(obscure.rank);
    expect(obscure.tier).toBe('low');

    // 显式 freq 优先于内置表
    const explicitLow = getWordFrequencyInfo({ word: 'abandon', freq: 5000 });
    expect(explicitLow.source).toBe('explicit');
    expect(explicitLow.tier).toBe('low');

    // 词典 freq 映射生效
    const dictMap = new Map([['customrare', 120]]);
    const fromDict = getWordFrequencyInfo({ word: 'customrare' }, dictMap);
    expect(fromDict.source).toBe('dict');
    expect(fromDict.tier).toBe('high');

    const stats = summarizeWordFrequencies([
      { word: 'abandon' },
      { word: 'adapt' },
      { word: 'zephyrousness' },
    ]);
    expect(stats.high).toBe(2);
    expect(stats.low).toBe(1);
    expect(stats.zsbCore).toBeGreaterThanOrEqual(2);
  });

  it('splits words into freq-front (high first) and freq-even (balanced Snake Draft) and parses CSV freq column', async () => {
    const words = [
      { id: '1', word: 'zephyrousness', meaning: '微风的' },
      { id: '2', word: 'abandon', meaning: '放弃' },
      { id: '3', word: 'quixoticality', meaning: '空想' },
      { id: '4', word: 'adopt', meaning: '采纳' },
      { id: '5', word: 'xylophonic', meaning: '木琴的' },
      { id: '6', word: 'adapt', meaning: '适应' },
      { id: '7', word: 'affect', meaning: '影响' },
      { id: '8', word: 'perfunctoryness', meaning: '敷衍' },
    ];

    const front = frequencyFrontParts(words, 2, { shuffleWithin: false });
    const frontHighInP1 = front[0].filter((w) => getWordFrequencyInfo(w).tier === 'high').length;
    const frontHighInP2 = front[1].filter((w) => getWordFrequencyInfo(w).tier === 'high').length;
    expect(frontHighInP1).toBe(4);
    expect(frontHighInP2).toBe(0);

    const even = frequencyEvenParts(words, 2, { shuffleWithin: false });
    const evenHighInP1 = even[0].filter((w) => getWordFrequencyInfo(w).tier === 'high').length;
    const evenHighInP2 = even[1].filter((w) => getWordFrequencyInfo(w).tier === 'high').length;
    expect(evenHighInP1).toBe(2);
    expect(evenHighInP2).toBe(2);

    // 1 份也会真正重排原序
    const onePart = splitIntoParts(words, 1, 'freq-even');
    expect(onePart[0]).toHaveLength(8);
    expect(onePart[0].map((w) => w.id)).not.toEqual(words.map((w) => w.id));

    // CSV 自动解析 freq 列
    const parsed = parseCsv('word,meaning,frq\nadapt,适应,350\nabandon,放弃,180');
    expect(parsed.items[0].freq).toBe(350);
    expect(parsed.items[1].freq).toBe(180);

    // createPlan 支持 freq-front 并持久化 splitMode
    const { bank } = await createBankFromItems('专升本测试', words);
    await createPlan(bank.id, { partCount: 2, mode: 'freq-front' });
    const track = await getTrack(bank.id);
    expect(track.plan.splitMode).toBe('freq-front');
    const p1Words = track.words.filter((w) => w.part === 1);
    expect(p1Words.every((w) => getWordFrequencyInfo(w).tier === 'high')).toBe(true);
  });

  it('transitions hard word through 3 watching intervals (12h -> 72h -> 168h -> graduated) with 70% hesitation rule', async () => {
    expect(DEFAULT_SETTINGS.hardMemoryCheckSec).toBe(HARD_CHECK_DEFAULT_SEC);
    expect(DEFAULT_SETTINGS.hardMemoryCheckSec).toBe(5);
    expect(DEFAULT_SETTINGS.memoryCheckSec).toBe(3);
    await saveSettings({ hardMemoryCheckSec: 6.5 });
    expect((await getSettings()).hardMemoryCheckSec).toBe(6.5);

    // 70% 耗时勉强判定
    expect(classifyMemorySpeed({ elapsedMs: 3000, timeoutMs: 5000 })).toBe('crisp');
    expect(classifyMemorySpeed({ elapsedMs: 3501, timeoutMs: 5000 })).toBe('hesitate');
    expect(classifyMemorySpeed({ elapsedMs: 1000, timeoutMs: 5000, manualHesitate: true })).toBe('hesitate');

    const t0 = 1_700_000_000_000;
    // 1) 难词层勉强答对 -> 不涨连对，排回队尾
    const hStep = nextHardEliminationState({
      queue: [{ key: 'adapt' }],
      index: 0,
      streakMap: new Map([['adapt', 1]]),
      outcome: 'familiar',
      tier: 'hard',
      speed: 'hesitate',
      useTransition: true,
    });
    expect(hStep.action).toBe('hesitate-requeue');
    expect(hStep.nextStreak).toBe(1);

    // 2) 难词层利落连对 2 次 -> 进入观察区第 1 关（12h 后到期）
    const pStep = nextHardEliminationState({
      queue: [{ key: 'adapt' }],
      index: 0,
      streakMap: new Map([['adapt', 1]]),
      outcome: 'familiar',
      tier: 'hard',
      speed: 'crisp',
      useTransition: true,
    });
    expect(pStep.action).toBe('to-watching');

    const r1 = advanceHardMeta(null, {
      word: 'adapt',
      outcome: 'familiar',
      speed: 'crisp',
      nowTs: t0,
      promotedFromStreak: true,
    });
    expect(r1.transition).toBe('to-watching');
    expect(r1.entry.tier).toBe('watching');
    expect(r1.entry.watchStage).toBe(0);
    expect(r1.entry.nextCheckAt).toBe(t0 + WATCH_STAGE_OFFSETS_MS[0]);
    expect(isWatchDue(r1.entry, t0 + 1000)).toBe(false);
    expect(isWatchDue(r1.entry, t0 + WATCH_STAGE_OFFSETS_MS[0])).toBe(true);

    // 3) 第 1 关隔天通过 -> 第 2 关（第 3 天 = 72h）
    const t1 = t0 + WATCH_STAGE_OFFSETS_MS[0];
    const r2 = advanceHardMeta(r1.entry, { outcome: 'familiar', speed: 'crisp', nowTs: t1 });
    expect(r2.transition).toBe('watch-advance');
    expect(r2.entry.watchStage).toBe(1);
    expect(r2.entry.nextCheckAt).toBe(t0 + WATCH_STAGE_OFFSETS_MS[1]);

    // 4) 第 2 关勉强 -> 留第 2 关，顺延 12h
    const t2 = t0 + WATCH_STAGE_OFFSETS_MS[1];
    const rHes = advanceHardMeta(r2.entry, { outcome: 'familiar', speed: 'hesitate', nowTs: t2 });
    expect(rHes.transition).toBe('watch-hesitate');
    expect(rHes.entry.watchStage).toBe(1);
    expect(rHes.entry.nextCheckAt).toBe(t2 + WATCH_STAGE_OFFSETS_MS[0]);

    // 5) 第 2 关利落通过 -> 第 3 关（第 7 天 = 168h）
    const r3 = advanceHardMeta(rHes.entry, { outcome: 'familiar', speed: 'crisp', nowTs: t2 });
    expect(r3.transition).toBe('watch-advance');
    expect(r3.entry.watchStage).toBe(2);
    expect(r3.entry.nextCheckAt).toBe(t0 + WATCH_STAGE_OFFSETS_MS[2]);

    // 6) 中途掉队 -> 退回难词本清零关卡
    const rDemote = advanceHardMeta(r3.entry, { outcome: 'timeout', nowTs: t0 + WATCH_STAGE_OFFSETS_MS[2] });
    expect(rDemote.transition).toBe('demoted-to-hard');
    expect(rDemote.entry.tier).toBe('hard');
    expect(rDemote.entry.watchStage).toBe(0);

    // 7) 第 3 关利落通过 -> 正式毕业
    const rGrad = advanceHardMeta(r3.entry, { outcome: 'familiar', speed: 'crisp', nowTs: t0 + WATCH_STAGE_OFFSETS_MS[2] });
    expect(rGrad.transition).toBe('graduated');
    expect(rGrad.entry.tier).toBe('graduated');

    const tiers = summarizeHardTiers(
      [{ id: 'w1', word: 'adapt' }, { id: 'w2', word: 'adopt' }],
      { adapt: rGrad.entry, adopt: r1.entry },
      t0 + WATCH_STAGE_OFFSETS_MS[0],
    );
    expect(tiers.dueWatchList).toHaveLength(1);
    expect(tiers.graduatedList).toHaveLength(1);
  });

  it('auto-detects confusable spellings, persists manual pairs through backup, and interleaves queue', async () => {
    expect(damerauLevenshtein('diary', 'dairy')).toBe(1);
    expect(damerauLevenshtein('quite', 'quiet')).toBe(1);

    const corpus = [
      { word: 'adapt', meaning: 'v. 适应' },
      { word: 'adopt', meaning: 'v. 采纳；收养' },
      { word: 'adept', meaning: 'adj. 熟练的' },
      { word: 'diary', meaning: 'n. 日记' },
      { word: 'dairy', meaning: 'n. 乳制品' },
      { word: 'banana', meaning: 'n. 香蕉' },
    ];
    const auto = findAutoConfusables('adapt', corpus, { limit: 3 });
    expect(auto.map((x) => x.word)).toContain('adopt');
    expect(auto.map((x) => x.word)).toContain('adept');
    expect(auto.map((x) => x.word)).not.toContain('banana');

    const diffHtml = highlightWordDiffHtml('adapt', 'adopt');
    expect(diffHtml).toContain('<mark class="mc-diff-hl">o</mark>');

    // 手动双向绑定 & 备份往返
    await bindConfusablePair('adapt', 'adopt');
    let map = await getConfusablePairsMap();
    expect(map.adapt).toContain('adopt');
    expect(map.adopt).toContain('adapt');

    const { bank } = await createBankFromItems('B1', [{ word: 'adapt', meaning: '适应' }]);
    const snap = await exportAll();
    await deleteDB();
    await importAll(snap);
    map = await getConfusablePairsMap();
    expect(map.adapt).toContain('adopt');
    expect(bank.id).toBeTruthy();

    // 穿插组队（队内拉到相邻 + pullPartners 拉入陪考）
    const queue = [
      { key: 'adapt', word: { word: 'adapt', meaning: '适应' }, cardMode: 'en-cn' },
      { key: 'banana', word: { word: 'banana', meaning: '香蕉' }, cardMode: 'en-cn' },
    ];
    const corpusByKey = new Map(corpus.map((c) => [c.word, c]));
    const interleaved = interleaveConfusablePairs(queue, map, corpusByKey, { pullPartners: true });
    expect(interleaved.map((x) => x.key)).toEqual(['adapt', 'adopt', 'banana']);
    expect(interleaved[1].isConfusableCompanion).toBe(true);

    // 解绑
    await unbindConfusablePair('adapt', 'adopt');
    const afterUnbind = await getConfusablePairsMap();
    expect(afterUnbind.adapt).toBeUndefined();
    expect(afterUnbind.adopt).toBeUndefined();
  });

  it('keeps version synced at 0.19.20 / versionCode 40 and wires UI features cleanly', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    const splitJs = readFileSync(resolve('src/ui/splitDialog.js'), 'utf8');

    const gradleVer = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const diagVer = diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1];
    const vc = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);

    expect(pkg.version).toBeTruthy();
    expect(gradleVer).toBe(pkg.version);
    expect(diagVer).toBe(pkg.version);
    expect(vc).toBeGreaterThanOrEqual(40);

    expect(splitJs).toContain('专升本');
    expect(mcJs).toContain('hardMemoryCheckSec');
    expect(mcJs).toContain('观察中');
    expect(mcJs).toContain('buildConfusableBoxHtml');
  });
});
