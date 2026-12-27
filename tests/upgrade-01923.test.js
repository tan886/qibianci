import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  createPlan,
  createShuffleTrack,
  getTrack,
  shuffleTrackId,
  saveProgressEntry,
  detectBrokenAccentedWord,
  repairBrokenAccentedWords,
} from '../src/data/db.js';
import { splitLine } from '../src/core/importer.js';
import { cleanSpeechText, cleanCollocationSpeech } from '../src/platform/speech.js';
import { getBuiltinCollocations } from '../src/core/collocations.js';
import { parseYoudaoCollocationsJson } from '../src/data/collocationsStore.js';
import { foldAccents } from '../src/data/dict.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.23 compact 2-row wordlist, accented Latin support & usage-first collocations', () => {
  it('parses accented Latin words cleanly, preserves accents in speech and cleans usage phrases for TTS', () => {
    expect(splitLine('résumé n. 摘要；个人简历')).toEqual({
      word: 'résumé',
      meaning: 'n. 摘要；个人简历',
    });
    expect(splitLine('café n. 咖啡馆')).toEqual({
      word: 'café',
      meaning: 'n. 咖啡馆',
    });
    expect(splitLine('naïve adj. 天真的')).toEqual({
      word: 'naïve',
      meaning: 'adj. 天真的',
    });
    expect(foldAccents('résumé')).toBe('resume');
    expect(cleanSpeechText('résumé')).toBe('résumé');
    expect(cleanCollocationSpeech('be/become\u00a0aware of')).toBe('be aware of');
    expect(cleanCollocationSpeech('prohibit sb. from doing sth.')).toBe('prohibit somebody from doing something');
  });

  it('repairs broken accented words in place across sequential and shuffle tracks without losing ID or progress', async () => {
    expect(detectBrokenAccentedWord({ word: 'r', meaning: 'ésumé n. 摘要；个人简历' })).toEqual({
      word: 'résumé',
      meaning: 'n. 摘要；个人简历',
      clearPhonetic: true,
    });
    expect(detectBrokenAccentedWord({ word: 'apple', meaning: 'n. 苹果' })).toBeNull();

    const { bank, track } = await createBankFromItems('修复测试', [
      { word: 'r', phonetic: 'a:(r)', meaning: 'ésumé n. 摘要；个人简历' },
      { word: 'apple', phonetic: '/ˈæpl/', meaning: 'n. 苹果' },
    ]);
    await createPlan(bank.id, { partCount: 1, mode: 'sequential' });
    await createShuffleTrack(bank.id);
    const brokenId = track.words[0].id;
    await saveProgressEntry(bank.id, brokenId, { stage: 3, firstStudyAt: 100, nextReviewAt: 200 }, 1);
    await saveProgressEntry(shuffleTrackId(bank.id), brokenId, { stage: 2, firstStudyAt: 100, nextReviewAt: 200 }, 1);

    const res = await repairBrokenAccentedWords({
      lookupDict: async (w) => (w === 'résumé' ? { phonetic: '/ˈrezjʊmeɪ/' } : null),
    });
    expect(res.repairedCount).toBe(1);
    expect(res.repairedWords).toEqual(['résumé']);

    const seq = await getTrack(bank.id);
    const rnd = await getTrack(shuffleTrackId(bank.id));
    expect(seq.words[0]).toMatchObject({ id: brokenId, word: 'résumé', meaning: 'n. 摘要；个人简历', phonetic: '/ˈrezjʊmeɪ/' });
    expect(seq.progress[brokenId].stage).toBe(3);
    expect(rnd.words.find((w) => w.id === brokenId)).toMatchObject({ word: 'résumé', meaning: 'n. 摘要；个人简历' });
    expect(rnd.progress[brokenId].stage).toBe(2);
  });

  it('ranks ZSB exam usage patterns ahead of industrial phrs compounds and matches accented built-ins', () => {
    const sample = {
      phrs: {
        phrs: [
          { phr: { headword: { l: { i: 'injection molding machine' } }, trs: [{ tr: { l: { i: '注塑机' } } }] } },
          { phr: { headword: { l: { i: 'give an injection' } }, trs: [{ tr: { l: { i: '打针' } } }] } },
        ],
      },
      individual: {
        highExpression: [
          { expression: { en: 'prohibit sb. from doing sth. /be prohibited to do sth.', zh: '禁止某人做某事' } },
        ],
        idiomatic: [
          { colloc: { en: 'be aware of sth.', zh: '意识到' } },
        ],
      },
      expand_ec: {
        word: [
          {
            transList: [
              { content: { sents: [{ usages: [{ phrase: 'conference on sth.', phraseTrans: '关于…的会议' }] }] } },
            ],
          },
        ],
      },
    };

    const rankedProhibit = parseYoudaoCollocationsJson(sample, 'prohibit', { limit: 4 });
    expect(rankedProhibit[0].phrase).toBe('prohibit sb. from doing sth.');
    expect(rankedProhibit[rankedProhibit.length - 1].phrase).not.toBe('injection molding machine');

    expect(getBuiltinCollocations('résumé').some((x) => x.phrase.includes('resume doing'))).toBe(true);
    expect(getBuiltinCollocations('conference')[0].phrase).toBe('hold a conference');
    expect(getBuiltinCollocations('injection')[0].phrase).toBe('an injection of');
  });

  it('uses compact 2-row wordlist & mc-hard-row layout and keeps clean Screenshot-2 collocation bar', () => {
    const css = readFileSync(resolve('src/styles.css'), 'utf8');
    const wlJs = readFileSync(resolve('src/ui/wordlist.js'), 'utf8');
    const collocJs = readFileSync(resolve('src/ui/collocationSheet.js'), 'utf8');
    const studyJs = readFileSync(resolve('src/ui/study.js'), 'utf8');
    const reviewJs = readFileSync(resolve('src/ui/reviewPage.js'), 'utf8');
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');

    expect(css).toMatch(/\.wl-row\s*\{[\s\S]*?flex-direction:\s*column;/);
    expect(css).toMatch(/\.mc-hard-row\s*\{[\s\S]*?flex-direction:\s*column;/);
    expect(css).not.toMatch(/\.wl-icon-btn\s*\{[\s\S]*?height:\s*26px/);
    expect(wlJs).toContain('data-sort');
    expect(wlJs).toContain('wl-row-top');
    expect(wlJs).toContain('if (unifiedHard || partCount <= 1)');
    expect(collocJs).toContain('mc-colloc-label');
    expect(collocJs).toContain('+ 更多');
    expect(studyJs).toContain('prefetchCollocations');
    expect(reviewJs).toContain('prefetchCollocations');
    expect(mcJs).toContain('prefetchCollocations');
  });

  it('keeps version synced across all 3 files (>= 0.19.23 / versionCode 43)', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    expect(pkg.version).toBeTruthy();
    expect(gradle.match(/versionName\s+"([^"]+)"/)?.[1]).toBe(pkg.version);
    expect(diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1]).toBe(pkg.version);
    expect(Number(gradle.match(/versionCode\s+(\d+)/)?.[1])).toBeGreaterThanOrEqual(43);
  });
});
