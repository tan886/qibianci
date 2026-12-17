import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { buildQuestions } from '../src/core/selftest.js';
import { ensureLiquidGlassFilter } from '../src/ui/liquidGlass.js';

describe('0.19.6 regression & theme-color audit', () => {
  it('attaches wordText and meaning to selftest options for 2x2 result feedback', () => {
    const words = [
      { id: '1', word: 'age', meaning: 'n. 年龄；时代' },
      { id: '2', word: 'close', meaning: 'adj. 近的；亲密的' },
      { id: '3', word: 'lose', meaning: 'v. 失去' },
      { id: '4', word: 'over', meaning: 'prep. 在上方' },
    ];
    const questions = buildQuestions(words, words, { direction: 'en-cn', count: 2, rng: () => 0.1 });
    expect(questions).toHaveLength(2);
    for (const q of questions) {
      expect(q.options).toHaveLength(4);
      for (const opt of q.options) {
        expect(opt.wordText).toBeTruthy();
        expect(opt.meaning).toBeTruthy();
      }
    }
  });

  it('safely handles ensureLiquidGlassFilter in non-DOM environments', () => {
    expect(ensureLiquidGlassFilter(undefined)).toBe(false);
    expect(ensureLiquidGlassFilter(null)).toBe(false);
  });

  it('eliminates hardcoded default purple colors outside :root and light token blocks', () => {
    const css = readFileSync(resolve('src/styles.css'), 'utf8');
    const lines = css.split(/\r?\n/);
    const hits = [];
    const purpleRe = /#8b93f8|#6e76e0|#818cf8|#6366f1|#4f46e5|#c7cbff|rgba\(139,\s*147,\s*248|rgba\(129,\s*140,\s*248|rgba\(99,\s*102,\s*241/i;

    lines.forEach((line, idx) => {
      const lineNo = idx + 1;
      // 仅允许出现在顶部 :root 与 html[data-theme="light"] 的色板变量声明区
      const inThemeVars = line.trim().startsWith('--');
      if (!inThemeVars && purpleRe.test(line)) {
        hits.push(`${lineNo}: ${line.trim()}`);
      }
    });

    expect(hits).toEqual([]);
  });

  it('fixes openBankSwitcher bankWord declaration and renderHome totalPercent', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    expect(homeJs).toMatch(/function openBankSwitcher[\s\S]*?const bankWord = sentence \? '句库' : '词库'/);
    expect(homeJs).toContain('data.stats.totalPercent');
    expect(homeJs).not.toContain('data.stats.mastered / data.stats.totalWords');
  });
});
