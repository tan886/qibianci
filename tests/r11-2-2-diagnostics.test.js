import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  logEvent,
  listLogs,
  logStats,
  clearLogs,
  buildDiagnosticText,
  formatLogLine,
} from '../src/data/diagnosticLog.js';
import {
  normalizeNativeTimestamp,
  buildDiagnosticTestPrompt,
} from '../src/ui/diagnosticsPage.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) {
    if (String(value).length > 3 * 1024 * 1024) throw new Error('quota');
    this.map.set(key, String(value));
  }
  removeItem(key) { this.map.delete(key); }
  clear() { this.map.clear(); }
}

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
});

describe('R11.2.2 诊断日志模块', () => {
  it('结构化写入并持久化，最新日志在前', () => {
    logEvent({ level: 'INFO', tag: 'Chat', stage: 'CHAT_REQUEST_CREATED', message: '开始生成', requestId: 'r1' });
    logEvent({ level: 'ERROR', tag: 'Chat', stage: 'PREFILL', code: 'PREFILL_DECODE_FAILED', message: 'prefill 失败' });
    const logs = listLogs({ limit: 10 });
    expect(logs.length).toBe(2);
    expect(logs[0].code).toBe('PREFILL_DECODE_FAILED');
    expect(logs[1].stage).toBe('CHAT_REQUEST_CREATED');
    expect(logStats().errors).toBe(1);
  });

  it('超出 1500 条时丢弃最旧记录，避免无限增长', () => {
    for (let i = 0; i < 1550; i += 1) {
      logEvent({ level: 'DEBUG', tag: 'Test', message: `line ${i}`, timestamp: 1000 + i });
    }
    const stats = logStats();
    expect(stats.count).toBe(1500);
    const all = listLogs({ limit: 1500 });
    expect(all[0].message).toBe('line 1549');
    expect(all[all.length - 1].message).toBe('line 50');
  });

  it('清除日志只删日志，不影响其他键', () => {
    localStorage.setItem('keep', '1');
    logEvent({ level: 'INFO', tag: 'Test', message: 'x' });
    clearLogs();
    expect(logStats().count).toBe(0);
    expect(localStorage.getItem('keep')).toBe('1');
  });

  it('导出文本包含设备、状态、错误代码与日志行', () => {
    logEvent({ level: 'ERROR', tag: 'Chat', stage: 'PREFILL', code: 'PREFILL_DECODE_FAILED', message: 'prefill 失败', details: '{"detail":"llama_decode 返回 -1"}' });
    const text = buildDiagnosticText({
      appVersion: '0.19.2',
      system: { androidVersion: '15', sdkInt: 35, model: 'Ace 5', manufacturer: 'OnePlus', abi: 'arm64-v8a' },
      status: { state: 'READY', backendMode: 'hybrid', backend: 'CPU（Vulkan 回退）', gpuLayersEffective: 0 },
      backendInfo: { vulkanCompiled: true, vulkanApiVersion: '1.3.0', gpuDevice: 'Adreno 750' },
      memory: { totalMem: 12 * 1024 ** 3, availMem: 4 * 1024 ** 3 },
    });
    expect(text).toContain('0.19.2');
    expect(text).toContain('Adreno 750');
    expect(text).toContain('PREFILL_DECODE_FAILED');
    expect(text).toContain('llama_decode 返回 -1');
    expect(text).toContain('Ace 5');
    expect(text).toContain('OnePlus');
  });

  it('单行格式化包含时间、级别、阶段与代码', () => {
    const line = formatLogLine({
      timestamp: 1700000000000,
      level: 'ERROR', tag: 'Chat', stage: 'DECODE', code: 'GENERATION_DECODE_FAILED',
      message: '解码失败', details: 'rc=-1',
    });
    expect(line).toContain('[ERROR]');
    expect(line).toContain('stage=DECODE');
    expect(line).toContain('code=GENERATION_DECODE_FAILED');
    expect(line).toContain('rc=-1');
  });
});

