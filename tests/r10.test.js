import { describe, it, expect } from 'vitest';
import {
  normalizeProviderId,
  getProviderMeta,
  providerSummary,
  TTS_PROVIDER_SYSTEM,
} from '../src/platform/tts/engine.js';
import { MODEL_INFO } from '../src/platform/llm/modelManager.js';

describe('R10 系统 TTS 提供商', () => {
  it('system/free/tencent/baidu 各自归一化，未知值默认回退 free', () => {
    expect(normalizeProviderId('free')).toBe('free');
    expect(normalizeProviderId('system')).toBe('system');
    expect(normalizeProviderId('tencent')).toBe('tencent');
    expect(normalizeProviderId('baidu')).toBe('baidu');
    expect(normalizeProviderId('unknown')).toBe('free');
  });

  it('system 有独立元数据与摘要', () => {
    const meta = getProviderMeta(TTS_PROVIDER_SYSTEM);
    expect(meta.id).toBe('system');
    expect(meta.label).toBe('手机本地语音');
    const summary = providerSummary('system', { voice: '', rate: 0.9, pitch: 1 });
    expect(summary).toContain('语速');
    expect(summary).toContain('音调');
  });
});

describe('R10 本地模型目录', () => {
  it('固定 Qwen2.5 7B Q4_K_M 的文件名、大小和 SHA-256', () => {
    expect(MODEL_INFO.fileName).toBe('Qwen2.5-7B-Instruct-Q4_K_M.gguf');
    expect(MODEL_INFO.size).toBe(4683074240);
    expect(MODEL_INFO.sha256).toHaveLength(64);
    expect(MODEL_INFO.sha256).toBe('65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423');
    expect(MODEL_INFO.license).toBe('Apache-2.0');
  });
});
