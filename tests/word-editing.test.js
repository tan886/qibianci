import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  deleteDB,
  openDB,
  createBankFromItems,
  createPlan,
  createShuffleTrack,
  getTrack,
  getBank,
  shuffleTrackId,
  saveProgressEntry,
  addWordToBank,
  updateWordInBank,
  deleteWordFromBank,
} from '../src/data/db.js';

async function setupWordBank() {
  const { bank, track } = await createBankFromItems('编辑测试词库', [
    { word: 'apple', meaning: '苹果' },
    { word: 'banana', meaning: '香蕉' },
    { word: 'cherry', meaning: '樱桃' },
  ]);
  await createPlan(bank.id, { partCount: 1, mode: 'even' });
  await createShuffleTrack(bank.id);
  const apple = track.words.find((w) => w.word === 'apple');
  const banana = track.words.find((w) => w.word === 'banana');
  const cherry = track.words.find((w) => w.word === 'cherry');
  await saveProgressEntry(bank.id, apple.id, {
    stage: 3, firstStudyAt: 100, nextReviewAt: 200, failCount: 1, fuzzyCount: 2,
  }, 1);
  await saveProgressEntry(shuffleTrackId(bank.id), apple.id, {
    stage: 2, firstStudyAt: 110, nextReviewAt: 210,
  }, 1);
  await saveProgressEntry(bank.id, banana.id, {
    stage: 2, firstStudyAt: 120, nextReviewAt: 220,
  }, 1);
  return { bank, track, apple, banana, cherry };
}

const DB_NAME = 'qibianci';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('单词/句子编辑与删除', () => {
  it('编辑单词同步顺序轨和乱序轨，ID 与进度保持不变', async () => {
    const { bank, apple } = await setupWordBank();
    const updated = await updateWordInBank(bank.id, apple.id, {
      word: 'apple', meaning: '苹果（编辑）', phonetic: '/ˈæpl/', pos: 'n.', note: '水果',
    });
    expect(updated.id).toBe(apple.id);
    expect(updated.meaning).toBe('苹果（编辑）');
    expect(updated.phonetic).toBe('/ˈæpl/');
    expect(updated.pos).toBe('n.');
    expect(updated.note).toBe('水果');

    const seq = await getTrack(bank.id);
    const rnd = await getTrack(shuffleTrackId(bank.id));
    for (const track of [seq, rnd]) {
      const word = track.words.find((w) => w.id === apple.id);
      expect(word.meaning).toBe('苹果（编辑）');
      expect(word.phonetic).toBe('/ˈæpl/');
      expect(word.pos).toBe('n.');
      expect(word.note).toBe('水果');
    }
    expect(seq.progress[apple.id].stage).toBe(3);
    expect(seq.progress[apple.id].failCount).toBe(1);
    expect(rnd.progress[apple.id].stage).toBe(2);
    expect(seq.plan.partCount).toBe(1);
  });

  it('修改句子文本保持句子 ID、分份和复习排期', async () => {
    const { bank, track } = await createBankFromItems('句子编辑库', [
      { word: 'He brought me some candics.', meaning: '他给我带了一些糖果。' },
    ], { kind: 'sentence' });
    const sentence = track.words[0];
    await saveProgressEntry(bank.id, sentence.id, {
      stage: 4, firstStudyAt: 100, nextReviewAt: 999999, failCount: 2,
    }, 1);
    const updated = await updateWordInBank(bank.id, sentence.id, {
      word: 'He brought me some candies.', meaning: '他给我带了一些糖果。',
    });
    expect(updated.id).toBe(sentence.id);
    const seq = await getTrack(bank.id);
    expect(seq.words[0].word).toBe('He brought me some candies.');
    expect(seq.words[0].id).toBe(sentence.id);
    expect(seq.progress[sentence.id]).toMatchObject({
      stage: 4, firstStudyAt: 100, nextReviewAt: 999999, failCount: 2,
    });
  });

  it('删除单词同步两条轨道并只删除该词进度', async () => {
    const { bank, apple, banana } = await setupWordBank();
    await deleteWordFromBank(bank.id, banana.id);
    const seq = await getTrack(bank.id);
    const rnd = await getTrack(shuffleTrackId(bank.id));
    expect(seq.words.some((w) => w.id === banana.id)).toBe(false);
    expect(rnd.words.some((w) => w.id === banana.id)).toBe(false);
    expect(seq.progress[banana.id]).toBeUndefined();
    expect(seq.progress[apple.id].stage).toBe(3);
    expect(seq.words.some((w) => w.id === apple.id)).toBe(true);
    expect(rnd.words.some((w) => w.id === apple.id)).toBe(true);
  });

  it('新增单词写入音标/词性/备注并同步乱序轨', async () => {
    const { bank } = await setupWordBank();
    const res = await addWordToBank(bank.id, {
      word: 'dragon', meaning: '龙', phonetic: '/ˈdræɡən/', pos: 'n.', note: '神话动物',
    });
    expect(res.word.id).toBeTruthy();
    const seq = await getTrack(bank.id);
    const rnd = await getTrack(shuffleTrackId(bank.id));
    for (const track of [seq, rnd]) {
      const word = track.words.find((w) => w.id === res.word.id);
      expect(word).toMatchObject({
        word: 'dragon', meaning: '龙', phonetic: '/ˈdræɡən/', pos: 'n.', note: '神话动物',
      });
    }
  });

  it('重复单词被拒绝，不产生重复词条', async () => {
    const { bank } = await setupWordBank();
    await expect(addWordToBank(bank.id, { word: 'Apple', meaning: '苹果' })).rejects.toThrow('已经在词库里');
    await expect(updateWordInBank(bank.id, (await getTrack(bank.id)).words[0].id, { word: 'banana' }))
      .rejects.toThrow('已经在词库里');
  });

  it('编辑不会改变数据库版本', async () => {
    const { bank, apple } = await setupWordBank();
    await updateWordInBank(bank.id, apple.id, { meaning: '新释义' });
    const db = await openDB();
    expect(db.version).toBe(3);
    expect(db.objectStoreNames.contains('dict')).toBe(true);
    expect(db.objectStoreNames.contains('tts')).toBe(true);
  });
});
