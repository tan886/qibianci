import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, afterEach, afterAll, describe, it, expect, vi } from 'vitest';

const httpMock = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@capacitor/core', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    CapacitorHttp: {
      request: (...args) => httpMock.request(...args),
    },
  };
});

import { deleteDB, kvSet, kvGet } from '../src/data/db.js';
import { saveSettings, getSettings, SETTINGS_KEY } from '../src/data/settings.js';
import { providerCacheKey, clearTtsCache, getTtsStats } from '../src/data/ttsCache.js';
import { saveBaiduKeys } from '../src/platform/tts/baidu.js';
import { saveTencentKeys } from '../src/platform/tts/tencent.js';
import {
  buildFreeOnlineSources,
  clearDictApiAudioCache,
  decodeHttpBinary,
  freeCacheParams,
  isValidAudioBytes,
  normalizeFreeAccent,
  normalizeFreeRate,
  splitTextForFreeTts,
  stripDiacritics,
  synthesizeFreeOnlineSegment,
} from '../src/platform/tts/freeOnline.js';
import {
  ensureTtsCached,
  getCachedTtsRecords,
  migrateUnconfiguredCloudTtsToFree,
  speakText,
} from '../src/platform/tts/engine.js';

function makeFakeMp3(header = [0x49, 0x44, 0x33, 0x04], size = 512) {
  const bytes = new Uint8Array(size);
  header.forEach((b, i) => { bytes[i] = b; });
  for (let i = header.length; i < size; i += 1) bytes[i] = (i * 31) & 0xFF;
  return bytes;
}

function bytesToWrappedBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  const b64 = btoa(bin);
  return b64.match(/.{1,76}/g).join('\n');
}

beforeEach(async () => {
  await deleteDB();
  clearDictApiAudioCache();
  httpMock.request.mockReset();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
  delete globalThis.window;
  delete globalThis.speechSynthesis;
  delete globalThis.SpeechSynthesisUtterance;
});

afterAll(async () => {
  await deleteDB();
});

