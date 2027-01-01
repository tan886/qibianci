import { beforeEach, describe, expect, it } from 'vitest';
import {
  decideBackend,
  gpuCapability,
  computeGpuLayers,
  modelLayerCount,
} from '../src/platform/llm/backendPolicy.js';
import {
  saveModelRuntimeSettings,
  getModelRuntimeSettings,
  resolveLoadPlan,
  recordModelPerf,
  resetModelRuntimeSettings,
} from '../src/data/modelSettings.js';
import { getModelSpec } from '../src/core/modelCatalog.js';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
  clear() { this.map.clear(); }
}

const GPU_INFO = {
  vulkanCompiled: true,
  vulkanApiVersion: '1.3.0',
  gpuOffloadSupported: true,
  gpuDeviceFound: true,
  gpuDevice: 'Adreno (TM) 750',
};

const NO_GPU_INFO = {
  vulkanCompiled: true,
  gpuOffloadSupported: false,
  gpuDeviceFound: false,
};

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
});

describe('R11.2 后端能力判定', () => {
  it('编译了 Vulkan 但没有真实 GPU 设备时仍判定不可用', () => {
    const cap = gpuCapability(NO_GPU_INFO);
    expect(cap.available).toBe(false);
    expect(cap.reason).toContain('没有枚举到 GPU');
  });

  it('编译、设备、offload 三者都满足才算 GPU 可用', () => {
    const cap = gpuCapability(GPU_INFO);
    expect(cap.available).toBe(true);
    expect(cap.device).toContain('Adreno');
  });

  it('后端模式已精简为 CPU / GPU / 自动，不包含 hybrid', () => {
    expect(gpuCapability(GPU_INFO).available).toBe(true);
    const spec = getModelSpec('qwen2.5-3b-instruct');
    expect(modelLayerCount(spec)).toBeGreaterThan(0);
    expect(computeGpuLayers('gpu', spec, { gpuLayers: -1 }, gpuCapability(GPU_INFO))).toBe(-1);
    expect(computeGpuLayers('cpu', spec, { gpuLayers: -1 }, gpuCapability(GPU_INFO))).toBe(0);
    expect(decideBackend({
      requestedMode: 'hybrid',
      spec,
      settings: {},
      backendInfo: GPU_INFO,
      availMem: 8e9,
    }).requestedMode).toBe('auto');
  });
});

describe('R11.2 四种模式决策', () => {
  it('CPU 模式永不 offload', () => {
    const d = decideBackend({
      requestedMode: 'cpu',
      spec: getModelSpec('qwen2.5-0.5b-instruct'),
      settings: {},
      backendInfo: GPU_INFO,
      availMem: 8e9,
    });
    expect(d.mode).toBe('cpu');
    expect(d.gpuLayers).toBe(0);
  });

  it('GPU 不可用时 GPU 模式明确回退 CPU 并给出原因', () => {
    const d = decideBackend({
      requestedMode: 'gpu',
      spec: getModelSpec('qwen2.5-1.5b-instruct'),
      settings: {},
      backendInfo: NO_GPU_INFO,
      availMem: 8e9,
    });
    expect(d.mode).toBe('cpu');
    expect(d.degraded).toBe(true);
    expect(d.reason).toContain('回退 CPU');
  });

  it('自动模式对 0.5B 使用完整 GPU，但标记未真机验证', () => {
    const d = decideBackend({
      requestedMode: 'auto',
      spec: getModelSpec('qwen2.5-0.5b-instruct'),
      settings: { contextSize: 2048, gpuLayers: 0 },
      backendInfo: GPU_INFO,
      availMem: 8e9,
    });
    expect(d.mode).toBe('gpu');
    expect(d.gpuLayers).toBe(-1);
    expect(d.unverified).toBe(true);
  });

  it('自动模式遇到 7B 模型选择 CPU', () => {
    const d = decideBackend({
      requestedMode: 'auto',
      spec: getModelSpec('qwen2.5-7b-instruct'),
      settings: { contextSize: 2048 },
      backendInfo: GPU_INFO,
      availMem: 8e9,
    });
    expect(d.mode).toBe('cpu');
    expect(d.reason).toContain('CPU');
  });

  it('自动模式有实测数据且 GPU 更慢时回退 CPU', () => {
    const d = decideBackend({
      requestedMode: 'auto',
      spec: getModelSpec('qwen2.5-1.5b-instruct'),
      settings: { contextSize: 2048 },
      backendInfo: GPU_INFO,
      availMem: 8e9,
      perf: { cpu: { ok: true, tps: 20 }, gpu: { ok: true, tps: 15 } },
    });
    expect(d.mode).toBe('cpu');
    expect(d.reason).toContain('未明显快于');
  });

  it('自动模式遇到 GPU 失败记录时优先 CPU', () => {
    const d = decideBackend({
      requestedMode: 'auto',
      spec: getModelSpec('qwen2.5-0.5b-instruct'),
      settings: {},
      backendInfo: GPU_INFO,
      availMem: 8e9,
      perf: { gpu: { ok: false, error: 'device lost' } },
    });
    expect(d.mode).toBe('cpu');
    expect(d.reason).toContain('上次 GPU 运行失败');
  });
});

