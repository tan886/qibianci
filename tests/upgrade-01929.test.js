import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  HARD_PROGRESS_BUCKETS,
  normalizeHardBucketId,
  getHardBucketMeta,
  summarizeHardTiers,
  pickDefaultHardBucket,
  resolveHardBucketWords,
} from '../src/data/hardMeta.js';

function makeWords(prefix, count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}_${i + 1}`,
    word: `${prefix}${i + 1}`,
    meaning: `释义${prefix}${i + 1}`,
  }));
}

describe('v0.19.29 记忆检测防闪退加固 + 难词本四档进度严格分池', () => {
  it('strictly isolates hard (111), watch-0 due (302), watch-1, and watch-2 with zero cross-mixing', () => {
    const nowTs = 1_000_000_000;
    const hardWords = makeWords('hard', 111);
    const w0Due = makeWords('wzero', 302);
    const w1Due = makeWords('wone', 18);
    const w2Wait = makeWords('wtwo', 5);
    const allWords = [...hardWords, ...w0Due, ...w1Due, ...w2Wait];

    const metaMap = {};
    for (const w of hardWords) {
      metaMap[w.word.toLowerCase()] = { word: w.word, tier: 'hard', watchStage: 0, nextCheckAt: 0, lastCheckedAt: 0 };
    }
    for (const w of w0Due) {
      metaMap[w.word.toLowerCase()] = { word: w.word, tier: 'watching', watchStage: 0, nextCheckAt: nowTs - 1000 };
    }
    for (const w of w1Due) {
      metaMap[w.word.toLowerCase()] = { word: w.word, tier: 'watching', watchStage: 1, nextCheckAt: nowTs - 500 };
    }
    for (const w of w2Wait) {
      metaMap[w.word.toLowerCase()] = { word: w.word, tier: 'watching', watchStage: 2, nextCheckAt: nowTs + 3600_000 };
    }

    const tiers = summarizeHardTiers(allWords, metaMap, nowTs);
    expect(HARD_PROGRESS_BUCKETS.map((b) => b.id)).toEqual(['hard', 'watch-0', 'watch-1', 'watch-2']);
    expect(normalizeHardBucketId('invalid')).toBe('');
    expect(getHardBucketMeta('watch-1').shortLabel).toBe('第2关·第3天');

    expect(tiers.hardList).toHaveLength(111);
    expect(tiers.watchingList).toHaveLength(325);
    expect(tiers.watchStages[0].dueList).toHaveLength(302);
    expect(tiers.watchStages[1].dueList).toHaveLength(18);
    expect(tiers.watchStages[2].dueList).toHaveLength(0);
    expect(tiers.watchStages[2].waitingList).toHaveLength(5);

    // 未过难词仍有词时默认优先选中 hard，避免混入今日到期观察词
    expect(pickDefaultHardBucket(tiers)).toBe('hard');
    // 用户偏好 watch-0 且该关有到期词时保留偏好
    expect(pickDefaultHardBucket(tiers, 'watch-0')).toBe('watch-0');

    const hardOnly = resolveHardBucketWords(tiers, 'hard');
    expect(hardOnly.words).toHaveLength(111);
    expect(hardOnly.words.every((w) => w.word.startsWith('hard'))).toBe(true);

    const watch0Only = resolveHardBucketWords(tiers, 'watch-0');
    expect(watch0Only.words).toHaveLength(302);
    expect(watch0Only.words.every((w) => w.word.startsWith('wzero'))).toBe(true);

    const watch1Only = resolveHardBucketWords(tiers, 'watch-1');
    expect(watch1Only.words).toHaveLength(18);
    expect(watch1Only.words.every((w) => w.word.startsWith('wone'))).toBe(true);

    const watch2Due = resolveHardBucketWords(tiers, 'watch-2', { includeWaiting: false });
    expect(watch2Due.words).toHaveLength(0);
    expect(watch2Due.waitingCount).toBe(5);
    const watch2Early = resolveHardBucketWords(tiers, 'watch-2', { includeWaiting: true });
    expect(watch2Early.words).toHaveLength(5);
    expect(watch2Early.words.every((w) => w.word.startsWith('wtwo'))).toBe(true);

    // 当未过难词清零后，自动切换到首个有到期词的观察关 watch-0
    const clearedTiers = summarizeHardTiers([...w0Due, ...w1Due, ...w2Wait], metaMap, nowTs);
    expect(pickDefaultHardBucket(clearedTiers)).toBe('watch-0');
  });

  it('implements 4-layer anti-crash hardening across WebGL, Android MainActivity, memoryCheck, and cloudBackup', () => {
    const lgJs = readFileSync(resolve('src/ui/liquidGlass.js'), 'utf8');
    const mainJava = readFileSync(resolve('android/app/src/main/java/com/qibianci/app/MainActivity.java'), 'utf8');
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const cloudJs = readFileSync(resolve('src/platform/cloudBackup.js'), 'utf8');
    const wlJs = readFileSync(resolve('src/ui/wordlist.js'), 'utf8');

    // 1. WebGL context loss guard + explicit loseContext release
    expect(lgJs).toContain('webglcontextlost');
    expect(lgJs).toContain('WEBGL_lose_context');
    expect(lgJs).toContain('loseContext');
    expect(lgJs).toContain('isContextLost');

    // 2. Android WebView render-process recovery returning true
    expect(mainJava).toContain('WebViewListener');
    expect(mainJava).toContain('onRenderProcessGone');
    expect(mainJava).toContain('return true;');
    expect(mainJava).toContain('recreate()');

    // 3. TDZ fix (state/activeDeckCtrl declared before setCleanup) + Frame-0 skeleton + lazy index + 4 buckets
    const stateDeclIdx = mcJs.indexOf('let state = null;');
    const deckDeclIdx = mcJs.indexOf('let activeDeckCtrl = null;');
    const cleanupIdx = mcJs.indexOf('app.setCleanup(');
    const skeletonIdx = mcJs.indexOf('mc-loading-card');
    const firstAwaitIdx = mcJs.indexOf('const [allBanks');
    expect(stateDeclIdx).toBeGreaterThan(-1);
    expect(deckDeclIdx).toBeGreaterThan(-1);
    expect(stateDeclIdx).toBeLessThan(cleanupIdx);
    expect(deckDeclIdx).toBeLessThan(cleanupIdx);
    expect(skeletonIdx).toBeGreaterThan(-1);
    expect(skeletonIdx).toBeLessThan(firstAwaitIdx);
    expect(mcJs).toContain('ensureSessionEnhancements');
    expect(mcJs).toContain('data-hard-bucket=');
    expect(mcJs).toContain('resolveHardBucketWords');
    expect(mcJs).toContain('switch-next-bucket');
    expect(mcJs).toContain('start-hard-bucket-waiting');

    // 4. Home delayed auto-backup + cloudBackup busy-scene yield
    expect(homeJs).toContain('homeAutoBackupTimer');
    expect(homeJs).toContain('clearTimeout(homeAutoBackupTimer)');
    expect(cloudJs).toContain("reason: 'busy_scene'");

    // 5. Wordlist watching sub-stage filter
    expect(wlJs).toContain('watchStageFilter');
    expect(wlJs).toContain('data-watch-stage=');
  });

  it('keeps version synced at 0.19.29 / versionCode 49 across all 3 locations', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    expect(pkg.version).toBe('0.19.29');
    expect(gradle.match(/versionName\s+"([^"]+)"/)?.[1]).toBe('0.19.29');
    expect(diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1]).toBe('0.19.29');
    expect(Number(gradle.match(/versionCode\s+(\d+)/)?.[1])).toBe(49);
  });
});