describe('R11.2.2 错误传播与 UI 回归', () => {
  it('聊天 UI 不再只显示 INTERNAL，而是展示代码/阶段/详情与操作按钮', () => {
    const src = readFileSync(resolve(ROOT, 'src/ui/aiAssistant.js'), 'utf8');
    expect(src.includes('buildGenerationErrorText')).toBe(true);
    expect(src.includes('错误代码：')).toBe(true);
    expect(src.includes('stage') || src.includes('阶段：')).toBe(true);
    expect(src.includes('日志中心')).toBe(true);
    expect(src.includes('切换 CPU')).toBe(true);
  });

  it('生成错误事件透传 native 阶段与详情', () => {
    const src = readFileSync(resolve(ROOT, 'src/platform/llm/localLlm.js'), 'utf8');
    expect(src.includes('event?.stage')).toBe(true);
    expect(src.includes('event?.detail')).toBe(true);
    expect(src.includes('getLlmDiagnostics')).toBe(true);
  });

  it('Java 错误码与 C++ 原生码严格同步', () => {
    const java = readFileSync(
      resolve(ROOT, 'android/app/src/main/java/com/qibianci/app/ModelErrorCodes.java'), 'utf8');
    const cpp = readFileSync(
      resolve(ROOT, 'android/app/src/main/cpp/qibianci_llm.cpp'), 'utf8');
    const pairs = [
      ['NATIVE_VULKAN_INIT_FAILED', 'N_VULKAN_INIT_FAILED', '-14'],
      ['NATIVE_GPU_OFFLOAD_FAILED', 'N_GPU_OFFLOAD_FAILED', '-15'],
      ['NATIVE_SAMPLER_INIT_FAILED', 'N_SAMPLER_INIT_FAILED', '-16'],
      ['NATIVE_JNI_EXCEPTION', 'N_JNI_EXCEPTION', '-17'],
      ['NATIVE_INVALID_ARGUMENT', 'N_INVALID_ARGUMENT', '-18'],
      ['NATIVE_INTERNAL_UNKNOWN', 'N_INTERNAL_UNKNOWN', '-19'],
    ];
    for (const [javaName, cppName, value] of pairs) {
      expect(java).toContain(`${javaName} = ${value}`);
      expect(cpp).toContain(`${cppName} = ${value}`);
    }
    expect(java).toContain('VULKAN_INIT_FAILED');
    expect(java).toContain('PREFILL_DECODE_FAILED');
  });

  it('CPU 回退显式只传 CPU 设备，prefill 按真实 n_batch 分块', () => {
    const cpp = readFileSync(
      resolve(ROOT, 'android/app/src/main/cpp/qibianci_llm.cpp'), 'utf8');
    expect(cpp).toContain('model_params.devices = devs');
    expect(cpp).toContain('device list: CPU only');
    expect(cpp).toContain('chunk_limit');
    expect(cpp).toContain('g_n_batch');
    expect(cpp).toContain('system_clock::now()');
    expect(cpp).not.toContain('char head[1024]');
  });

  it('Native 时间戳归一化、ChatML 诊断测试模板与安全分享清理', () => {
    const validTs = 1765350000000;
    const fallback = 1765350001234;
    expect(normalizeNativeTimestamp(validTs, fallback)).toBe(validTs);
    expect(normalizeNativeTimestamp(123456, fallback)).toBe(fallback);
    expect(normalizeNativeTimestamp(0, fallback)).toBe(fallback);

    const prompt = buildDiagnosticTestPrompt(2048);
    expect(prompt).toContain('<|im_start|>system');
    expect(prompt).toContain('<|im_start|>user');
    expect(prompt).toContain('apple');
    expect(prompt).toContain('<|im_start|>assistant');

    const diagSrc = readFileSync(resolve(ROOT, 'src/ui/diagnosticsPage.js'), 'utf8');
    expect(diagSrc).toContain('files: [res.uri]');
    expect(diagSrc).toContain('Filesystem.deleteFile');
  });
});
