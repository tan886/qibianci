import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  listBanks,
  getBank,
  getTrack,
  createPlan,
  resplitPlan,
  createShuffleTrack,
  switchTrack,
  removeShuffleTrack,
  getCurrentTrackId,
  getCurrentTrack,
  saveProgressEntry,
  getProgressEntry,
  flushAll,
  installFlushHooks,
  commitStudiedWords,
  saveStudyDraft,
  getStudyDraft,
  clearStudyDraft,
  toggleMark,
  setKnown,
  clearKnown,
  appendMarkedReviewLog,
  getMarkedReviewLog,
  getStatsForTrack,
  getTrackOverview,
  deleteBank,
  shuffleTrackId,
} from '../src/data/db.js';
import { shuffleWithinParts } from '../src/core/shuffle.js';
import { HOUR, MINUTE } from '../src/core/constants.js';

const makeItems = (n) => Array.from({ length: n }, (_, i) => ({
  word: `word${i}`,
  meaning: `释义${i}`,
}));

/** 绕过内存缓存，直接读 IndexedDB 里的轨道记录 */
function readRawTrack(trackId) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('qibianci');
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('tracks', 'readonly');
      const get = tx.objectStore('tracks').get(trackId);
      get.onsuccess = () => {
        resolve(get.result);
        db.close();
      };
      get.onerror = () => {
        reject(get.error);
        db.close();
      };
    };
    request.onerror = () => reject(request.error);
  });
}

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('词库与学习计划', () => {
  it('导入即新建词库 + 一条顺序轨，默认还没计划', async () => {
    const { bank, track } = await createBankFromItems('测试词库', makeItems(6));
    expect(bank.trackMode).toBe('seq');
    expect(track.words).toHaveLength(6);
    expect(track.plan).toBeNull();
    expect((await listBanks())).toHaveLength(1);
  });

  it('空词库不能分份', async () => {
    const { bank } = await createBankFromItems('空的', []);
    await expect(createPlan(bank.id, { partCount: 1 })).rejects.toThrow('还没有单词');
  });

  it('顺序切块：part 连续分配，plan 字段完整', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(6));
    const { plan, track } = await createPlan(bank.id, { partCount: 3, mode: 'sequential' });
    expect(plan.partCount).toBe(3);
    expect(plan.currentPart).toBe(1);
    expect(plan.totalWords).toBe(6);
    expect(track.words.map((w) => w.part)).toEqual([1, 1, 2, 2, 3, 3]);
  });

  it('均匀分配：原顺序轮询进入各份', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(6));
    const { track } = await createPlan(bank.id, { partCount: 3, mode: 'even' });
    expect(track.words.map((w) => w.part)).toEqual([1, 2, 3, 1, 2, 3]);
  });

  it('重复建计划会报错', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(6));
    await createPlan(bank.id, { partCount: 2 });
    await expect(createPlan(bank.id, { partCount: 2 })).rejects.toThrow('已有学习计划');
  });

  it('重新分份：没有学习进度时可从 1 份改成 2 份', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(10));
    await createPlan(bank.id, { partCount: 1 });
    const { plan, track } = await resplitPlan(bank.id, { partCount: 2, mode: 'even' });
    expect(plan.partCount).toBe(2);
    expect(new Set(track.words.map((w) => w.part))).toEqual(new Set([1, 2]));
  });

  it('重新分份：已有 stage>=2 的词时拒绝', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(10));
    await createPlan(bank.id, { partCount: 1 });
    const track = await getTrack(bank.id);
    await saveProgressEntry(bank.id, track.words[0].id, { stage: 2 });
    await expect(resplitPlan(bank.id, { partCount: 2 })).rejects.toThrow('已有学习进度');
  });
});

