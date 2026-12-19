import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { calcStudyGroupSize, buildPass2ReviewIds } from '../src/core/studyOrder.js';

describe('0.19.14 allow entering review-list & hard words without a study plan', () => {
  it('computes markedCount/freeCount and opens review-list from home due bar when markedCount > 0', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');

    expect(homeJs).toContain('markedCount');
    expect(homeJs).toContain('freeCount');
    expect(homeJs).toContain('if (data.markedCount > 0)');
    expect(homeJs).toContain("cta: '难词本 →'");
    expect(homeJs).toContain('if (!data.groups.length && !data.markedCount && !data.freeCount)');
  });

  it('auto-expands more-panel and links hardPanel directly to wordlist?tab=marked in reviewList.js', () => {
    const rlJs = readFileSync(resolve('src/ui/reviewList.js'), 'utf8');

    expect(rlJs).toContain('const autoOpenMore = !groups.length && (markedWords.length > 0 || freeCount > 0);');
    expect(rlJs).toContain('data-view-hard-list');
    expect(rlJs).toContain("app.navigate('wordlist?tab=marked')");
    expect(rlJs).toContain('本单元难词本有 ${markedWords.length}');
  });

  it('reads ?tab=marked into initial state.tab and highlights the matching tab in wordlist.js', () => {
    const wlJs = readFileSync(resolve('src/ui/wordlist.js'), 'utf8');

    expect(wlJs).toContain("const reqTab = app.getQuery?.()?.get('tab');");
    expect(wlJs).toContain("tab: (reqTab === 'marked' || reqTab === 'known') ? reqTab : 'all'");
    expect(wlJs).toContain("state.tab === 'marked' ? 'active' : ''");
    expect(wlJs).toContain("state.tab === 'known' ? 'active' : ''");
  });

  it('handles markedMode before checking track.plan in reviewPage.js and displays 未分份 cleanly', () => {
    const rpJs = readFileSync(resolve('src/ui/reviewPage.js'), 'utf8');

    const markedIdx = rpJs.indexOf('if (markedMode) {');
    const planCheckIdx = rpJs.indexOf('if (!track.plan) {');
    expect(markedIdx).toBeGreaterThan(-1);
    expect(planCheckIdx).toBeGreaterThan(-1);
    expect(markedIdx).toBeLessThan(planCheckIdx);
    expect(rpJs).toContain("w.part ? `第${w.part}份` : '未分份'");
  });

  it('defaults memoryCheck to currentBankId only and renders both top and bottom start buttons', () => {
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    const css = readFileSync(resolve('src/styles.css'), 'utf8');

    expect(mcJs).toContain('app.getCurrentBankId()');
    expect(mcJs).toContain('const activeUnit = currentBankId');
    expect(mcJs).toContain('selectedIds: new Set(initialSelectedIds)');
    expect(mcJs).not.toContain('selectedIds: new Set(nonEmptyUnits.map((u) => u.bank.id))');
    expect(mcJs).toContain('mc-setup-foot-top');
    expect((mcJs.match(/data-action="start"/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(mcJs).toContain("querySelectorAll('[data-action=\"start\"]')");
    expect(css).toContain('.mc-setup-foot-top');
  });

  it('sizes study groups sensibly without fragmenting small parts', () => {
    expect(calcStudyGroupSize(60)).toBe(12);
    expect(calcStudyGroupSize(20)).toBe(10);
    expect(calcStudyGroupSize(8)).toBe(8);
    expect(calcStudyGroupSize(12, { sentence: true })).toBe(5);
    expect(calcStudyGroupSize(3, { sentence: true })).toBe(3);
    expect(calcStudyGroupSize(0)).toBe(1);
  });

  it('builds deduplicated Pass 2 order with weak words first and anti-recency swap', () => {
    const group = [
      { id: 'w1' },
      { id: 'w2' },
      { id: 'w3' },
      { id: 'w2' }, // smartRepeat duplicate
      { id: 'w4' },
      { id: 'w5' },
    ];
    const ratings = new Map([
      ['w1', 'remember'],
      ['w2', 'unfamiliar'],
      ['w3', 'fuzzy'],
      ['w4', 'remember'],
      ['w5', 'remember'],
    ]);

    // 固定 rng = 0.99 保留原顺序，检验错词优先且去重
    const res1 = buildPass2ReviewIds(group, ratings, { lastWordId: 'w5', rng: () => 0.99 });
    expect(res1.weakCount).toBe(2);
    expect(res1.ids).toHaveLength(5);
    expect(new Set(res1.ids)).toEqual(new Set(['w1', 'w2', 'w3', 'w4', 'w5']));
    expect(res1.ids.slice(0, 2)).toEqual(['w2', 'w3']);

    // 当所有词都记住且 lastWordId 位于队首时，应交换打破回声效应
    const res2 = buildPass2ReviewIds(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
      new Map(),
      { lastWordId: 'a', rng: () => 0.99 },
    );
    expect(res2.weakCount).toBe(0);
    expect(res2.ids[0]).not.toBe('a');
    expect(new Set(res2.ids)).toEqual(new Set(['a', 'b', 'c', 'd']));

    // 当弱词 >= 2 且 lastWordId 正好是弱词队首时，应与弱词末尾交换，保持弱词仍在前面
    const res3 = buildPass2ReviewIds(
      [{ id: 'x' }, { id: 'y' }, { id: 'z' }],
      new Map([['x', 'unfamiliar'], ['y', 'fuzzy'], ['z', 'remember']]),
      { lastWordId: 'x', rng: () => 0.99 },
    );
    expect(res3.ids[0]).toBe('y');
    expect(res3.ids[1]).toBe('x');
    expect(res3.ids[2]).toBe('z');
  });

  it('wires studyOrder, in-group smartRepeat splice, and refreshed progress into study.js', () => {
    const studyJs = readFileSync(resolve('src/ui/study.js'), 'utf8');
    expect(studyJs).toContain('calcStudyGroupSize');
    expect(studyJs).toContain('buildPass2ReviewIds');
    expect(studyJs).toContain('if (refreshed?.progress) track.progress = refreshed.progress;');
    expect(studyJs).toContain('session.queue.splice(insertAt, 0, word);');
    expect(studyJs).toContain('groupEnd: session.groupEnd');
    expect(studyJs).toContain('pass1Ratings: Object.fromEntries(session.pass1Ratings)');
  });

  it('keeps version synced at 0.19.14 / versionCode 34 across all 3 locations', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    const gradleVer = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const diagVer = diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1];
    const vc = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);

    expect(pkg.version).toBeTruthy();
    expect(gradleVer).toBe(pkg.version);
    expect(diagVer).toBe(pkg.version);
    expect(vc).toBeGreaterThanOrEqual(34);
  });
});
