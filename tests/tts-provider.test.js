import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { deleteDB } from '../src/data/db.js';
import { saveSettings, getSettings } from '../src/data/settings.js';
import {
  providerCacheKey,
  clearTtsCache,
  putTtsEntry,
  getTtsEntry,
  getTtsStats,
} from '../src/data/ttsCache.js';
import { freeCacheParams } from '../src/platform/tts/freeOnline.js';
import {
  getProviderRuntime,
  normalizeProviderId,
} from '../src/platform/tts/engine.js';

beforeEach(async () => { await deleteDB(); });
afterAll(async () => { await deleteDB(); });

describe('双引擎（在线语音 + 手机本地语音）与缓存隔离', () => {
  it('美音与英音缓存键互相隔离，调整语速复用同一条缓存键', () => {
    const usFast = providerCacheKey('free', 'apple', freeCacheParams({ accent: 'us', rate: 1.3 }));
    const usSlow = providerCacheKey('free', 'apple', freeCacheParams({ accent: 'us', rate: 0.8 }));
    const uk = providerCacheKey('free', 'apple', freeCacheParams({ accent: 'uk', rate: 1 }));
    expect(usFast).toBe(usSlow);
    expect(usFast).not.toBe(uk);
  });

  it('按服务商与口音清理缓存互不影响', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mp3' });
    await putTtsEntry({ key: 'us1', blob, meta: { provider: 'free', voiceId: 'us', text: 'apple' } });
    await putTtsEntry({ key: 'uk1', blob, meta: { provider: 'free', voiceId: 'uk', text: 'apple' } });
    expect((await getTtsStats()).count).toBe(2);

    expect(await clearTtsCache({ provider: 'free', voiceId: 'us' })).toBe(1);
    expect(await getTtsEntry('us1')).toBeTruthy();
    expect(await getTtsEntry('uk1')).toBeNull();
  });

  it('旧版 baidu/tencent 自动归一化为 free，system 保留独立', async () => {
    expect(normalizeProviderId('free')).toBe('free');
    expect(normalizeProviderId('system')).toBe('system');
    expect(normalizeProviderId('baidu')).toBe('free');
    expect(normalizeProviderId('tencent')).toBe('free');

    await saveSettings({ ttsProvider: 'baidu' });
    const rt1 = await getProviderRuntime();
    expect(rt1.provider.id).toBe('free');
    expect(rt1.configured).toBe(true);

    await saveSettings({ ttsProvider: 'tencent' });
    const rt2 = await getProviderRuntime();
    expect(rt2.provider.id).toBe('free');
    expect(rt2.configured).toBe(true);
  });

  it('默认服务是在线语音(美音 1x)，无已删除的百度/腾讯设置字段，震动与自动发音默认开启', async () => {
    const settings = await getSettings();
    expect(settings.ttsProvider).toBe('free');
    expect(settings.freeAccent).toBe('us');
    expect(settings.freeRate).toBe(1);
    expect(settings.tencentVoiceType).toBeUndefined();
    expect(settings.ttsPer).toBeUndefined();
    expect(settings.haptics).toBe(true);
    expect(settings.autoSpeakWord).toBe(true);
  });
});
