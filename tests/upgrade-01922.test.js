import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect, vi } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  createPlan,
  createShuffleTrack,
  getTrack,
  shuffleTrackId,
  updateWordInBank,
  exportAll,
  importAll,
} from '../src/data/db.js';
import {
  getBuiltinCollocations,
  parseCollocationInput,
  formatCollocationLines,
} from '../src/core/collocations.js';
import {
  parseYoudaoCollocationsJson,
  fetchOnlineCollocations,
  saveWordCollocations,
  getWordCollocationsMap,
  resolveWordCollocations,
  batchImportCollocationsForWords,
} from '../src/data/collocationsStore.js';
import { parseCsv, parseJson } from '../src/core/importer.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.22 flipped-card confusable click fix & fixed collocations system (Scheme A)', () => {
  it('bypasses deckCard swipe/flip handlers for confusable and collocation controls and raises flipped back z-index', () => {
    const deckJs = readFileSync(resolve('src/ui/deckCard.js'), 'utf8');
    const css = readFileSync(resolve('src/styles.css'), 'utf8');

    expect(deckJs).toContain("'[data-confusable-box]'");
    expect(deckJs).toContain("'[data-cf-speak]'");
    expect(deckJs).toContain("'[data-collocation-box]'");
    expect(deckJs).toContain("'[data-colloc-speak]'");
    expect(deckJs).toContain('!downTarget?.closest?.(BYPASS_SELECTOR)');
    expect(css).toMatch(/\.mc-flip-card\.flipped\s+\.mc-flip-back\s*\{[\s\S]*?z-index:\s*3;/);
  });

  it('provides built-in ZSB/CET-4 collocations with inflection matching and clean text parsing', () => {
    const evade = getBuiltinCollocations('evade');
    expect(evade.some((x) => x.phrase.includes('evade tax'))).toBe(true);
    expect(getBuiltinCollocations('evading').some((x) => x.phrase.includes('evade tax'))).toBe(true);
    expect(getBuiltinCollocations('adapted').some((x) => x.phrase.includes('adapt to'))).toBe(true);
    expect(getBuiltinCollocations('adopt').some((x) => x.phrase.includes('adopt a'))).toBe(true);
    expect(getBuiltinCollocations('affect').some((x) => x.phrase.includes('affect health'))).toBe(true);
    expect(getBuiltinCollocations('effect').some((x) => x.phrase.includes('effect on'))).toBe(true);

    const parsed = parseCollocationInput('evade tax 逃税\nevade responsibility 逃避责任\nEvade Tax 逃税\ninvade a country | 入侵国家');
    expect(parsed).toEqual([
      { phrase: 'evade tax', zh: '逃税' },
      { phrase: 'evade responsibility', zh: '逃避责任' },
      { phrase: 'invade a country', zh: '入侵国家' },
    ]);
    expect(formatCollocationLines(parsed)).toBe('evade tax 逃税\nevade responsibility 逃避责任\ninvade a country 入侵国家');
  });

  it('parses Youdao phrs/web_trans JSON, fetches online, protects manual edits, batch-imports and survives backup', async () => {
    const sampleYoudao = {
      phrs: {
        phrs: [
          { phr: { headword: { l: { i: 'quench one\'s thirst' } }, trs: [{ tr: { l: { i: '解渴' } } }] } },
        ],
      },
      web_trans: {
        'web-translation': [
          { key: 'quench', trans: [{ value: '熄灭' }] },
          { key: 'quench the fire', trans: [{ value: '扑灭大火' }] },
          { key: 'unrelated phrase', trans: [{ value: '无关短语' }] },
        ],
      },
    };

    const parsed = parseYoudaoCollocationsJson(sampleYoudao, 'quench', { limit: 6 });
    expect(parsed).toEqual([
      { phrase: 'quench one\'s thirst', zh: '解渴' },
      { phrase: 'quench the fire', zh: '扑灭大火' },
    ]);

    const mockFetch = vi.fn(async () => ({
      ok: true,
      json: async () => sampleYoudao,
    }));

    const fetched = await fetchOnlineCollocations('quench', { fetchImpl: mockFetch, limit: 4 });
    expect(fetched).toHaveLength(2);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // 手动编辑优先且不被批量导入覆盖
    await saveWordCollocations('adapt', [{ phrase: 'adapt quickly', zh: '快速适应' }], { source: 'manual' });
    const progressEvents = [];
    const batchRes = await batchImportCollocationsForWords(
      [
        { word: 'adapt', meaning: '适应' },
        { word: 'evade', meaning: '逃避' },
        { word: 'quench', meaning: '解渴' },
      ],
      {
        fetchImpl: mockFetch,
        concurrency: 2,
        onProgress: (info) => progressEvents.push(info),
      },
    );

    expect(batchRes.skippedCount).toBe(1);
    expect(batchRes.builtinCount).toBe(1);
    expect(batchRes.onlineCount).toBe(1);
    expect(progressEvents.length).toBeGreaterThanOrEqual(2);

    const mapAfter = await getWordCollocationsMap();
    expect(resolveWordCollocations('adapt', mapAfter).items[0].phrase).toBe('adapt quickly');
    expect(resolveWordCollocations('evade', mapAfter).items[0].phrase).toBe('evade tax');
    expect(resolveWordCollocations('quench', mapAfter).items[0].phrase).toBe('quench one\'s thirst');

    // 备份恢复保留 wordCollocations
    await createBankFromItems('B1', [{ word: 'adapt', meaning: '适应' }]);
    const snap = await exportAll();
    await deleteDB();
    await importAll(snap);
    const restored = await getWordCollocationsMap();
    expect(restored.quench.items[0].phrase).toBe('quench one\'s thirst');
    expect(restored.adapt.source).toBe('manual');
  });

  it('imports CSV/JSON collocations and syncs phrases across sequential and shuffle tracks', async () => {
    const csv = parseCsv('word,meaning,搭配\nevade,逃脱,evade tax 逃税;evade the question 回避问题');
    expect(csv.items[0].phrases).toBe('evade tax 逃税;evade the question 回避问题');

    const json = parseJson(JSON.stringify([
      { word: 'adopt', meaning: '采纳', collocations: ['adopt a plan 采纳计划'] },
    ]));
    expect(json.items[0].phrases).toEqual(['adopt a plan 采纳计划']);

    const { bank, track } = await createBankFromItems('搭配测试库', [
      { word: 'evade', meaning: '逃脱' },
    ]);
    await createPlan(bank.id, { partCount: 1, mode: 'sequential' });
    await createShuffleTrack(bank.id);
    const wId = track.words[0].id;
    await updateWordInBank(bank.id, wId, {
      phrases: [{ phrase: 'evade tax', zh: '逃税' }],
    });

    const seq = await getTrack(bank.id);
    const rnd = await getTrack(shuffleTrackId(bank.id));
    expect(seq.words[0].phrases).toEqual([{ phrase: 'evade tax', zh: '逃税' }]);
    expect(rnd.words[0].phrases).toEqual([{ phrase: 'evade tax', zh: '逃税' }]);
  });

  it('keeps version synced at 0.19.22 / versionCode 42 and wires UI cleanly', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');
    const wlJs = readFileSync(resolve('src/ui/wordlist.js'), 'utf8');
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    const cardJs = readFileSync(resolve('src/ui/card.js'), 'utf8');

    expect(pkg.version).toBeTruthy();
    expect(gradle.match(/versionName\s+"([^"]+)"/)?.[1]).toBe(pkg.version);
    expect(diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1]).toBe(pkg.version);
    expect(Number(gradle.match(/versionCode\s+(\d+)/)?.[1])).toBeGreaterThanOrEqual(42);

    expect(wlJs).toContain('data-batch-colloc');
    expect(wlJs).toContain('data-speak-phrase');
    expect(mcJs).toContain('import-hard-colloc');
    expect(mcJs).toContain('data-mc-colloc-slot');
    expect(cardJs).toContain('data-cz-colloc-slot');
  });
});
