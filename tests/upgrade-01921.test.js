import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { findAutoConfusables } from '../src/data/confusables.js';

describe('0.19.21 confusable precision, clean memory-check UI & remove manual hesitate button', () => {
  it('filters out loose false-positive confusables like evade->ease/trade/evoke while keeping real ones', () => {
    const corpus = [
      { word: 'evade', meaning: 'v. 逃脱；规避' },
      { word: 'evoke', meaning: 'v. 唤起；引起' },
      { word: 'ease', meaning: 'n. 舒适 v. 减轻' },
      { word: 'trade', meaning: 'n. 贸易；交易' },
      { word: 'invade', meaning: 'v. 入侵' },
      { word: 'pervade', meaning: 'v. 弥漫；渗透' },
      { word: 'fade', meaning: 'v. 褪色' },
      { word: 'adapt', meaning: 'v. 适应' },
      { word: 'adopt', meaning: 'v. 采纳' },
      { word: 'adept', meaning: 'adj. 熟练的' },
      { word: 'respect', meaning: 'v. 尊敬' },
      { word: 'suspect', meaning: 'v. 怀疑' },
      { word: 'inspect', meaning: 'v. 检查' },
    ];

    const evadeMatches = findAutoConfusables('evade', corpus).map((x) => x.word);
    expect(evadeMatches).not.toContain('ease');
    expect(evadeMatches).not.toContain('trade');
    expect(evadeMatches).not.toContain('evoke');
    expect(evadeMatches).toContain('invade');
    expect(evadeMatches).toContain('pervade');
    expect(evadeMatches).not.toContain('fade');

    const adaptMatches = findAutoConfusables('adapt', corpus).map((x) => x.word);
    expect(adaptMatches).toContain('adopt');
    expect(adaptMatches).toContain('adept');

    const respectMatches = findAutoConfusables('respect', corpus).map((x) => x.word);
    expect(respectMatches).toContain('suspect');
    expect(respectMatches).toContain('inspect');
  });

  it('fixes diff highlight spacing in CSS and avoids height: 26px regression', () => {
    const css = readFileSync(resolve('src/styles.css'), 'utf8');
    const diffBlock = css.match(/\.mc-diff-hl\s*\{[\s\S]*?\}/)?.[0] || '';
    expect(diffBlock).toContain('padding: 0;');
    expect(diffBlock).not.toContain('padding: 0 2px');
    expect(css).not.toContain('.mc-btn-hesitate');
    expect(css).toContain('.mc-cf-quiet-btn');
    expect(css).not.toMatch(/\.mc-cf-icon-btn\s*\{[\s\S]*?height:\s*26px/);
  });

  it('removes manual hesitate button, fixes card footer and de-clutters memoryCheck header', () => {
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    expect(mcJs).not.toContain('data-action="hesitate"');
    expect(mcJs).not.toContain('有点犹豫</button>');
    expect(mcJs).not.toContain('请在下方选择熟悉 / 犹豫 / 不熟悉');
    expect(mcJs).toContain('data-card-back-foot');
    expect(mcJs).toContain('if (backFootEl) backFootEl.hidden = true;');
    expect(mcJs).toContain('autoLimit: 2');
    expect(mcJs).not.toMatch(/class="mc-timer-meta"[\s\S]{0,200}mc-dir-pill/);
    expect(mcJs).toContain('连对归零，继续留在难词本');
    expect(mcJs).toContain("timerLabelEl.textContent = '已超时'");
  });

  it('uses quiet minimal empty state and autoLimit 2 in confusableSheet.js', () => {
    const sheetJs = readFileSync(resolve('src/ui/confusableSheet.js'), 'utf8');
    expect(sheetJs).toContain('autoLimit = 2');
    expect(sheetJs).toContain('mc-confusable-minimal');
    expect(sheetJs).toContain('⚡ 易混词绑定');
    expect(sheetJs).not.toContain('拼写相近');
    expect(sheetJs).not.toContain('>⚡ 串了 · 绑定</button>');
  });

  it('keeps version synced at 0.19.21 / versionCode 41 across all 3 files', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    const gradleVer = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const diagVer = diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1];
    const vc = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);

    expect(pkg.version).toBeTruthy();
    expect(gradleVer).toBe(pkg.version);
    expect(diagVer).toBe(pkg.version);
    expect(vc).toBeGreaterThanOrEqual(41);
  });
});
