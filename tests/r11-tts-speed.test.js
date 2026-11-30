import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { deleteDB } from '../src/data/db.js';
import { saveSettings } from '../src/data/settings.js';
import { getProviderRuntime } from '../src/platform/tts/engine.js';

beforeEach(async () => { await deleteDB(); });
afterAll(async () => { await deleteDB(); });

/**
 * R11 真机问题回归：语速“自动恢复默认”。
 * 统一约束：所有 provider 的运行时参数都必须来自持久化设置，
 * 且重复读取（模拟 TTS 重新初始化、页面重进、APP 重启）不能退回默认值。
 */
describe('统一 TTS 语速配置', () => {
  it('系统语音使用保存的 systemRate/systemPitch，而不是默认 0.9/1', async () => {
    await saveSettings({
      ttsProvider: 'system',
      systemRate: 1.3,
      systemPitch: 0.8,
      systemLanguage: 'en-GB',
    });
    const first = await getProviderRuntime();
    expect(first.provider.id).toBe('system');
    expect(first.config.rate).toBeCloseTo(1.3, 5);
    expect(first.config.pitch).toBeCloseTo(0.8, 5);
    expect(first.config.language).toBe('en-GB');

    // 模拟 TTS 服务重新初始化后再次读取配置。
    const second = await getProviderRuntime();
    expect(second.config.rate).toBeCloseTo(1.3, 5);
    expect(second.config.pitch).toBeCloseTo(0.8, 5);
  });

  it('百度 spd 进入运行时配置和缓存参数', async () => {
    await saveSettings({ ttsProvider: 'baidu', ttsSpd: 9, ttsPit: 4, ttsVol: 6, ttsPer: 1 });
    const rt = await getProviderRuntime();
    expect(rt.provider.id).toBe('baidu');
    expect(rt.config.spd).toBe(9);
    const cacheParams = rt.provider.cacheParams(rt.config);
    expect(cacheParams.speed).toBe(9);
    expect(cacheParams.voiceId).toBe('1');
  });

  it('腾讯 Speed 进入运行时配置和缓存参数', async () => {
    await saveSettings({ ttsProvider: 'tencent', tencentSpeed: 2.5, tencentVoiceType: 501009 });
    const rt = await getProviderRuntime();
    expect(rt.provider.id).toBe('tencent');
    expect(rt.config.speed).toBeCloseTo(2.5, 5);
    const cacheParams = rt.provider.cacheParams(rt.config);
    expect(cacheParams.speed).toBeCloseTo(2.5, 5);
    expect(cacheParams.voiceId).toBe('501009');
  });

  it('切换 provider 不会覆盖另一家的语速设置', async () => {
    await saveSettings({ ttsSpd: 8, tencentSpeed: 3 });
    await saveSettings({ ttsProvider: 'system', systemRate: 1.2 });
    await saveSettings({ ttsProvider: 'tencent' });
    const tencent = await getProviderRuntime();
    expect(tencent.config.speed).toBeCloseTo(3, 5);

    await saveSettings({ ttsProvider: 'baidu' });
    const baidu = await getProviderRuntime();
    expect(baidu.config.spd).toBe(8);
  });
});