describe('R11.2 每个模型独立后端配置', () => {
  it('不同模型的模式、线程和 offload 层数互不影响', () => {
    saveModelRuntimeSettings('qwen2.5-0.5b-instruct', {
      backendMode: 'gpu', gpuLayers: -1, threads: 4,
    });
    saveModelRuntimeSettings('qwen2.5-3b-instruct', {
      backendMode: 'cpu', gpuLayers: 0, threads: 7,
    });
    const small = getModelRuntimeSettings('qwen2.5-0.5b-instruct');
    const large = getModelRuntimeSettings('qwen2.5-3b-instruct');
    expect(small.backendMode).toBe('gpu');
    expect(small.gpuLayers).toBe(-1);
    expect(large.backendMode).toBe('cpu');
    expect(large.gpuLayers).toBe(0);
    expect(large.threads).toBe(7);
  });

  it('性能记录只写入对应模型', () => {
    recordModelPerf('qwen2.5-0.5b-instruct', 'cpu', { ok: true, tps: 30 });
    recordModelPerf('qwen2.5-0.5b-instruct', 'gpu', { ok: true, tps: 45 });
    expect(getModelRuntimeSettings('qwen2.5-0.5b-instruct').perf.cpu.tps).toBe(30);
    expect(getModelRuntimeSettings('qwen2.5-0.5b-instruct').perf.gpu.tps).toBe(45);
    expect(getModelRuntimeSettings('qwen2.5-3b-instruct').perf.cpu).toBeUndefined();
  });

  it('恢复默认只影响指定模型，旧 hybrid 自动归一化为 auto', () => {
    saveModelRuntimeSettings('qwen2.5-0.5b-instruct', { backendMode: 'hybrid', gpuLayers: 10 });
    expect(getModelRuntimeSettings('qwen2.5-0.5b-instruct').backendMode).toBe('auto');
    saveModelRuntimeSettings('qwen2.5-0.5b-instruct', { backendMode: 'cpu', gpuLayers: 0 });
    saveModelRuntimeSettings('qwen2.5-1.5b-instruct', { backendMode: 'gpu', gpuLayers: 20 });
    resetModelRuntimeSettings('qwen2.5-0.5b-instruct');
    expect(getModelRuntimeSettings('qwen2.5-0.5b-instruct').backendMode).toBe('auto');
    expect(getModelRuntimeSettings('qwen2.5-1.5b-instruct').gpuLayers).toBe(20);
  });

  it('resolveLoadPlan 把自动模式解析成 cpu 或 gpu 层数（不再出现 hybrid）', () => {
    saveModelRuntimeSettings('qwen2.5-3b-instruct', { backendMode: 'auto', contextSize: 2048 });
    const plan = resolveLoadPlan('qwen2.5-3b-instruct', GPU_INFO, 6.5e9);
    expect(['cpu', 'gpu']).toContain(plan.backendMode);
    expect(plan.nGpuLayers).toBeGreaterThanOrEqual(-1);
    expect(plan.nCtx).toBe(2048);
  });
});