describe('v0.19.26 免配置多源在线发音与离线缓存', () => {
  it('builds 4-source chain matching HTML order with UK/US params, diacritic fallback, and phrase skip', () => {
    const usWord = buildFreeOnlineSources('apple', 'us', 1);
    expect(usWord.map((s) => s.id)).toEqual(['youdao', 'baidu-web', 'dictapi', 'google']);
    expect(usWord[0].url).toContain('type=2');
    expect(usWord[1].url).toContain('lan=en');
    expect(usWord[2].word).toBe('apple');
    expect(usWord[3].url).toContain('tl=en-US');

    const ukWord = buildFreeOnlineSources('apple', 'uk', 0.8);
    expect(ukWord[0].url).toContain('type=1');
    expect(ukWord[1].url).toContain('lan=uk');
    expect(ukWord[1].url).toContain('spd=2');
    expect(ukWord[3].url).toContain('tl=en-GB');

    const accented = buildFreeOnlineSources('résumé', 'us', 1);
    expect(stripDiacritics('résumé')).toBe('resume');
    const youdaoUrls = accented.filter((s) => s.id === 'youdao').map((s) => s.url);
    expect(youdaoUrls).toHaveLength(2);
    expect(youdaoUrls[0]).toContain(encodeURIComponent('résumé'));
    expect(youdaoUrls[1]).toContain('audio=resume');

    const phrase = buildFreeOnlineSources('be aware of', 'us', 1);
    expect(phrase.some((s) => s.id === 'dictapi')).toBe(false);
    expect(phrase.map((s) => s.id)).toEqual(['youdao', 'baidu-web', 'google']);
  });

  it('decodes wrapped Android Base64 binary and validates audio magic headers against dirty HTML/JSON', async () => {
    const id3 = makeFakeMp3([0x49, 0x44, 0x33, 0x04], 512);
    const wrapped = bytesToWrappedBase64(id3);
    const decoded = await decodeHttpBinary(wrapped);
    expect(decoded.length).toBe(512);
    expect(isValidAudioBytes(decoded, 'audio/mpeg')).toBe(true);

    const mpegSync = makeFakeMp3([0xFF, 0xF3, 0x84, 0xC4], 300);
    expect(isValidAudioBytes(mpegSync, 'application/octet-stream')).toBe(true);

    const tiny = makeFakeMp3([0x49, 0x44, 0x33, 0x04], 128);
    expect(isValidAudioBytes(tiny, 'audio/mpeg')).toBe(false);

    const htmlText = `<!DOCTYPE html><html><body>${'error '.repeat(60)}</body></html>`;
    const htmlBytes = new TextEncoder().encode(htmlText);
    expect(isValidAudioBytes(htmlBytes, 'text/html')).toBe(false);
    expect(isValidAudioBytes(htmlBytes, 'audio/mpeg')).toBe(false);

    const jsonBytes = new TextEncoder().encode(`{"error":"bad","pad":"${'x'.repeat(300)}"}`);
    expect(isValidAudioBytes(jsonBytes, 'application/json')).toBe(false);
    expect(isValidAudioBytes(jsonBytes, '')).toBe(false);
  });

  it('falls back to Baidu web when Youdao returns dirty HTML, follows redirects, and skips dictapi cleanly', async () => {
    const validMp3 = makeFakeMp3([0xFF, 0xFB, 0xA0, 0xC4], 600);
    const htmlBytes = new TextEncoder().encode(`<!DOCTYPE html><html>${'x'.repeat(300)}</html>`);
    const calls = [];
    const requestImpl = async (req) => {
      calls.push(req.url);
      if (req.url.includes('dict.youdao.com')) {
        return { status: 200, headers: { 'Content-Type': 'text/html' }, data: htmlBytes };
      }
      if (req.url.includes('fanyi.baidu.com')) {
        return {
          status: 302,
          headers: { Location: 'https://cdn.example.com/audio/apple.mp3' },
          data: null,
        };
      }
      if (req.url === 'https://cdn.example.com/audio/apple.mp3') {
        return {
          status: 200,
          headers: { 'Content-Type': 'audio/mpeg' },
          data: bytesToWrappedBase64(validMp3),
        };
      }
      return { status: 404, headers: {}, data: null };
    };

    const bytes = await synthesizeFreeOnlineSegment('apple', { accent: 'us', rate: 1 }, { requestImpl });
    expect(bytes.length).toBe(600);
    expect(calls).toHaveLength(3);
    expect(calls[0]).toContain('dict.youdao.com');
    expect(calls[1]).toContain('fanyi.baidu.com');
    expect(calls[2]).toBe('https://cdn.example.com/audio/apple.mp3');
  });

  it('caches downloaded MP3 in IndexedDB for offline hits, shares cache across rates, and isolates US/UK', async () => {
    const usMp3 = makeFakeMp3([0x49, 0x44, 0x33, 0x04], 400);
    const ukMp3 = makeFakeMp3([0xFF, 0xF3, 0xE4, 0xC4], 480);
    const spy = httpMock.request.mockImplementation(async (req) => ({
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg' },
      data: req.url.includes('type=1') ? bytesToWrappedBase64(ukMp3) : bytesToWrappedBase64(usMp3),
    }));

    expect(normalizeFreeAccent('UK')).toBe('uk');
    expect(normalizeFreeAccent('other')).toBe('us');
    expect(normalizeFreeRate(2)).toBe(1.35);
    expect(normalizeFreeRate(0.2)).toBe(0.75);
    expect(providerCacheKey('free', 'apple', freeCacheParams({ accent: 'us', rate: 0.8 })))
      .toBe(providerCacheKey('free', 'apple', freeCacheParams({ accent: 'us', rate: 1.3 })));
    expect(providerCacheKey('free', 'apple', freeCacheParams({ accent: 'us', rate: 1 })))
      .not.toBe(providerCacheKey('free', 'apple', freeCacheParams({ accent: 'uk', rate: 1 })));

    await saveSettings({ ttsProvider: 'free', freeAccent: 'us', freeRate: 1.0 });
    const first = await ensureTtsCached('apple', { allowNetwork: true });
    expect(first.ok).toBe(true);
    expect(first.downloaded).toBe(1);
    expect(spy).toHaveBeenCalledTimes(1);

    // 改变播放语速仍命中同一条离线缓存（不重新联网）
    await saveSettings({ ttsProvider: 'free', freeAccent: 'us', freeRate: 1.25 });
    const offlineUs = await ensureTtsCached('apple', { allowNetwork: false });
    expect(offlineUs.ok).toBe(true);
    expect(offlineUs.downloaded).toBe(0);
    expect(spy).toHaveBeenCalledTimes(1);
    const cachedRecords = await getCachedTtsRecords('apple');
    expect(cachedRecords).toHaveLength(1);

    // 切换到英音后隔离缓存键，单独缓存并可按口音清理旧缓存
    await saveSettings({ ttsProvider: 'free', freeAccent: 'uk', freeRate: 1.0 });
    const ukRes = await ensureTtsCached('apple', { allowNetwork: true });
    expect(ukRes.ok).toBe(true);
    expect(ukRes.downloaded).toBe(1);
    expect((await getTtsStats()).count).toBe(2);

    const removed = await clearTtsCache({ provider: 'free', voiceId: 'uk' });
    expect(removed).toBe(1);
    expect((await getTtsStats()).count).toBe(1);
  });

  it('falls back silently to system TTS when offline and uncached (no key prompt)', async () => {
    httpMock.request.mockRejectedValue(new Error('offline'));
    const spoken = [];
    globalThis.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
    const synth = {
      cancel: () => {},
      getVoices: () => [],
      speak: (u) => spoken.push(u),
    };
    globalThis.speechSynthesis = synth;
    globalThis.window = { speechSynthesis: synth };

    await saveSettings({ ttsProvider: 'free', freeAccent: 'uk', freeRate: 1.15 });
    const res = await speakText('resilient');
    expect(res.ok).toBe(true);
    expect(res.system).toBe(true);
    expect(res.offlineFallback).toBe(true);
    expect(res.message).toBeUndefined();
    expect(spoken).toHaveLength(1);
    expect(spoken[0].text).toBe('resilient');
    expect(spoken[0].lang).toBe('en-GB');
    expect(spoken[0].rate).toBeCloseTo(1.15, 5);
  });

  it('migrates unconfigured legacy baidu/tencent once to free while preserving configured keys and system mode', async () => {
    // 1. 旧版默认 baidu 且无密钥 → 自动迁到 free
    await kvSet(SETTINGS_KEY, { ttsProvider: 'baidu', freeAccent: 'us' });
    expect(await migrateUnconfiguredCloudTtsToFree()).toBe(true);
    expect((await getSettings()).ttsProvider).toBe('free');
    expect(await kvGet('ttsFreeMigratedV1')).toBe(true);
    // 幂等：再次执行不会覆盖用户后续手动选择
    await saveSettings({ ttsProvider: 'baidu' });
    expect(await migrateUnconfiguredCloudTtsToFree()).toBe(false);
    expect((await getSettings()).ttsProvider).toBe('baidu');

    // 2. 已填百度密钥 → 保留 baidu
    await deleteDB();
    await saveBaiduKeys('ak-1', 'sk-1');
    await kvSet(SETTINGS_KEY, { ttsProvider: 'baidu' });
    expect(await migrateUnconfiguredCloudTtsToFree()).toBe(false);
    expect((await getSettings()).ttsProvider).toBe('baidu');

    // 3. 已填腾讯密钥 → 保留 tencent
    await deleteDB();
    await saveTencentKeys({ secretId: 'sid', secretKey: 'skey' });
    await kvSet(SETTINGS_KEY, { ttsProvider: 'tencent' });
    expect(await migrateUnconfiguredCloudTtsToFree()).toBe(false);
    expect((await getSettings()).ttsProvider).toBe('tencent');

    // 4. 用户选择 system → 保留 system
    await deleteDB();
    await kvSet(SETTINGS_KEY, { ttsProvider: 'system' });
    expect(await migrateUnconfiguredCloudTtsToFree()).toBe(false);
    expect((await getSettings()).ttsProvider).toBe('system');
  });

  it('splits long English sentences into <= 180-char segments for free TTS', () => {
    const longText = 'Actions speak louder than words, and consistent practice every single day leads to lasting mastery. '.repeat(4);
    const segments = splitTextForFreeTts(longText);
    expect(segments.length).toBeGreaterThan(1);
    for (const seg of segments) {
      expect([...seg].length).toBeLessThanOrEqual(180);
    }
    expect(splitTextForFreeTts('   ')).toEqual([]);
    expect(splitTextForFreeTts('hello world')).toEqual(['hello world']);
  });

  it('wires free TTS UI, prefetching, and keeps version synced at 0.19.26 / vc46', () => {
    const ttsUi = readFileSync(resolve('src/ui/ttsSettings.js'), 'utf8');
    const qbJs = readFileSync(resolve('src/ui/quickbrush.js'), 'utf8');
    const mcJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');
    const stJs = readFileSync(resolve('src/ui/selfTest.js'), 'utf8');
    const mainJs = readFileSync(resolve('src/main.js'), 'utf8');

    expect(ttsUi).toContain('data-tts-provider="free"');
    expect(ttsUi).toContain('data-free-accent="us"');
    expect(ttsUi).toContain('data-free-accent="uk"');
    expect(ttsUi).toContain('data-free-range');
    expect(ttsUi).toContain('data-free-audition');
    expect(ttsUi).toContain('data-free-test');
    expect(qbJs).toContain('prefetchTts(');
    expect(mcJs).toContain('prefetchTts(');
    expect(stJs).toContain('prefetchTts(');
    expect(mainJs).toContain('migrateUnconfiguredCloudTtsToFree');

    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');
    expect(pkg.version).toBe('0.19.26');
    expect(gradle.match(/versionName\s+"([^"]+)"/)?.[1]).toBe('0.19.26');
    expect(diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1]).toBe('0.19.26');
    expect(Number(gradle.match(/versionCode\s+(\d+)/)?.[1])).toBe(46);
  });
});