describe('乱序轨', () => {
  it('没有学习计划时拒绝创建，文案照规格', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(6));
    await expect(createShuffleTrack(bank.id)).rejects.toThrow('该词库还没有学习计划，请先开始学习');
  });

  it('复制单词表、沿用份与份数、进度全空、名字加「乱序·」', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(9));
    await createPlan(bank.id, { partCount: 3, mode: 'sequential' });
    const base = await getTrack(bank.id);
    const { created, track } = await createShuffleTrack(bank.id);

    expect(created).toBe(true);
    expect(track.trackId).toBe(shuffleTrackId(bank.id));
    expect(track.name).toBe('乱序·测试词库');
    expect(track.plan.isShuffleBank).toBe(true);
    expect(track.plan.sourceBankId).toBe(bank.id);
    expect(track.plan.partCount).toBe(base.plan.partCount);
    expect(track.words.map((w) => w.part)).toEqual(base.words.map((w) => w.part));
    expect(track.words.map((w) => w.id).sort()).toEqual(base.words.map((w) => w.id).sort());
    expect(track.progress).toEqual({});
  });

  it('份内确定性洗牌：与纯函数结果一致，再建不覆盖', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(12));
    await createPlan(bank.id, { partCount: 3, mode: 'sequential' });
    const base = await getTrack(bank.id);
    const expected = shuffleWithinParts(base.words, shuffleTrackId(bank.id)).map((w) => w.id);

    const first = await createShuffleTrack(bank.id);
    expect(first.track.words.map((w) => w.id)).toEqual(expected);

    const second = await createShuffleTrack(bank.id);
    expect(second.created).toBe(false);
    expect(second.track.words.map((w) => w.id)).toEqual(expected);
  });

  it('切换 / 删除乱序轨', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(6));
    await createPlan(bank.id, { partCount: 2 });
    const res = await switchTrack(bank.id, 'rnd');
    expect(res.created).toBe(true);
    expect(await getCurrentTrackId(bank.id)).toBe(shuffleTrackId(bank.id));
    expect((await getCurrentTrack(bank.id)).trackId).toBe(shuffleTrackId(bank.id));

    await removeShuffleTrack(bank.id);
    expect(await getTrack(shuffleTrackId(bank.id))).toBeUndefined();
    expect((await getBank(bank.id)).trackMode).toBe('seq');
    expect(await getCurrentTrackId(bank.id)).toBe(bank.id);
  });
});

describe('进度与概览', () => {
  it('写进度后掌握度更新', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(6));
    await createPlan(bank.id, { partCount: 1 });
    let stats = await getStatsForTrack(bank.id);
    expect(stats.totalPercent).toBe(0);

    const track = await getTrack(bank.id);
    await saveProgressEntry(bank.id, track.words[0].id, { stage: 7 });
    stats = await getStatsForTrack(bank.id);
    expect(stats.masteredWords).toBe(1);
    expect(stats.totalPercent).toBe(17);
  });

  it('概览同时给出两条轨', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(6));
    await createPlan(bank.id, { partCount: 1 });
    await switchTrack(bank.id, 'rnd');
    const overview = await getTrackOverview(bank.id);
    expect(overview.mode).toBe('rnd');
    expect(overview.hasShuffle).toBe(true);
    expect(overview.seq.totalWords).toBe(6);
    expect(overview.rnd.totalWords).toBe(6);
    expect(overview.rndPlan.isShuffleBank).toBe(true);
  });

  it('删除词库同时清掉两条轨', async () => {
    const { bank } = await createBankFromItems('测试词库', makeItems(6));
    await createPlan(bank.id, { partCount: 1 });
    await switchTrack(bank.id, 'rnd');
    await deleteBank(bank.id);
    expect(await getBank(bank.id)).toBeUndefined();
    expect(await getTrack(bank.id)).toBeUndefined();
    expect(await getTrack(shuffleTrackId(bank.id))).toBeUndefined();
  });
});

