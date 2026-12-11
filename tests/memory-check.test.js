import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  listBanks,
  getTrack,
  createPlan,
  updatePlan,
  createShuffleTrack,
  shuffleTrackId,
  getUnifiedHardBank,
  addWordToUnifiedHardBank,
  isUnifiedHardBank,
  deleteBank,
  exportAll,
  importAll,
  saveProgressEntry,
} from '../src/data/db.js';
import { getSettings, saveSettings } from '../src/data/settings.js';
import { isBankCompleted } from '../src/core/stats.js';
import {
  MEMORY_CHECK_TIMEOUT_MS,
  MEMORY_CHECK_PRESET_SECS,
  normalizeMemoryCheckMode,
  normalizeMemoryCheckSec,
  memoryCheckSecToMs,
  formatSecLabel,
  filterSelectableUnitBanks,
  buildMemoryCheckQueue,
  prepareDirectionalQueue,
  summarizeMemoryCheck,
} from '../src/core/memoryCheck.js';
import { HOUR } from '../src/core/constants.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('memoryCheck pure logic', () => {
  it('uses 3000ms timeout window', () => {
    expect(MEMORY_CHECK_TIMEOUT_MS).toBe(3000);
  });

  it('filters out sentence banks and unified hard-word bank from unit selector', () => {
    const banks = [
      { id: 'b1', name: 'Lesson 1', kind: 'word' },
      { id: 's1', name: 'Sentence 1', kind: 'sentence' },
      { id: 'h1', name: '难词本', kind: 'word', isUnifiedHardBank: true },
      { id: 'h2', name: '难词本', kind: 'word' },
      { id: 'b2', name: 'Lesson 2', kind: 'word' },
    ];
    const selectable = filterSelectableUnitBanks(banks, 'h1');
    expect(selectable.map((b) => b.id)).toEqual(['b1', 'b2']);
  });

  it('merges multi-unit queues, deduplicates across units, and preserves unit sources', () => {
    const unitEntries = [
      {
        bank: { id: 'b1', name: 'Lesson 1' },
        words: [
          { id: 'w1', word: 'abandon', meaning: '', phonetic: '/əˈbændən/' },
          { id: 'w2', word: 'brisk', meaning: '轻快的' },
        ],
      },
      {
        bank: { id: 'b2', name: 'Lesson 2' },
        words: [
          { id: 'w3', word: '  Abandon ', meaning: '放弃' },
          { id: 'w4', word: 'candid', meaning: '坦率的' },
          { id: 'w5', word: '   ' },
        ],
      },
    ];

    const seq = buildMemoryCheckQueue(unitEntries, { shuffle: false, dedupe: true });
    expect(seq).toHaveLength(3);
    expect(seq.map((i) => i.word.word)).toEqual(['abandon', 'brisk', 'candid']);
    expect(seq[0].sourceBanks).toEqual(['Lesson 1', 'Lesson 2']);
    expect(seq[0].word.meaning).toBe('放弃');
    expect(seq[0].word.phonetic).toBe('/əˈbændən/');

    const shuffled = buildMemoryCheckQueue(unitEntries, {
      shuffle: true,
      dedupe: true,
      rng: () => 0,
    });
    expect(shuffled).toHaveLength(3);
    expect(shuffled.map((i) => i.word.word)).toEqual(['brisk', 'candid', 'abandon']);
  });

  it('summarizes memory strength percentage and weak-word breakdown', () => {
    const summary = summarizeMemoryCheck([
      { item: { word: { word: 'one' } }, outcome: 'familiar', addedToHard: false, alreadyInHard: false },
      { item: { word: { word: 'two' } }, outcome: 'familiar', addedToHard: false, alreadyInHard: false },
      { item: { word: { word: 'three' } }, outcome: 'timeout', addedToHard: true, alreadyInHard: false },
      { item: { word: { word: 'four' } }, outcome: 'unfamiliar', addedToHard: false, alreadyInHard: true },
    ]);

    expect(summary.total).toBe(4);
    expect(summary.familiarCount).toBe(2);
    expect(summary.timeoutCount).toBe(1);
    expect(summary.unfamiliarCount).toBe(1);
    expect(summary.hardTotal).toBe(2);
    expect(summary.newlyAddedCount).toBe(1);
    expect(summary.alreadyInHardCount).toBe(1);
    expect(summary.strengthPercent).toBe(50);
    expect(summary.hardRecords).toHaveLength(2);
  });

  it('normalizes modes, custom seconds (1-30s, 0.5s step), and assigns directional queues', () => {
    expect(MEMORY_CHECK_PRESET_SECS).toEqual([2, 3, 5, 8]);
    expect(normalizeMemoryCheckMode('cn-en')).toBe('cn-en');
    expect(normalizeMemoryCheckMode('mixed')).toBe('mixed');
    expect(normalizeMemoryCheckMode('audio')).toBe('audio');
    expect(normalizeMemoryCheckMode('invalid')).toBe('en-cn');

    expect(normalizeMemoryCheckSec(undefined)).toBe(3);
    expect(normalizeMemoryCheckSec(-5)).toBe(3);
    expect(normalizeMemoryCheckSec(0.2)).toBe(1);
    expect(normalizeMemoryCheckSec(4.7)).toBe(4.5);
    expect(normalizeMemoryCheckSec(45)).toBe(30);
    expect(memoryCheckSecToMs(4.5)).toBe(4500);
    expect(formatSecLabel(3)).toBe('3');
    expect(formatSecLabel(4.5)).toBe('4.5');

    const baseQueue = [
      { key: 'alpha', word: { id: '1', word: 'alpha', meaning: '阿尔法' }, sourceBanks: ['Lesson 1'] },
      { key: 'beta', word: { id: '2', word: 'beta', meaning: '' }, sourceBanks: ['Lesson 1'] },
    ];

    const cnEn = prepareDirectionalQueue(baseQueue, (it) => it.word, { mode: 'cn-en' });
    expect(cnEn.skippedNoMeaning).toBe(1);
    expect(cnEn.items).toHaveLength(1);
    expect(cnEn.items[0].cardMode).toBe('cn-en');

    const mixed = prepareDirectionalQueue(baseQueue, (it) => it.word, {
      mode: 'mixed',
      rng: () => 0.1,
    });
    expect(mixed.skippedNoMeaning).toBe(0);
    expect(mixed.items.map((i) => i.cardMode)).toEqual(['cn-en', 'en-cn']);

    const audio = prepareDirectionalQueue(baseQueue, (it) => it.word, { mode: 'audio' });
    expect(audio.items.map((i) => i.cardMode)).toEqual(['audio', 'audio']);
  });
});

