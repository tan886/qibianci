import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  getBank,
  getTrack,
  createPlan,
  saveProgressEntry,
  restoreProgressEntry,
  deleteWordFromBank,
  addWordToUnifiedHardBank,
  getUnifiedHardBank,
  mergeBanksToNewBank,
} from '../src/data/db.js';
import { getSettings, saveSettings } from '../src/data/settings.js';
import {
  HARD_ELIMINATION_TARGET_PASSES,
  nextHardEliminationState,
  summarizeHardElimination,
} from '../src/core/memoryCheck.js';
import { THEMES, normalizeTheme } from '../src/ui/themes.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.5 hard-word 2x elimination & undo rollback', () => {
  it('requeues on 1st familiar pass, eliminates on 2nd consecutive pass, and resets on miss', () => {
    expect(HARD_ELIMINATION_TARGET_PASSES).toBe(2);

    const item = { key: 'apple', word: { id: 'w1', word: 'apple', meaning: '苹果' }, sourceBanks: ['Lesson 1'] };
    const streakMap = new Map();
    const queue = [item];

    // 第 1 次对上：排到队尾
    const step1 = nextHardEliminationState({ queue, index: 0, streakMap, outcome: 'familiar' });
    expect(step1.action).toBe('requeue');
    expect(step1.nextStreak).toBe(1);
    expect(step1.requeuedItem.passCount).toBe(1);
    streakMap.set(item.key, step1.nextStreak);
    queue.push(step1.requeuedItem);

    // 第 2 次对上：正式移出难词本
    const step2 = nextHardEliminationState({ queue, index: 1, streakMap, outcome: 'familiar' });
    expect(step2.action).toBe('remove');
    expect(step2.nextStreak).toBe(2);

    // 若第 2 次超时/不熟：连对清零并保留在难词本，不无限重排
    const stepMiss = nextHardEliminationState({ queue, index: 1, streakMap, outcome: 'timeout' });
    expect(stepMiss.action).toBe('keep');
    expect(stepMiss.nextStreak).toBe(0);
    expect(stepMiss.requeuedItem).toBeNull();
  });

  it('summarizes unique eliminated vs kept words cleanly', () => {
    const a = { key: 'alpha', word: { word: 'alpha' }, sourceBanks: ['Lesson 1'] };
    const b = { key: 'beta', word: { word: 'beta' }, sourceBanks: ['Lesson 2'] };
    const summary = summarizeHardElimination([
      { item: a, outcome: 'familiar', eliminated: false, passCount: 1 },
      { item: b, outcome: 'timeout', eliminated: false, passCount: 0 },
      { item: a, outcome: 'familiar', eliminated: true, passCount: 2 },
    ]);

    expect(summary.totalAttempts).toBe(3);
    expect(summary.uniqueTotal).toBe(2);
    expect(summary.removedCount).toBe(1);
    expect(summary.keptCount).toBe(1);
    expect(summary.strengthPercent).toBe(50);
    expect(summary.removedRecords.map((r) => r.item.key)).toEqual(['alpha']);
    expect(summary.keptRecords.map((r) => r.item.key)).toEqual(['beta']);
  });

  it('removes eliminated words from unified hard bank without affecting source unit, and supports restore', async () => {
    const lesson = await createBankFromItems('Lesson A', [
      { word: 'resilient', meaning: '有韧性的' },
      { word: 'vivid', meaning: '生动的' },
    ]);
    await saveProgressEntry(lesson.bank.id, lesson.track.words[0].id, { stage: 4, consecutivePass: 4 });

    const added = await addWordToUnifiedHardBank({
      word: 'resilient',
      meaning: '有韧性的',
      sourceBankName: 'Lesson A',
    });
    await createPlan(added.bankId, { partCount: 1, mode: 'even' });
    await deleteWordFromBank(added.bankId, added.word.id);

    const hardAfterDelete = await getUnifiedHardBank();
    expect(hardAfterDelete.track.words).toHaveLength(0);
    expect(hardAfterDelete.track.plan.totalWords).toBe(0);

    // 原 A 词表及进度完全不受影响
    const lessonAfter = await getTrack(lesson.bank.id);
    expect(lessonAfter.words).toHaveLength(2);
    expect(lessonAfter.progress[lesson.track.words[0].id].stage).toBe(4);

    // 误删恢复放回
    const restored = await addWordToUnifiedHardBank({
      word: 'resilient',
      meaning: '有韧性的',
      sourceBankName: 'Lesson A',
    });
    expect(restored.added).toBe(true);
    const hardAfterRestore = await getUnifiedHardBank();
    expect(hardAfterRestore.track.words).toHaveLength(1);
    expect(hardAfterRestore.track.plan.totalWords).toBe(1);
  });

  it('restores single progress entry accurately on study/review/quickbrush undo', async () => {
    const bank = await createBankFromItems('UndoBank', [{ word: 'anchor', meaning: '锚' }]);
    const wId = bank.track.words[0].id;

    // 原本无进度 → 记为不熟 → 撤回清除
    await saveProgressEntry(bank.bank.id, wId, { failCount: 1 });
    expect((await getTrack(bank.bank.id)).progress[wId].failCount).toBe(1);
    await restoreProgressEntry(bank.bank.id, wId, null);
    expect((await getTrack(bank.bank.id)).progress[wId]).toBeUndefined();

    // 原本已有进度 → 修改 → 精确还原旧快照
    await saveProgressEntry(bank.bank.id, wId, { stage: 2, consecutivePass: 2 });
    const snap = { ...(await getTrack(bank.bank.id)).progress[wId] };
    await saveProgressEntry(bank.bank.id, wId, { consecutivePass: 0, failCount: 1 });
    await restoreProgressEntry(bank.bank.id, wId, snap);
    const after = (await getTrack(bank.bank.id)).progress[wId];
    expect(after.stage).toBe(2);
    expect(after.consecutivePass).toBe(2);
    expect(after.failCount).toBe(0);
  });
});

