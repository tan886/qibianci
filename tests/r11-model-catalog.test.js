import { describe, it, expect } from 'vitest';
import {
  MODEL_CATALOG,
  MODEL_LIST,
  DEFAULT_MODEL_ID,
  getModelSpec,
  buildModelUrl,
  verificationLabel,
  formatBytes,
  recommendedSettings,
} from '../src/core/modelCatalog.js';

const SHA_RE = /^[a-f0-9]{64}$/;
const REV_RE = /^[a-f0-9]{40}$/;

describe('R11 统一模型清单', () => {
  it('包含四种规格与 R10 兼容包', () => {
    const ids = MODEL_LIST.map((m) => m.id);
    expect(ids).toContain('qwen2.5-0.5b-instruct');
    expect(ids).toContain('qwen2.5-1.5b-instruct');
    expect(ids).toContain('qwen2.5-3b-instruct');
    expect(ids).toContain('qwen2.5-7b-instruct');
    expect(ids).toContain('qwen2.5-7b-instruct-legacy');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('每个模型都有真实大小、SHA-256 和固定 revision', () => {
    for (const spec of MODEL_LIST) {
      expect(spec.revision).toMatch(REV_RE);
      expect(spec.files.length).toBeGreaterThan(0);
      let sum = 0;
      for (const f of spec.files) {
        expect(f.size).toBeGreaterThan(0);
        expect(f.sha256).toMatch(SHA_RE);
        expect(f.name.endsWith('.gguf')).toBe(true);
        sum += f.size;
      }
      expect(spec.totalSize).toBe(sum);
    }
  });

  it('默认模型存在且是 1.5B', () => {
    expect(getModelSpec(DEFAULT_MODEL_ID)).toBeTruthy();
    expect(DEFAULT_MODEL_ID).toBe('qwen2.5-1.5b-instruct');
  });

  it('7B 官方包为两段 split GGUF', () => {
    const spec = getModelSpec('qwen2.5-7b-instruct');
    expect(spec.files).toHaveLength(2);
    expect(spec.files[0].name).toContain('00001-of-00002');
    expect(spec.files[1].name).toContain('00002-of-00002');
  });

  it('保留 R10 单文件 7B 的哈希，升级不必重下 4.4GB', () => {
    const spec = getModelSpec('qwen2.5-7b-instruct-legacy');
    expect(spec.legacyRoot).toBe(true);
    expect(spec.files).toHaveLength(1);
    expect(spec.files[0].size).toBe(4683074240);
    expect(spec.files[0].sha256).toBe('65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423');
  });

  it('下载地址由 repo/revision/文件名拼接，不硬编码第二份清单', () => {
    const spec = getModelSpec('qwen2.5-0.5b-instruct');
    expect(buildModelUrl(spec)).toBe(
      'https://hf-mirror.com/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf',
    );
  });

  it('验证级别文案区分官方下载与用户导入', () => {
    expect(verificationLabel('official_hash_verified').text).toContain('官方下载');
    expect(verificationLabel('official_hash_match_from_user_file').text).toContain('用户导入');
    expect(verificationLabel('official_hash_match_from_user_file').detail).toContain('不代表官方');
    expect(verificationLabel('record_stale').tone).toBe('warn');
  });

  it('推荐参数与大小格式化可用', () => {
    const rec = recommendedSettings(getModelSpec('qwen2.5-3b-instruct'));
    expect(rec.contextSize).toBeGreaterThan(0);
    expect(rec.threads).toBeLessThanOrEqual(8);
    expect(formatBytes(1117320736)).toContain('GB');
    expect(MODEL_CATALOG.catalogVersion).toBeGreaterThanOrEqual(1);
  });
});
