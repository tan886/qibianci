import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  createPlan,
  saveProgressEntry,
  exportAll,
  importAll,
  listBanks,
  getTrack,
  kvSet,
  kvGet,
} from '../src/data/db.js';

beforeEach(async () => { await deleteDB(); });
afterAll(async () => { await deleteDB(); });

describe('备份导出 / 导入', () => {
  it('完整往返：词库、计划、进度、打卡、设置', async () => {
    const { bank } = await createBankFromItems('备份词库', [
      { word: 'apple', meaning: '苹果' },
      { word: 'banana', meaning: '香蕉' },
    ]);
    await createPlan(bank.id, { partCount: 1 });
    const track = await getTrack(bank.id);
    await saveProgressEntry(bank.id, track.words[0].id, {
      stage: 2,
      firstStudyAt: Date.now(),
      nextReviewAt: Date.now() + 1_800_000,
    });
    await kvSet('checkins', { '2026-01-01': { count: 2, time: 1 } });
    await kvSet('studyDraft:x', { cursor: 3 });

    const backup = await exportAll();
    expect(backup.banks).toHaveLength(1);
    expect(backup.tracks).toHaveLength(1);
    expect(backup.kv.some((row) => row.key === 'checkins')).toBe(true);
    expect(backup.kv.some((row) => row.key === 'studyDraft:x')).toBe(false);

    await deleteDB();
    await importAll(backup);

    const banks = await listBanks();
    expect(banks).toHaveLength(1);
    expect(banks[0].name).toBe('备份词库');
    const restored = await getTrack(banks[0].id);
    expect(restored.words[0].id).toBe(track.words[0].id);
    expect(restored.plan.partCount).toBe(1);
    expect(restored.progress[track.words[0].id].stage).toBe(2);
    expect(await kvGet('checkins')).toEqual({ '2026-01-01': { count: 2, time: 1 } });
  });

  it('格式不对会拒绝', async () => {
    await expect(importAll({ banks: [] })).rejects.toThrow('格式');
    await expect(importAll({ banks: [], tracks: [], kv: [] })).rejects.toThrow('没有词库');
  });
});
