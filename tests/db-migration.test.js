import 'fake-indexeddb/auto';
import { describe, it, expect, afterAll } from 'vitest';
import { openDB, deleteDB, getBank } from '../src/data/db.js';

function openV1WithData() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('qibianci', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('banks', { keyPath: 'id' });
      db.createObjectStore('tracks', { keyPath: 'trackId' });
      db.createObjectStore('kv', { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['banks', 'tracks', 'kv'], 'readwrite');
      tx.objectStore('banks').put({ id: 'b1', name: '老词库', createdAt: 1, trackMode: 'seq' });
      tx.objectStore('tracks').put({
        trackId: 'b1', baseBankId: 'b1', mode: 'seq', name: '老词库',
        plan: null, words: [{ id: 'w1', word: 'apple', meaning: '苹果', part: 0 }],
        progress: { w1: { stage: 2, firstStudyAt: 1, nextReviewAt: 2 } },
      });
      tx.objectStore('kv').put({ key: 'settings', value: { theme: 'dark' } });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}

afterAll(async () => { await deleteDB(); });

describe('IndexedDB v1 → v3 迁移', () => {
  it('只新增 tts / dict store，旧词库 / 进度 / 设置不丢', async () => {
    await deleteDB();
    await openV1WithData();
    const db = await openDB();
    expect(db.objectStoreNames.contains('tts')).toBe(true);
    expect(db.objectStoreNames.contains('dict')).toBe(true);
    expect(db.objectStoreNames.contains('banks')).toBe(true);
    expect(db.objectStoreNames.contains('tracks')).toBe(true);
    expect(db.objectStoreNames.contains('kv')).toBe(true);
    const bank = await getBank('b1');
    expect(bank.name).toBe('老词库');
  });
});
