import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { deleteDB, createBankFromItems, kvSet, kvGet, listBanks } from '../src/data/db.js';
import { putDictBatch, countDict, getDictEntry } from '../src/data/dict.js';
import { SELFTEST_COUNTS } from '../src/core/selftest.js';
import {
  DICT_BACKUP_FILE_NAME,
  classifyBackupFileName,
  selectSnapshotsToPrune,
  mergeManifestAndRemoteFiles,
  buildDictZipBlob,
  restoreDictFromBuffer,
} from '../src/platform/cloudBackup.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.10 selftest timeout removal and standalone dictionary cloud backup', () => {
  it('removes forced 30s timeout from selfTest.js and adds 5/10/20 count switcher', () => {
    const selfTestJs = readFileSync(resolve('src/ui/selfTest.js'), 'utf8');
    expect(SELFTEST_COUNTS).toEqual([5, 10, 20]);
    expect(selfTestJs).not.toContain('SELFTEST_MS');
    expect(selfTestJs).not.toContain('setInterval(tick');
    expect(selfTestJs).toContain('data-count-pick');
    expect(selfTestJs).toContain('syncProgressFill');
  });

  it('keeps qibianci-dict.zip completely isolated from daily snapshots and pruning', () => {
    expect(classifyBackupFileName(DICT_BACKUP_FILE_NAME)).toEqual({ kind: 'ignore', date: '' });
    const merged = mergeManifestAndRemoteFiles([], [
      { fileName: DICT_BACKUP_FILE_NAME, size: 1024 * 1024, lastModified: 1000 },
      { fileName: 'qibianci-daily-2026-12-19.zip', size: 2048, lastModified: 2000 },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].fileName).toBe('qibianci-daily-2026-12-19.zip');
    expect(selectSnapshotsToPrune([{ fileName: DICT_BACKUP_FILE_NAME, kind: 'other', date: '2020-01-01' }], 1)).toEqual([]);
  });

  it('packs and restores standalone offline dictionary ZIP without touching word banks or secrets', async () => {
    await putDictBatch([
      { word: 'Apple', phonetic: '/ˈæpl/', meaning: '苹果', pos: 'n' },
      { word: 'Resilient', phonetic: '/rɪˈzɪljənt/', meaning: '有韧性的', pos: 'adj' },
    ]);
    expect(await countDict()).toBe(2);

    const { blob, count } = await buildDictZipBlob();
    expect(count).toBe(2);
    const bytes = new Uint8Array(await blob.arrayBuffer());

    // 模拟换机：清空本地后先有词库和密钥，再单独恢复离线词典
    await deleteDB();
    await createBankFromItems('my_words', [{ word: 'hello', meaning: '你好' }]);
    await kvSet('tencentTtsKeys', { secretId: 'keep-id', secretKey: 'keep-key' });

    const res = await restoreDictFromBuffer(bytes);
    expect(res).toEqual({ count: 2, total: 2 });
    expect(await countDict()).toBe(2);
    expect(await getDictEntry('apple')).toEqual({
      word: 'apple',
      phonetic: '/ˈæpl/',
      meaning: '苹果',
      pos: 'n',
    });
    expect(await getDictEntry('resilient')).toEqual({
      word: 'resilient',
      phonetic: '/rɪˈzɪljənt/',
      meaning: '有韧性的',
      pos: 'adj',
    });

    // 原有词库和密钥毫发无损
    expect(await listBanks()).toHaveLength(1);
    expect(await kvGet('tencentTtsKeys')).toEqual({ secretId: 'keep-id', secretKey: 'keep-key' });
  });

  it('throws a clear Chinese error when building dict ZIP with empty dictionary', async () => {
    await expect(buildDictZipBlob()).rejects.toThrow('当前还没有导入离线词典');
  });
});
