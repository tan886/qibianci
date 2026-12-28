import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { deleteDB } from '../src/data/db.js';
import { saveSettings, getSettings } from '../src/data/settings.js';
import {
  ttsKey,
  providerCacheKey,
  cacheKeysFor,
  entryProvider,
  entryVoiceId,
  clearTtsCache,
  putTtsEntry,
  getTtsEntry,
  listTtsEntries,
} from '../src/data/ttsCache.js';
import { saveBaiduKeys, getBaiduKeys } from '../src/platform/tts/baidu.js';
import {
  saveTencentKeys,
  getTencentKeys,
  buildTencentHeaders,
  splitTextForTencent,
  tencentParams,
} from '../src/platform/tts/tencent.js';
import {
  getProviderRuntime,
  getCachedTtsRecords,
} from '../src/platform/tts/engine.js';

beforeEach(async () => { await deleteDB(); });
afterAll(async () => { await deleteDB(); });

describe('多服务商缓存与配置', () => {
  it('百度/腾讯缓存键包含服务商、音色和参数', () => {
    const baidu = { voiceId: '0', speed: 5, volume: 5, pitch: 5, language: 'zh', format: 'mp3' };
    const tencent = { voiceId: '101050', speed: 0, volume: 0, pitch: null, language: '2', format: 'mp3' };
    expect(providerCacheKey('baidu', 'apple', baidu))
      .not.toBe(providerCacheKey('tencent', 'apple', tencent));
    expect(providerCacheKey('tencent', 'apple', tencent))
      .not.toBe(providerCacheKey('tencent', 'apple', { ...tencent, voiceId: '501009' }));
    expect(providerCacheKey('baidu', 'apple', baidu))
      .not.toBe(providerCacheKey('baidu', 'apple', { ...baidu, speed: 6 }));
  });

  it('百度旧缓存键仍可回退命中', () => {
    const legacy = { per: 0, spd: 5, pit: 5, vol: 5 };
    const keys = cacheKeysFor('baidu', 'apple', {
      voiceId: '0', speed: 5, volume: 5, pitch: 5, language: 'zh', format: 'mp3', legacyBaidu: legacy,
    });
    expect(keys.legacy).toBe(ttsKey('apple', legacy));
    expect(keys.primary).not.toBe(keys.legacy);
    expect(cacheKeysFor('tencent', 'apple', {}).legacy).toBeNull();
  });

  it('旧百度缓存记录按百度处理，清理可区分服务商', async () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'audio/mp3' });
    await putTtsEntry({ key: 'legacy', blob, meta: { per: 0, text: 'a' } });
    await putTtsEntry({
      key: 'tencent', blob,
      meta: { provider: 'tencent', voiceId: '101050', text: 'a' },
    });
    const rows = await listTtsEntries();
    const legacy = rows.find((r) => r.key === 'legacy');
    expect(entryProvider(legacy)).toBe('baidu');
    expect(entryVoiceId(legacy)).toBe('0');
    expect(await clearTtsCache({ provider: 'baidu', voiceId: '0' })).toBe(0);
    expect(await clearTtsCache({ provider: 'baidu', voiceId: '1' })).toBe(1);
    expect(await getTtsEntry('tencent')).toBeTruthy();
  });

  it('切换回百度仍能命中 R5 旧缓存', async () => {
    const legacyKey = ttsKey('apple', { per: 0, spd: 5, pit: 5, vol: 5 });
    await putTtsEntry({
      key: legacyKey,
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mp3' }),
      meta: { per: 0, spd: 5, pit: 5, vol: 5, text: 'apple' },
    });
    await saveSettings({
      ttsProvider: 'baidu', ttsPer: 0, ttsSpd: 5, ttsPit: 5, ttsVol: 5,
    });
    const records = await getCachedTtsRecords('apple');
    expect(records).toHaveLength(1);
    expect(records[0].key).toBe(legacyKey);
  });

  it('百度/腾讯密钥独立保存，切换 provider 不互相覆盖', async () => {
    await saveBaiduKeys('baidu-ak', 'baidu-sk');
    await saveTencentKeys({ appId: '1300000000', secretId: 'tx-id', secretKey: 'tx-key' });
    await saveSettings({ ttsProvider: 'tencent' });
    const tx = await getProviderRuntime();
    expect(tx.provider.id).toBe('tencent');
    expect(tx.configured).toBe(true);
    expect((await getBaiduKeys()).apiKey).toBe('baidu-ak');
    expect((await getTencentKeys()).secretId).toBe('tx-id');

    await saveSettings({ ttsProvider: 'baidu' });
    const bd = await getProviderRuntime();
    expect(bd.provider.id).toBe('baidu');
    expect(bd.configured).toBe(true);
    expect((await getTencentKeys()).secretKey).toBe('tx-key');
  });

  it('默认服务是免配置在线语音(美音 1x)，腾讯默认英文低档音色，震动与单词自动发音默认开启', async () => {
    const settings = await getSettings();
    expect(settings.ttsProvider).toBe('free');
    expect(settings.freeAccent).toBe('us');
    expect(settings.freeRate).toBe(1);
    expect(settings.tencentVoiceType).toBe(101050);
    expect(settings.tencentLanguage).toBe(2);
    expect(settings.haptics).toBe(true);
    expect(settings.autoSpeakWord).toBe(true);
    expect(tencentParams(settings).voiceType).toBe(101050);
  });
});

describe('腾讯云 TC3 签名与拆段', () => {
  it('生成 TC3-HMAC-SHA256 Authorization，日期取 UTC', async () => {
    const headers = await buildTencentHeaders({
      secretId: 'AKIDTEST',
      secretKey: 'SECRETTEST',
      payload: '{"Text":"hello"}',
      timestamp: 1551113065,
    });
    expect(headers.Authorization).toContain('TC3-HMAC-SHA256 Credential=AKIDTEST/2019-02-25/tts/tc3_request');
    expect(headers.Authorization).toContain('SignedHeaders=content-type;host;x-tc-action');
    expect(headers.Authorization).toMatch(/Signature=[0-9a-f]{64}$/);
    expect(headers['X-TC-Action']).toBe('TextToVoice');
    expect(headers['X-TC-Version']).toBe('2019-08-23');
    expect(headers['X-TC-Timestamp']).toBe('1551113065');
  });

  it('相同输入签名稳定，不同密钥签名不同', async () => {
    const args = { secretId: 'AKIDTEST', secretKey: 'SECRETTEST', payload: '{"Text":"hello"}', timestamp: 1551113065 };
    const a = await buildTencentHeaders(args);
    const b = await buildTencentHeaders(args);
    const c = await buildTencentHeaders({ ...args, secretKey: 'OTHER' });
    expect(a.Authorization).toBe(b.Authorization);
    expect(a.Authorization).not.toBe(c.Authorization);
  });

  it('长文本按 140 字符拆段，英文/中文都覆盖', () => {
    const en = 'This is a sentence. '.repeat(20);
    const zh = '这是一个很长的句子。'.repeat(20);
    for (const text of [en, zh]) {
      const parts = splitTextForTencent(text);
      expect(parts.length).toBeGreaterThan(1);
      for (const part of parts) expect([...part].length).toBeLessThanOrEqual(140);
    }
  });
});
