import 'fake-indexeddb/auto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  exportAll,
  MEMORY_CHECK_DRAFT_KEY,
  saveMemoryCheckDraft,
  getMemoryCheckDraft,
  clearMemoryCheckDraft,
} from '../src/data/db.js';
import {
  blankHardMeta,
  advanceHardMeta,
  summarizeHardTiers,
} from '../src/data/hardMeta.js';
import {
  MIN_HARD_BATCH_SIZE,
  DEFAULT_HARD_BATCH_SIZE,
  MIN_REQUEUE_GAP,
  normalizeHardBatchSize,
  splitHardWordsIntoBatches,
  appendRequeuedItemWithSpacer,
} from '../src/core/memoryCheck.js';
import { BACKEND_MODES } from '../src/platform/llm/backendPolicy.js';

function makeWords(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `w${i + 1}`,
    word: `word${i + 1}`,
    meaning: `释义${i + 1}`,
  }));
}

function makeQueue(n) {
  return makeWords(n).map((w) => ({
    key: w.word.toLowerCase(),
    word: w,
    cardMode: 'en-cn',
    sourceBanks: ['难词本'],
  }));
}

beforeEach(async () => { await deleteDB(); });
afterAll(async () => { await deleteDB(); });

describe('v0.19.27 检测进度存档 + 难词分组防误判 + 移除付费语音与混合模式', () => {
  it('saves, restores, clears memoryCheckDraft and excludes it from backup exports', async () => {
    await createBankFromItems('Unit1', makeWords(3));
    expect(await getMemoryCheckDraft()).toBeNull();

    const draft = {
      version: 1,
      sessionKind: 'hard-eliminate',
      mode: 'en-cn',
      index: 12,
      queue: makeQueue(30),
      streakEntries: [['word3', 1], ['word7', 1]],
      records: [{ outcome: 'familiar' }],
      history: [{ prevIndex: 11 }],
    };
    await saveMemoryCheckDraft(draft);
    const loaded = await getMemoryCheckDraft();
    expect(loaded.index).toBe(12);
    expect(loaded.queue).toHaveLength(30);
    expect(loaded.streakEntries).toEqual([['word3', 1], ['word7', 1]]);
    expect(loaded.savedAt).toBeGreaterThan(0);

    const exported = await exportAll();
    expect(exported.kv.some((r) => r.key === MEMORY_CHECK_DRAFT_KEY)).toBe(false);

    await clearMemoryCheckDraft();
    expect(await getMemoryCheckDraft()).toBeNull();
  });

  it('enforces MIN_HARD_BATCH_SIZE=20 and balances/merges small remainder tail groups', () => {
    expect(MIN_HARD_BATCH_SIZE).toBe(20);
    expect(DEFAULT_HARD_BATCH_SIZE).toBe(30);
    expect(normalizeHardBatchSize(0)).toBe(0);
    expect(normalizeHardBatchSize('all')).toBe(0);
    expect(normalizeHardBatchSize(5)).toBe(20);
    expect(normalizeHardBatchSize(12)).toBe(20);
    expect(normalizeHardBatchSize(30)).toBe(30);
    expect(normalizeHardBatchSize(999)).toBe(200);
    expect(normalizeHardBatchSize(NaN)).toBe(30);

    expect(splitHardWordsIntoBatches([], 30)).toEqual([]);
    expect(splitHardWordsIntoBatches(makeWords(12), 30).map((g) => g.length)).toEqual([12]);
    expect(splitHardWordsIntoBatches(makeWords(46), 30).map((g) => g.length)).toEqual([23, 23]);
    expect(splitHardWordsIntoBatches(makeWords(95), 30).map((g) => g.length)).toEqual([30, 30, 35]);
    expect(splitHardWordsIntoBatches(makeWords(100), 30).map((g) => g.length)).toEqual([30, 30, 20, 20]);
    expect(splitHardWordsIntoBatches(makeWords(100), 0).map((g) => g.length)).toEqual([100]);
  });

  it('rotates untested / least-recently-checked hard words to the front via lastCheckedAt', () => {
    const words = makeWords(3);
    const failedOld = advanceHardMeta(blankHardMeta('word1'), {
      outcome: 'unfamiliar',
      nowTs: 5000,
    }).entry;
    const failedNew = advanceHardMeta(blankHardMeta('word2'), {
      outcome: 'unfamiliar',
      nowTs: 9000,
    }).entry;
    const metaMap = {
      word1: failedOld,
      word2: failedNew,
      // word3 untested (lastCheckedAt = 0)
    };
    const tiers = summarizeHardTiers(words, metaMap, 10000);
    expect(tiers.hardList.map((x) => x.word.word)).toEqual(['word3', 'word1', 'word2']);
  });

  it('inserts anti-echo interference spacers when tail gap < 6 and rolls back cleanly', () => {
    expect(MIN_REQUEUE_GAP).toBe(6);

    // 1. 队尾剩余 >= 6 张卡：直接追加，不插垫词
    const qLong = makeQueue(10);
    const resLong = appendRequeuedItemWithSpacer(qLong, 1, { ...qLong[1], passCount: 1 });
    expect(resLong.spacersAdded).toBe(0);
    expect(qLong).toHaveLength(11);
    expect(qLong[10].key).toBe('word2');

    // 2. 测到第 30 张（最后一张）：剩余 0 张卡 → 自动补足 6 张去重垫词
    const qTail = makeQueue(30);
    const prevLen = qTail.length;
    const target = { ...qTail[29], passCount: 1 };
    const extra = [{
      key: 'confusable1',
      word: { word: 'confusable1', meaning: '易混词1' },
      sourceBanks: ['易混干扰'],
    }];
    const resTail = appendRequeuedItemWithSpacer(qTail, 29, target, {
      minGap: 6,
      extraCandidates: extra,
    });
    expect(resTail.spacersAdded).toBe(6);
    const inserted = qTail.slice(prevLen, qTail.length - 1);
    expect(inserted).toHaveLength(6);
    expect(inserted[0].key).toBe('confusable1');
    expect(inserted.every((x) => x.isEchoSpacer && x.isConfusableCompanion)).toBe(true);
    expect(inserted.some((x) => x.key === target.key)).toBe(false);
    expect(qTail[qTail.length - 1].key).toBe(target.key);

    // 撤回时按 prevQueueLength 截断即可完整回滚
    qTail.length = prevLen;
    expect(qTail).toHaveLength(30);
  });

  it('removes paid Baidu/Tencent TTS files/UI and removes LLM hybrid mode cleanly', () => {
    expect(existsSync(resolve('src/platform/baiduTts.js'))).toBe(false);
    expect(existsSync(resolve('src/platform/tts/baidu.js'))).toBe(false);
    expect(existsSync(resolve('src/platform/tts/tencent.js'))).toBe(false);

    const ttsUi = readFileSync(resolve('src/ui/ttsSettings.js'), 'utf8');
    expect(ttsUi).toContain('data-tts-provider="free"');
    expect(ttsUi).toContain('data-tts-provider="system"');
    expect(ttsUi).not.toContain('data-tts-provider="baidu"');
    expect(ttsUi).not.toContain('data-tts-provider="tencent"');
    expect(ttsUi).not.toContain('API Key');
    expect(ttsUi).not.toContain('SecretKey');

    expect(BACKEND_MODES.map((m) => m.id)).toEqual(['cpu', 'gpu', 'auto']);

    const mcUi = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    expect(mcUi).toContain('saveMemoryCheckDraft');
    expect(mcUi).toContain('resume-draft');
    expect(mcUi).toContain('save-exit');
    expect(mcUi).toContain('appendRequeuedItemWithSpacer');
    expect(mcUi).toContain('splitHardWordsIntoBatches');
    expect(mcUi).toContain('next-hard-batch');

    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');
    expect(pkg.version).toMatch(/^0\.19\.\d+$/);
    expect(gradle.match(/versionName\s+"([^"]+)"/)?.[1]).toBe(pkg.version);
    expect(diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1]).toBe(pkg.version);
    expect(Number(gradle.match(/versionCode\s+(\d+)/)?.[1])).toBeGreaterThanOrEqual(47);
  });
});