describe('进度落盘策略与 N.4 修复', () => {
  async function setup() {
    const { bank } = await createBankFromItems('测试词库', makeItems(6));
    await createPlan(bank.id, { partCount: 1 });
    const track = await getTrack(bank.id);
    return { bank, track, wid: track.words[0].id };
  }

  it('进度先写内存，300ms 防抖期内不落盘；flushAll 强制落盘', async () => {
    const { bank, wid } = await setup();
    const now = Date.now();
    await saveProgressEntry(bank.id, wid, {
      stage: 2,
      firstStudyAt: now,
      nextReviewAt: now + MINUTE,
    });

    // 内存立即可见
    expect((await getProgressEntry(bank.id, wid)).stage).toBe(2);

    // 防抖期内，IndexedDB 里还没有
    const before = await readRawTrack(bank.id);
    expect(before.progress[wid]).toBeUndefined();

    await flushAll();
    const after = await readRawTrack(bank.id);
    expect(after.progress[wid].stage).toBe(2);
  });

  it('切换轨道前强制落盘', async () => {
    const { bank, wid } = await setup();
    const now = Date.now();
    await saveProgressEntry(bank.id, wid, {
      stage: 2,
      firstStudyAt: now,
      nextReviewAt: now + MINUTE,
    });
    await switchTrack(bank.id, 'rnd');
    const raw = await readRawTrack(bank.id);
    expect(raw.progress[wid].stage).toBe(2);
  });

  it('Capacitor appStateChange 切到后台时强制落盘', async () => {
    const { bank, wid } = await setup();
    const now = Date.now();
    await saveProgressEntry(bank.id, wid, {
      stage: 2,
      firstStudyAt: now,
      nextReviewAt: now + MINUTE,
    });

    let appStateHandler = null;
    const fakeWin = {
      document: {
        visibilityState: 'visible',
        addEventListener() {},
      },
      addEventListener() {},
      Capacitor: {
        Plugins: {
          App: {
            addListener(event, cb) {
              if (event === 'appStateChange') appStateHandler = cb;
              return Promise.resolve({ remove() {} });
            },
          },
        },
      },
    };

    installFlushHooks(fakeWin);
    expect(typeof appStateHandler).toBe('function');

    // 切到后台
    await appStateHandler({ isActive: false });
    const raw = await readRawTrack(bank.id);
    expect(raw.progress[wid].stage).toBe(2);
  });

  it('读取时修复 stage 2~6 的 nextReviewAt===0 并回写', async () => {
    const { bank, wid } = await setup();
    const first = Date.now() - HOUR;
    await saveProgressEntry(bank.id, wid, { stage: 2, firstStudyAt: first, nextReviewAt: 0 });

    const entry = await getProgressEntry(bank.id, wid);
    expect(entry.nextReviewAt).toBe(first + 30 * MINUTE);

    const raw = await readRawTrack(bank.id);
    expect(raw.progress[wid].nextReviewAt).toBe(first + 30 * MINUTE);
  });

  it('stage 7 的 nextReviewAt===0 不修复', async () => {
    const { bank, wid } = await setup();
    await saveProgressEntry(bank.id, wid, {
      stage: 7,
      firstStudyAt: Date.now() - HOUR,
      nextReviewAt: 0,
    });
    const entry = await getProgressEntry(bank.id, wid);
    expect(entry.nextReviewAt).toBe(0);
  });
});

