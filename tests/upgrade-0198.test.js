import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  listBanks,
  getTrack,
  createBankFromItems,
  createPlan,
  addWordToBank,
  deleteWordFromBank,
  deleteBank,
} from '../src/data/db.js';
import { deriveBankNameFromFile } from '../src/ui/importPage.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.8 bank deletion, empty-bank management, and filename auto-naming', () => {
  it('derives clean default bank names from imported file names', () => {
    expect(deriveBankNameFromFile('lesson1.txt')).toBe('lesson1');
    expect(deriveBankNameFromFile('CET-4.Unit1.CSV')).toBe('CET-4.Unit1');
    expect(deriveBankNameFromFile('unit 3.JSON')).toBe('unit 3');
    expect(deriveBankNameFromFile('C:\\Users\\demo\\vocab_list.txt')).toBe('vocab_list');
    expect(deriveBankNameFromFile('/sdcard/Download/sentences.txt')).toBe('sentences');
    expect(deriveBankNameFromFile('noext')).toBe('noext');
    expect(deriveBankNameFromFile('.hidden')).toBe('.hidden');
    expect(deriveBankNameFromFile('')).toBe('');
  });

  it('allows deleting a newly created unstudied bank with no learning plan', async () => {
    const { bank } = await createBankFromItems('lesson1', [
      { word: 'apple', meaning: '苹果' },
      { word: 'banana', meaning: '香蕉' },
    ]);
    const trackBefore = await getTrack(bank.id);
    expect(trackBefore.plan).toBeNull();
    expect(trackBefore.words).toHaveLength(2);

    await deleteBank(bank.id);
    const remaining = await listBanks();
    expect(remaining.some((b) => b.id === bank.id)).toBe(false);
    expect(await getTrack(bank.id)).toBeUndefined();
  });

  it('supports adding words back or deleting after a bank is emptied to zero words', async () => {
    const { bank } = await createBankFromItems('temp_bank', [
      { word: 'alpha', meaning: '阿尔法' },
    ]);
    await createPlan(bank.id, { partCount: 1, mode: 'seq' });
    await deleteWordFromBank(bank.id, (await getTrack(bank.id)).words[0].id);

    const emptyTrack = await getTrack(bank.id);
    expect(emptyTrack.words).toHaveLength(0);
    expect(emptyTrack.plan.totalWords).toBe(0);

    // 清空后仍可重新手动加词且同步 plan.totalWords
    const added = await addWordToBank(bank.id, { word: 'beta', meaning: '贝塔' });
    expect(added.word.word).toBe('beta');
    const refilledTrack = await getTrack(bank.id);
    expect(refilledTrack.words).toHaveLength(1);
    expect(refilledTrack.plan.totalWords).toBe(1);

    // 再次清空后仍可直接删除词库
    await deleteWordFromBank(bank.id, refilledTrack.words[0].id);
    await deleteBank(bank.id);
    expect(await listBanks()).toEqual([]);
  });

  it('exposes delete entries for unstudied/empty banks and add-word entry in empty wordlist', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const wordlistJs = readFileSync(resolve('src/ui/wordlist.js'), 'utf8');
    const importJs = readFileSync(resolve('src/ui/importPage.js'), 'utf8');

    // openPlanSheet 不再因 !data.plan 直接重定向跳过删除入口
    expect(homeJs).not.toMatch(/function openPlanSheet\(data\)\s*\{\s*const app = appRef;\s*if \(!data\.plan\)/);
    expect(homeJs).toContain('data-action="delete"');
    expect(homeJs).toContain('data-delete-bank=');

    // wordlist 空状态同时提供加词与删除词库入口，不再调用 dead-end simplePage
    expect(wordlistJs).toContain('data-add-word');
    expect(wordlistJs).toContain('data-delete-bank');
    expect(wordlistJs).not.toMatch(/if\s*\(!track\s*\|\|\s*!track\.words\.length\)\s*\{\s*simplePage/);

    // importPage 在选择文件时自动根据文件名填充默认名称
    expect(importJs).toContain('deriveBankNameFromFile(file.name)');
  });
});
