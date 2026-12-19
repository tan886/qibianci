import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  createPlan,
  switchTrack,
  getTrack,
  saveProgressEntry,
  saveStudyDraft,
  getStudyDraft,
  toggleMark,
  getUnifiedHardBank,
  deleteWordFromBank,
  resetBankProgress,
  syncUnitHardMarksToUnifiedBank,
  setWordMarkedInBank,
} from '../src/data/db.js';
import { buildMemoryCheckQueue } from '../src/core/memoryCheck.js';
import { parseReminderTime, REMINDER_CHANNEL_ID } from '../src/platform/notifications.js';
import { PRESET_ICONS, normalizePresetIconId } from '../src/platform/appIcon.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.11 hard-bank bidirectional sync, resetBankProgress, bank memory, flip snap, notifications, and app icons', () => {
  it('syncs single-unit toggleMark into unified hard bank without leaking across other banks', async () => {
    const a = await createBankFromItems('lesson1', [{ word: 'apple', meaning: '苹果' }]);
    const b = await createBankFromItems('lesson2', [{ word: 'banana', meaning: '香蕉' }]);

    await toggleMark(a.bank.id, a.track.words[0].id, 1);

    const hard = await getUnifiedHardBank();
    expect(hard.track.words.map((w) => w.word)).toEqual(['apple']);
    expect((await getTrack(a.bank.id)).progress[a.track.words[0].id]?.marked).toBe(true);
    expect((await getTrack(b.bank.id)).progress[b.track.words[0].id]?.marked).toBeFalsy();

    // 取消 lesson1 难词标记，因为没有其他单元标 apple，应同步从总难词本移出
    await toggleMark(a.bank.id, a.track.words[0].id, 1);
    expect((await getUnifiedHardBank()).track.words).toHaveLength(0);
  });

  it('keeps word in unified hard bank if another normal unit still has it marked', async () => {
    const a = await createBankFromItems('lesson1', [{ word: 'focus', meaning: '专注' }]);
    const b = await createBankFromItems('lesson2', [{ word: 'focus', meaning: '聚焦' }]);

    await toggleMark(a.bank.id, a.track.words[0].id, 1);
    await toggleMark(b.bank.id, b.track.words[0].id, 1);
    expect((await getUnifiedHardBank()).track.words).toHaveLength(1);

    // 仅取消 lesson1 的难词标记，lesson2 仍标难词，总难词本必须保留
    await toggleMark(a.bank.id, a.track.words[0].id, 1);
    expect((await getUnifiedHardBank()).track.words).toHaveLength(1);
    expect((await getTrack(a.bank.id)).progress[a.track.words[0].id]?.marked).toBe(false);
    expect((await getTrack(b.bank.id)).progress[b.track.words[0].id]?.marked).toBe(true);

    // 全部单元取消后总难词本才移除
    await toggleMark(b.bank.id, b.track.words[0].id, 1);
    expect((await getUnifiedHardBank()).track.words).toHaveLength(0);
  });

  it('clears unit marked flags when removed from unified hard bank while preserving words and study progress', async () => {
    const a = await createBankFromItems('lesson1', [{ word: 'vivid', meaning: '生动的' }]);
    const wid = a.track.words[0].id;
    await saveProgressEntry(a.bank.id, wid, { stage: 4, marked: true, markedAt: 100 }, 1);
    const added = await syncUnitHardMarksToUnifiedBank();
    expect(added).toBe(1);
    // 幂等重复扫描不重复写入
    expect(await syncUnitHardMarksToUnifiedBank()).toBe(0);

    const hard = await getUnifiedHardBank();
    expect(hard.track.words).toHaveLength(1);
    await deleteWordFromBank(hard.bank.id, hard.track.words[0].id);

    const refreshed = await getTrack(a.bank.id);
    expect(refreshed.words).toHaveLength(1);
    expect(refreshed.progress[wid]?.stage).toBe(4);
    expect(refreshed.progress[wid]?.marked).toBe(false);
  });

  it('includes sourceBankIds in buildMemoryCheckQueue and prevents cross-bank marking', async () => {
    const a = await createBankFromItems('lesson1', [{ word: 'alpha', meaning: '甲' }]);
    const b = await createBankFromItems('lesson2', [{ word: 'beta', meaning: '乙' }]);
    const queue = buildMemoryCheckQueue([
      { bank: a.bank, words: a.track.words },
      { bank: b.bank, words: b.track.words },
    ]);
    expect(queue[0].sourceBankIds).toEqual([a.bank.id]);
    expect(queue[1].sourceBankIds).toEqual([b.bank.id]);

    // 仅给来源单元标记 alpha，绝不影响 lesson2
    await setWordMarkedInBank(a.bank.id, 'alpha', true);
    expect((await getTrack(a.bank.id)).progress[a.track.words[0].id]?.marked).toBe(true);
    expect((await getTrack(b.bank.id)).progress[b.track.words[0].id]?.marked).toBeFalsy();
  });

  it('resets study progress, drafts, and plan state for one bank without deleting words or touching other banks', async () => {
    const a = await createBankFromItems('lesson1', [
      { word: 'cat', meaning: '猫' },
      { word: 'dog', meaning: '狗' },
    ]);
    const b = await createBankFromItems('lesson2', [{ word: 'bird', meaning: '鸟' }]);
    await createPlan(a.bank.id, { partCount: 2, mode: 'seq' });
    await switchTrack(a.bank.id, 'rnd');
    await saveProgressEntry(a.bank.id, a.track.words[0].id, { stage: 5, marked: true }, 1);
    await saveProgressEntry(b.bank.id, b.track.words[0].id, { stage: 3 }, 1);
    await saveStudyDraft(a.bank.id, { cursor: 1 });

    const res = await resetBankProgress(a.bank.id);
    expect(res.resetTracks).toBe(2);

    const aSeq = await getTrack(a.bank.id);
    expect(aSeq.words).toHaveLength(2);
    expect(aSeq.progress).toEqual({});
    expect(aSeq.plan.currentPart).toBe(1);
    expect(await getStudyDraft(a.bank.id)).toBeNull();
    expect((await getTrack(b.bank.id)).progress[b.track.words[0].id]?.stage).toBe(3);
  });

  it('parses reminder times safely and validates 6 preset app icons', () => {
    expect(parseReminderTime('8:5')).toEqual({ hour: 8, minute: 5, formatted: '08:05' });
    expect(parseReminderTime('23:59')).toEqual({ hour: 23, minute: 59, formatted: '23:59' });
    expect(parseReminderTime('bad')).toEqual({ hour: 20, minute: 0, formatted: '20:00' });
    expect(parseReminderTime('25:99')).toEqual({ hour: 20, minute: 0, formatted: '20:00' });
    expect(REMINDER_CHANNEL_ID).toBe('qibianci_reminder');

    expect(PRESET_ICONS).toHaveLength(6);
    expect(normalizePresetIconId('claude')).toBe('claude');
    expect(normalizePresetIconId('unknown')).toBe('default');
  });

  it('contains source fixes for per-kind bank memory, flip snap, reset button, notifications, and app icons', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const qbJs = readFileSync(resolve('src/ui/quickbrush.js'), 'utf8');
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    const settingsJs = readFileSync(resolve('src/ui/settings.js'), 'utf8');
    const notifJs = readFileSync(resolve('src/platform/notifications.js'), 'utf8');

    expect(homeJs).toContain('currentBankId:${kind}');
    expect(homeJs).toContain('data-action="reset-progress"');
    expect(qbJs).toContain('snapFlipToFront');
    expect(mcJs).toContain('snapFlipToFront');
    expect(notifJs).toContain('createChannel');
    expect(notifJs).toContain('sendTestReminder');
    expect(settingsJs).toContain('data-setting="reminderTime"');
    expect(settingsJs).toContain('data-test-reminder');
    expect(settingsJs).toContain('data-icon-pick=');
    expect(settingsJs).toContain('data-custom-icon-pin');
  });
});
