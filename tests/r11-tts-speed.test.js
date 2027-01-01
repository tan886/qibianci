import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { deleteDB } from '../src/data/db.js';
import { saveSettings } from '../src/data/settings.js';
import { getProviderRuntime } from '../src/platform/tts/engine.js';

beforeEach(async () => { await deleteDB(); });
afterAll(async () => { await deleteDB(); });

/**
 * R11 真机问题回归：语速“自动恢复默认”。
 * 统一约束：free / system 的运行时参数都必须来自持久化设置，
 * 且重复读取和切换 provider 不能覆盖彼此参数。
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

    const second = await getProviderRuntime();
    expect(second.config.rate).toBeCloseTo(1.3, 5);
    expect(second.config.pitch).toBeCloseTo(0.8, 5);
  });

  it('在线语音 freeRate 与 freeAccent 持久化，且切换 provider 互不覆盖', async () => {
    await saveSettings({ ttsProvider: 'free', freeRate: 1.25, freeAccent: 'uk' });
    await saveSettings({ ttsProvider: 'system', systemRate: 1.15 });
    await saveSettings({ ttsProvider: 'free' });

    const freeRt = await getProviderRuntime();
    expect(freeRt.provider.id).toBe('free');
    expect(freeRt.config.rate).toBeCloseTo(1.25, 5);
    expect(freeRt.config.accent).toBe('uk');
    expect(freeRt.provider.cacheParams(freeRt.config).voiceId).toBe('uk');

    await saveSettings({ ttsProvider: 'system' });
    const sysRt = await getProviderRuntime();
    expect(sysRt.provider.id).toBe('system');
    expect(sysRt.config.rate).toBeCloseTo(1.15, 5);
  });
});