describe('学习提交 / 草稿 / 标记', () => {
  async function setup(n = 6) {
    const { bank } = await createBankFromItems('测试词库', makeItems(n));
    await createPlan(bank.id, { partCount: 1 });
    const track = await getTrack(bank.id);
    return { bank, track };
  }

  it('commitStudiedWords：新词 stage=2，nextReviewAt = firstStudyAt + 30 分钟', async () => {
    const { bank, track } = await setup();
    const ids = track.words.slice(0, 2).map((w) => w.id);
    expect(await commitStudiedWords(bank.id, ids, 1)).toBe(2);

    const fresh = await getTrack(bank.id);
    for (const id of ids) {
      expect(fresh.progress[id].stage).toBe(2);
      expect(fresh.progress[id].firstStudyAt).toBeGreaterThan(0);
      expect(fresh.progress[id].nextReviewAt).toBe(
        fresh.progress[id].firstStudyAt + 30 * MINUTE,
      );
    }
  });

  it('commitStudiedWords：stage<2 且 firstStudyAt 超过 12 小时会重设', async () => {
    const { bank, track } = await setup();
    const word = track.words[0];
    const old = Date.now() - 13 * HOUR;
    await saveProgressEntry(bank.id, word.id, { stage: 1, firstStudyAt: old });

    await commitStudiedWords(bank.id, [word.id], 1);
    const fresh = await getTrack(bank.id);
    const p = fresh.progress[word.id];
    expect(p.stage).toBe(2);
    expect(p.firstStudyAt).toBeGreaterThan(old);
    expect(p.nextReviewAt).toBe(p.firstStudyAt + 30 * MINUTE);
  });

  it('commitStudiedWords：stage>=2 的词完全不动', async () => {
    const { bank, track } = await setup();
    const word = track.words[0];
    await saveProgressEntry(bank.id, word.id, {
      stage: 4,
      firstStudyAt: 111,
      nextReviewAt: 222,
    });
    await commitStudiedWords(bank.id, [word.id], 1);
    const p = (await getTrack(bank.id)).progress[word.id];
    expect(p.stage).toBe(4);
    expect(p.firstStudyAt).toBe(111);
    expect(p.nextReviewAt).toBe(222);
  });

  it('学习草稿：保存 / 读取 / 清除', async () => {
    const { bank } = await setup();
    await saveStudyDraft(bank.id, { part: 1, cursor: 3, phase: 'study', queueIds: ['a'] });
    const draft = await getStudyDraft(bank.id);
    expect(draft.cursor).toBe(3);
    expect(draft.part).toBe(1);
    expect(draft.savedAt).toBeGreaterThan(0);

    await clearStudyDraft(bank.id);
    expect(await getStudyDraft(bank.id)).toBeNull();
  });

  it('toggleMark：无进度时新建 stage=0 并标记，再点取消', async () => {
    const { bank, track } = await setup();
    const word = track.words[0];
    const marked = await toggleMark(bank.id, word.id, 1);
    expect(marked.marked).toBe(true);
    expect(marked.stage).toBe(0);

    const unmarked = await toggleMark(bank.id, word.id, 1);
    expect(unmarked.marked).toBe(false);
    expect(unmarked.stage).toBe(0);
  });

  it('setKnown：known=true，只加一次 consecutivePass，不推进 stage', async () => {
    const { bank, track } = await setup();
    const word = track.words[0];
    const p = await setKnown(bank.id, word.id, 1);
    expect(p.known).toBe(true);
    expect(p.consecutivePass).toBe(1);
    expect(p.stage).toBe(0);
  });

  it('clearKnown：批量移除已认识', async () => {
    const { bank, track } = await setup();
    await setKnown(bank.id, track.words[0].id, 1);
    await setKnown(bank.id, track.words[1].id, 1);
    expect(await clearKnown(bank.id)).toBe(2);
    const fresh = await getTrack(bank.id);
    expect(fresh.progress[track.words[0].id].known).toBe(false);
    expect(fresh.progress[track.words[1].id].knownAt).toBe(0);
  });

  it('难词本复习日志：追加保存', async () => {
    const { bank } = await setup();
    await appendMarkedReviewLog(bank.id, [{ wordId: 'a', rating: 'remember', at: 1 }]);
    await appendMarkedReviewLog(bank.id, [{ wordId: 'b', rating: 'unfamiliar', at: 2 }]);
    const log = await getMarkedReviewLog(bank.id);
    expect(log).toHaveLength(2);
    expect(log[1].wordId).toBe('b');
  });
});
