import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  updateWordMeaning,
  updateWordInBank,
  addWordToUnifiedHardBank,
  getUnifiedHardBank,
} from '../src/data/db.js';
import { putDictBatch, clearDictCache } from '../src/data/dict.js';
import {
  sanitizeExportFileName,
  formatExportWordLine,
  buildBankTxtContent,
  exportBankToTxt,
} from '../src/platform/bankExport.js';
import { parseText } from '../src/core/importer.js';
import {
  HARD_UNIT_OPTION_ID,
  filterSelectableUnitBanks,
  buildSelectableCheckEntries,
} from '../src/core/memoryCheck.js';

beforeEach(async () => {
  clearDictCache();
  await deleteDB();
});

afterAll(async () => {
  clearDictCache();
  await deleteDB();
});

describe('0.19.25 one-click bank TXT export & hard-word bank pinned first in memory check', () => {
  it('sanitizes export filenames and avoids duplicate .txt extensions', () => {
    expect(sanitizeExportFileName('lesson1')).toBe('lesson1.txt');
    expect(sanitizeExportFileName('lesson1.txt')).toBe('lesson1.txt');
    expect(sanitizeExportFileName('难词本')).toBe('难词本.txt');
    expect(sanitizeExportFileName('Unit 1: A/B*C?')).toBe('Unit 1_ A_B_C_.txt');
    expect(sanitizeExportFileName('   ')).toBe('词库.txt');
  });

  it('formats single-line word entries cleanly and round-trips through importer.parseText()', () => {
    expect(formatExportWordLine({ word: 'apple', meaning: 'n.苹果；v.苹果' })).toBe('apple  n.苹果；v.苹果');
    expect(formatExportWordLine({ word: 'aware', pos: 'adj', meaning: '意识到的；知道的' })).toBe('aware  adj. 意识到的；知道的');
    expect(formatExportWordLine({ word: 'aware', pos: 'adj', meaning: 'adj. 意识到的' })).toBe('aware  adj. 意识到的');
    expect(formatExportWordLine({ word: 'evade', meaning: 'v. 逃避\n躲避' })).toBe('evade  v. 逃避；躲避');
    expect(formatExportWordLine({ word: 'bare' })).toBe('bare');

    const txt = buildBankTxtContent([
      { word: 'apple', meaning: 'n.苹果；v.苹果' },
      { word: 'give up', meaning: '放弃' },
      { word: 'résumé', meaning: 'n. 摘要；个人简历' },
      { word: '   ', meaning: '空词忽略' },
    ]);
    expect(txt.split('\n')).toEqual([
      'apple  n.苹果；v.苹果',
      'give up  放弃',
      'résumé  n. 摘要；个人简历',
    ]);

    const reparsed = parseText(txt, { kind: 'word' });
    expect(reparsed.items).toEqual([
      { word: 'apple', meaning: 'n.苹果；v.苹果', dup: false },
      { word: 'give up', meaning: '放弃', dup: false },
      { word: 'résumé', meaning: 'n. 摘要；个人简历', dup: false },
    ]);
  });

  it('exports edited meanings with priority, enriches bare words from dict, and exports 难词本 cleanly', async () => {
    await putDictBatch([
      { word: 'apple', pos: 'n.', meaning: '苹果（词典默认）' },
      { word: 'banana', pos: 'n.', meaning: '香蕉' },
    ]);

    const { bank, track } = await createBankFromItems('lesson1', [
      { word: 'apple', meaning: 'n.苹果；v.苹果' },
      { word: 'banana', meaning: '' },
      { word: 'custom', meaning: '旧释义' },
    ]);
    await updateWordMeaning(bank.id, track.words[2].id, 'n. 习俗；自定义修改后释义');
    await updateWordInBank(bank.id, track.words[0].id, { meaning: 'n.大红苹果；v.苹果' });

    const res = await exportBankToTxt(bank.id);
    expect(res.fileName).toBe('lesson1.txt');
    expect(res.count).toBe(3);
    expect(res.native).toBe(false);
    expect(res.text).toBe([
      'apple  n.大红苹果；v.苹果',
      'banana  n. 香蕉',
      'custom  n. 习俗；自定义修改后释义',
    ].join('\n'));

    // 难词本同样可直接一键导出
    await addWordToUnifiedHardBank({ word: 'evade', meaning: 'v. 逃避；躲避', sourceBankName: 'lesson1' });
    const hard = await getUnifiedHardBank();
    const hardRes = await exportBankToTxt(hard.bank.id);
    expect(hardRes.fileName).toBe('难词本.txt');
    expect(hardRes.count).toBe(1);
    expect(hardRes.text).toBe('evade  v. 逃避；躲避');
  });

  it('pins 难词本 at index 0 before Lesson 1 while keeping filterSelectableUnitBanks unchanged', () => {
    const unitEntries = [
      { bank: { id: 'l1', name: 'Lesson 1', kind: 'word' }, words: [{ id: 'w1', word: 'a' }] },
      { bank: { id: 'l2', name: 'Lesson 2', kind: 'word' }, words: [{ id: 'w2', word: 'b' }] },
    ];

    const emptyHard = buildSelectableCheckEntries(null, unitEntries);
    expect(emptyHard).toHaveLength(3);
    expect(emptyHard[0].isHardEntry).toBe(true);
    expect(emptyHard[0].bank.id).toBe(HARD_UNIT_OPTION_ID);
    expect(emptyHard[0].bank.name).toBe('难词本');
    expect(emptyHard[0].words).toHaveLength(0);
    expect(emptyHard[1].bank.name).toBe('Lesson 1');
    expect(emptyHard[2].bank.name).toBe('Lesson 2');

    const withHard = buildSelectableCheckEntries(
      { bank: { id: 'hard-real', name: '难词本', isUnifiedHardBank: true }, track: { words: [{ id: 'h1', word: 'evade' }] } },
      unitEntries,
    );
    expect(withHard[0].bank.id).toBe('hard-real');
    expect(withHard[0].words).toHaveLength(1);
    expect(withHard[0].isHardEntry).toBe(true);
    expect(withHard[1].isHardEntry).toBe(false);

    // 确认原有过滤函数仍排除难词本
    const filtered = filterSelectableUnitBanks(
      [{ id: 'hard-real', name: '难词本', isUnifiedHardBank: true }, { id: 'l1', name: 'Lesson 1', kind: 'word' }],
      'hard-real',
    );
    expect(filtered.map((b) => b.id)).toEqual(['l1']);
  });

  it('wires export buttons across home/wordlist/dragReorder, memoryCheck hard-first UI, and syncs 0.19.25 / vc45', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const wlJs = readFileSync(resolve('src/ui/wordlist.js'), 'utf8');
    const dragJs = readFileSync(resolve('src/ui/dragReorder.js'), 'utf8');
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    const css = readFileSync(resolve('src/styles.css'), 'utf8');

    expect(homeJs).toContain('data-export-bank=');
    expect(homeJs).toContain('data-action="export-txt"');
    expect(homeJs).toContain('exportBankToTxt');
    expect(wlJs).toContain('data-export-txt');
    expect(wlJs).toContain('exportBankToTxt');
    expect(dragJs).toContain('[data-export-bank]');
    expect(mcJs).toContain('buildSelectableCheckEntries');
    expect(mcJs).toContain('is-hard-entry');
    expect(mcJs).toContain('开始难词复测');
    expect(css).toContain('.bank-export-btn');
    expect(css).toContain('.mc-unit-item.is-hard-entry');
    expect(css).toContain('.mc-unit-hard-tag');

    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');
    expect(pkg.version).toBe('0.19.25');
    expect(gradle.match(/versionName\s+"([^"]+)"/)?.[1]).toBe('0.19.25');
    expect(diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1]).toBe('0.19.25');
    expect(Number(gradle.match(/versionCode\s+(\d+)/)?.[1])).toBe(45);
  });
});