describe('unified hard bank persistence', () => {
  it('auto-creates a single 难词本 and merges weak words from Lesson 1 and Lesson 2 without mutating source units', async () => {
    const l1 = await createBankFromItems('Lesson 1', [
      { word: 'abandon', meaning: '放弃' },
      { word: 'absorb', meaning: '吸收' },
    ]);
    const l2 = await createBankFromItems('Lesson 2', [
      { word: 'benevolent', meaning: '仁慈的' },
    ]);

    await saveProgressEntry(l1.bank.id, l1.track.words[0].id, {
      stage: 3,
      firstStudyAt: 1000,
      lastReviewAt: 2000,
      nextReviewAt: 2000 + 24 * HOUR,
      consecutivePass: 3,
    });

    const r1 = await addWordToUnifiedHardBank({
      word: l1.track.words[0].word,
      meaning: l1.track.words[0].meaning,
      sourceBankName: 'Lesson 1',
    });
    const r2 = await addWordToUnifiedHardBank({
      word: l2.track.words[0].word,
      meaning: l2.track.words[0].meaning,
      sourceBankName: 'Lesson 2',
    });

    expect(r1.added).toBe(true);
    expect(r2.added).toBe(true);
    expect(r1.bankId).toBe(r2.bankId);
    expect(r1.bankName).toBe('难词本');
    expect(r1.word.id).not.toBe(l1.track.words[0].id);

    const hard = await getUnifiedHardBank();
    expect(hard).not.toBeNull();
    expect(isUnifiedHardBank(hard.bank)).toBe(true);
    expect(hard.track.words.map((w) => w.word)).toEqual(['abandon', 'benevolent']);
    expect(hard.track.words.map((w) => w.sourceBankName)).toEqual(['Lesson 1', 'Lesson 2']);

    const banks = await listBanks();
    expect(banks.filter((b) => isUnifiedHardBank(b))).toHaveLength(1);

    // 源单元词表与进度未被修改
    const l1TrackAfter = await getTrack(l1.bank.id);
    expect(l1TrackAfter.words).toHaveLength(2);
    expect(l1TrackAfter.progress[l1.track.words[0].id].stage).toBe(3);
  });

  it('serializes concurrent inserts and deduplicates repeats while backfilling missing fields', async () => {
    const results = await Promise.all([
      addWordToUnifiedHardBank({ word: 'candid', meaning: '', sourceBankName: 'Lesson 1' }),
      addWordToUnifiedHardBank({ word: 'Candid', meaning: '坦率的', phonetic: '/ˈkændɪd/', sourceBankName: 'Lesson 2' }),
      addWordToUnifiedHardBank({ word: 'diligent', meaning: '勤奋的', sourceBankName: 'Lesson 2' }),
    ]);

    expect(results[0].added).toBe(true);
    expect(results[1].added).toBe(false);
    expect(results[1].alreadyExists).toBe(true);
    expect(results[2].added).toBe(true);
    expect(results[0].bankId).toBe(results[2].bankId);

    const banks = await listBanks();
    expect(banks).toHaveLength(1);

    const hard = await getUnifiedHardBank();
    expect(hard.track.words).toHaveLength(2);
    expect(hard.track.words[0].meaning).toBe('坦率的');
    expect(hard.track.words[0].phonetic).toBe('/ˈkændɪd/');
  });

  it('rewinds a completed 难词本 plan and mirrors new hard words to shuffle track', async () => {
    const first = await addWordToUnifiedHardBank({ word: 'alpha', meaning: '阿尔法' });
    await createPlan(first.bankId, { partCount: 1, mode: 'even' });
    await updatePlan(first.bankId, { currentPart: 2, partCompletedAt: 5000, partCompletedPart: 1 });
    await createShuffleTrack(first.bankId);
    await updatePlan(shuffleTrackId(first.bankId), { currentPart: 2, partCompletedAt: 5000, partCompletedPart: 1 });

    const beforeSeq = await getTrack(first.bankId);
    expect(isBankCompleted(beforeSeq.plan)).toBe(true);

    const second = await addWordToUnifiedHardBank({ word: 'beta', meaning: '贝塔', sourceBankName: 'Lesson 2' });
    expect(second.added).toBe(true);
    expect(second.part).toBe(1);

    const afterSeq = await getTrack(first.bankId);
    expect(afterSeq.words).toHaveLength(2);
    expect(afterSeq.plan.totalWords).toBe(2);
    expect(afterSeq.plan.currentPart).toBe(1);
    expect(isBankCompleted(afterSeq.plan)).toBe(false);

    const afterRnd = await getTrack(shuffleTrackId(first.bankId));
    expect(afterRnd.words).toHaveLength(2);
    expect(afterRnd.words[1].id).toBe(second.word.id);
    expect(afterRnd.plan.totalWords).toBe(2);
    expect(isBankCompleted(afterRnd.plan)).toBe(false);
  });

  it('survives JSON backup export/import round-trip and allows clean deletion', async () => {
    const added = await addWordToUnifiedHardBank({ word: 'ephemeral', meaning: '短暂的' });
    const dump = await exportAll();
    await deleteDB();
    await importAll(dump);

    const restored = await getUnifiedHardBank();
    expect(restored.bank.id).toBe(added.bankId);
    expect(restored.track.words.map((w) => w.word)).toEqual(['ephemeral']);

    const next = await addWordToUnifiedHardBank({ word: 'frugal', meaning: '节俭的' });
    expect(next.bankId).toBe(added.bankId);
    expect(next.added).toBe(true);

    await deleteBank(added.bankId);
    expect(await getUnifiedHardBank()).toBeNull();
  });

  it('persists memory check mode, custom timer seconds, and order in settings', async () => {
    const defaults = await getSettings();
    expect(defaults.memoryCheckMode).toBe('en-cn');
    expect(defaults.memoryCheckSec).toBe(3);
    expect(defaults.memoryCheckOrder).toBe('seq');

    await saveSettings({ memoryCheckMode: 'mixed', memoryCheckSec: 5.5, memoryCheckOrder: 'rnd' });
    const updated = await getSettings();
    expect(updated.memoryCheckMode).toBe('mixed');
    expect(updated.memoryCheckSec).toBe(5.5);
    expect(updated.memoryCheckOrder).toBe('rnd');
  });
});
