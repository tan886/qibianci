import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as modelSettings from '../src/data/modelSettings.js';
import * as backendPolicy from '../src/platform/llm/backendPolicy.js';
import * as aiPerf from '../src/data/aiPerf.js';
import { getModelSpec } from '../src/core/modelCatalog.js';

const SRC_ROOT = resolve(fileURLToPath(new URL('../src', import.meta.url)));

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
  clear() { this.map.clear(); }
}

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
});

function listJsFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) listJsFiles(full, out);
    else if (name.endsWith('.js')) out.push(full);
  }
  return out;
}

function importedNames(source) {
  const names = new Set();
  const re = /import\s*\{([^}]+)\}\s*from\s*['"][^'"]+['"]/g;
  let m;
  while ((m = re.exec(source))) {
    for (const part of m[1].split(',')) {
      const raw = part.trim();
      if (!raw) continue;
      const asMatch = raw.match(/\bas\s+([A-Za-z0-9_$]+)$/);
      names.add(asMatch ? asMatch[1] : raw);
    }
  }
  return names;
}

function isCalled(source, name) {
  // 只匹配“函数调用”形态，避免把对象属性或注释里的同名文本算进来。
  return new RegExp(`(^|[^.\\w$])${name}\\s*\\(`, 'm').test(source);
}

describe('R11.2.1 聊天模块导入完整性', () => {
  it('aiAssistant 正确导入 getModelRuntimeSettings（回归：ReferenceError）', () => {
    const source = readFileSync(join(SRC_ROOT, 'ui/aiAssistant.js'), 'utf8');
    expect(importedNames(source).has('getModelRuntimeSettings')).toBe(true);
    expect(isCalled(source, 'getModelRuntimeSettings')).toBe(true);
  });

  it('所有 src 文件调用共享模块函数前都已导入，不存在未定义函数调用', () => {
    const shared = new Map();
    for (const mod of [modelSettings, backendPolicy, aiPerf]) {
      for (const [name, value] of Object.entries(mod)) {
        if (typeof value === 'function') shared.set(name, mod);
      }
    }
    const owners = new Map([
      ['getModelRuntimeSettings', resolve(SRC_ROOT, 'data/modelSettings.js')],
      ['saveModelRuntimeSettings', resolve(SRC_ROOT, 'data/modelSettings.js')],
      ['resetModelRuntimeSettings', resolve(SRC_ROOT, 'data/modelSettings.js')],
      ['recordModelPerf', resolve(SRC_ROOT, 'data/modelSettings.js')],
      ['setLastGoodConfig', resolve(SRC_ROOT, 'data/modelSettings.js')],
      ['resolveLoadPlan', resolve(SRC_ROOT, 'data/modelSettings.js')],
      ['effectiveLoadParams', resolve(SRC_ROOT, 'data/modelSettings.js')],
      ['clampModelSettings', resolve(SRC_ROOT, 'data/modelSettings.js')],
      ['decideBackend', resolve(SRC_ROOT, 'platform/llm/backendPolicy.js')],
      ['gpuCapability', resolve(SRC_ROOT, 'platform/llm/backendPolicy.js')],
      ['computeGpuLayers', resolve(SRC_ROOT, 'platform/llm/backendPolicy.js')],
      ['modelLayerCount', resolve(SRC_ROOT, 'platform/llm/backendPolicy.js')],
      ['normalizeMode', resolve(SRC_ROOT, 'platform/llm/backendPolicy.js')],
      ['recordGeneration', resolve(SRC_ROOT, 'data/aiPerf.js')],
    ]);

    const problems = [];
    for (const file of listJsFiles(SRC_ROOT)) {
      const source = readFileSync(file, 'utf8');
      const imported = importedNames(source);
      for (const name of shared.keys()) {
        const owner = owners.get(name);
        if (owner && resolve(file) === owner) continue;
        // 同文件内自己定义（function 声明或 const 箭头函数）不算缺失导入。
        const defined = new RegExp(
          `(function\\s+${name}\\s*\\(|(?:const|let|var)\\s+${name}\\s*=)`, 'm').test(source);
        if (defined) continue;
        if (isCalled(source, name) && !imported.has(name)) {
          problems.push(`${file.slice(SRC_ROOT.length + 1)} 调用了 ${name} 但没有导入`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('R11.2.1 混合模式层数边界', () => {
  const GPU_INFO = {
    vulkanCompiled: true,
    vulkanApiVersion: '1.3.0',
    gpuOffloadSupported: true,
    gpuDeviceFound: true,
    gpuDevice: 'Adreno (TM) 750',
  };
  const cap = backendPolicy.gpuCapability(GPU_INFO);
  const spec = getModelSpec('qwen2.5-3b-instruct');
  const layers = backendPolicy.modelLayerCount(spec);

  it('混合模式默认给 GPU 一半层，且始终保留至少一层给 CPU', () => {
    for (const gpuLayers of [-1, 0, 1, 8, 99, NaN]) {
      const n = backendPolicy.computeGpuLayers('hybrid', spec, { gpuLayers }, cap);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThan(layers);
    }
  });

  it('GPU 模式允许 -1（全部层），且不会超过模型层数', () => {
    expect(backendPolicy.computeGpuLayers('gpu', spec, { gpuLayers: -1 }, cap)).toBe(-1);
    expect(backendPolicy.computeGpuLayers('gpu', spec, { gpuLayers: 99 }, cap)).toBe(layers);
  });

  it('CPU 模式或 GPU 不可用时 nGpuLayers 必须为 0', () => {
    expect(backendPolicy.computeGpuLayers('cpu', spec, { gpuLayers: -1 }, cap)).toBe(0);
    const noGpu = backendPolicy.gpuCapability({ vulkanCompiled: true, gpuDeviceFound: false });
    expect(backendPolicy.computeGpuLayers('hybrid', spec, { gpuLayers: 8 }, noGpu)).toBe(0);
  });

  it('混合模式在无 GPU 设备时解析为 CPU 计划，不会把非法层数传给 native', () => {
    modelSettings.saveModelRuntimeSettings(spec.id, { backendMode: 'hybrid' });
    const plan = modelSettings.resolveLoadPlan(spec.id, {}, 0);
    expect(plan.backendMode).toBe('cpu');
    expect(plan.nGpuLayers).toBe(0);
    expect(plan.decision.degraded).toBe(true);
  });
});

describe('R11.2.1 模型中心防重复加载', () => {
  const source = readFileSync(join(SRC_ROOT, 'ui/modelCenter.js'), 'utf8');

  it('性能测试与“应用并加载”共用忙标记，且先停止生成', () => {
    expect(source.includes('modelOpBusy')).toBe(true);
    expect(source.includes('stopLocalGeneration')).toBe(true);
    expect(source.includes('settleBeforeModelOp')).toBe(true);
  });

  it('同模型同配置已加载时跳过重复卸载/加载', () => {
    expect(source.includes('isSameRuntime')).toBe(true);
    expect(source.includes('已按当前配置加载，无需重复加载')).toBe(true);
  });
});