describe('0.19.5 multi-bank merge, 8 themes, and new settings defaults', () => {
  it('merges multiple word banks into a new deduplicated bank while keeping originals intact', async () => {
    const b1 = await createBankFromItems('Unit 1', [
      { word: 'apple', meaning: '', phonetic: '/ˈæpl/' },
      { word: 'brisk', meaning: '轻快的' },
    ]);
    const b2 = await createBankFromItems('Unit 2', [
      { word: 'Apple', meaning: '苹果' },
      { word: 'candid', meaning: '坦率的' },
    ]);
    const s1 = await createBankFromItems('Sentences', [{ word: 'How are you?', meaning: '你好吗？' }], {
      kind: 'sentence',
    });

    await expect(mergeBanksToNewBank([b1.bank.id], 'OnlyOne')).rejects.toThrow('至少选择 2 个');
    await expect(mergeBanksToNewBank([b1.bank.id, s1.bank.id], 'Mixed')).rejects.toThrow('类型不同');

    const res = await mergeBanksToNewBank([b1.bank.id, b2.bank.id], 'Unit 1 + Unit 2');
    expect(res.bank.name).toBe('Unit 1 + Unit 2');
    expect(res.totalWords).toBe(3);
    expect(res.duplicateCount).toBe(1);
    expect(res.track.words.map((w) => w.word)).toEqual(['apple', 'brisk', 'candid']);
    expect(res.track.words[0].meaning).toBe('苹果');
    expect(res.track.words[0].phonetic).toBe('/ˈæpl/');
    expect(res.track.words[0].id).not.toBe(b1.track.words[0].id);

    // 原词表保持独立存在
    expect((await getBank(b1.bank.id)).name).toBe('Unit 1');
    expect((await getTrack(b1.bank.id)).words).toHaveLength(2);
    expect((await getTrack(b2.bank.id)).words).toHaveLength(2);
  });

  it('exposes 8 themes (including Claude dark/light and Liquid Glass) and updated settings defaults', async () => {
    expect(THEMES).toHaveLength(8);
    expect(THEMES.filter((t) => t.tone === 'dark')).toHaveLength(4);
    expect(THEMES.filter((t) => t.tone === 'light')).toHaveLength(4);
    expect(THEMES.some((t) => t.id === 'claude-light')).toBe(true);
    expect(THEMES.some((t) => t.id === 'claude-dark')).toBe(true);
    expect(THEMES.some((t) => t.id === 'glass-dark' && t.glass)).toBe(true);
    expect(THEMES.some((t) => t.id === 'glass-light' && t.glass)).toBe(true);
    expect(normalizeTheme('unknown')).toBe('dark');
    expect(normalizeTheme('claude-light')).toBe('claude-light');

    const defaults = await getSettings();
    expect(defaults.autoSpeakSentence).toBe(true);
    expect(defaults.animationsEnabled).toBe(true);
    expect(defaults.quickBrushDir).toBe('en-cn');

    await saveSettings({
      theme: 'glass-dark',
      autoSpeakSentence: false,
      animationsEnabled: false,
      quickBrushDir: 'cn-en',
    });
    const updated = await getSettings();
    expect(updated.theme).toBe('glass-dark');
    expect(updated.autoSpeakSentence).toBe(false);
    expect(updated.animationsEnabled).toBe(false);
    expect(updated.quickBrushDir).toBe('cn-en');
  });
});
