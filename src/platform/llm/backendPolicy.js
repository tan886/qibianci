/**
 * 推理后端选择策略（纯函数，可单测）。
 *
 * 关键原则：
 * - 自动模式不是“永远用 GPU”，而是“稳定优先，有实测数据再用更快的配置”；
 * - 只有 ggml 运行时真的枚举到 GPU 设备，GPU 才算可用；
 * - 没有真机性能记录时，必须把结论标记为“未验证”，不能伪造加速效果。
 */

export const BACKEND_MODES = [
  {
    id: 'cpu',
    name: 'CPU',
    short: 'CPU',
    desc: '全部计算由 CPU 执行，保留 NEON / ARM_FMA 优化。最稳定，也是 GPU 失败时的回退方案。',
  },
  {
    id: 'gpu',
    name: 'GPU/Vulkan',
    short: 'GPU',
    desc: '把模型支持的层卸载到 Vulkan GPU。需要设备真实枚举到 GPU，且驱动兼容。',
  },
  {
    id: 'auto',
    name: '自动',
    short: '自动',
    desc: '根据 Vulkan 可用性、设备内存、模型规模和该模型的历史性能选择配置。稳定优先。',
  },
  {
    id: 'hybrid',
    name: 'CPU+GPU 混合',
    short: '混合',
    desc: '一部分层交给 GPU，其余层由 CPU 执行。llama.cpp 通过层划分实现，不保证比纯 CPU/纯 GPU 快。',
  },
];

export const MODE_LABELS = BACKEND_MODES.reduce((acc, m) => {
  acc[m.id] = m.name;
  return acc;
}, {});

export function normalizeMode(mode) {
  return BACKEND_MODES.some((m) => m.id === mode) ? mode : 'auto';
}

/** 解析原生后端信息，返回 GPU 是否真实可用及不可用原因。 */
export function gpuCapability(backendInfo) {
  const info = backendInfo || {};
  const compiled = !!info.vulkanCompiled;
  const deviceFound = !!info.gpuDeviceFound;
  const offload = info.gpuOffloadSupported !== false;
  const apiVersion = String(info.vulkanApiVersion || '');
  let reason = '';
  if (!compiled) reason = '当前安装包没有编译 Vulkan 后端';
  else if (!deviceFound) reason = 'Vulkan 已编译，但运行时没有枚举到 GPU 设备';
  else if (!offload) reason = '当前 llama.cpp 构建不支持 GPU offload';
  return {
    compiled,
    deviceFound,
    offload,
    apiVersion,
    available: compiled && deviceFound && offload,
    device: info.gpuDevice || '',
    deviceDescription: info.gpuDeviceDescription || '',
    reason,
  };
}

export function modelLayerCount(spec) {
  const n = Number(spec?.nLayers);
  return Number.isFinite(n) && n > 0 ? n : 28;
}

function clampLayers(value, layers, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n < 0) return -1;
  return Math.max(1, Math.min(layers, Math.round(n)));
}

/**
 * 计算某模式实际要传给 native 的 nGpuLayers。
 * -1 表示全部层（llama.cpp 原生语义）。
 */
export function computeGpuLayers(mode, spec, settings, cap) {
  const layers = modelLayerCount(spec);
  if (!cap?.available || mode === 'cpu') return 0;
  if (mode === 'gpu') {
    return clampLayers(settings?.gpuLayers, layers, -1);
  }
  if (mode === 'hybrid') {
    // 混合模式必须真正留下至少一层给 CPU，否则和纯 GPU 没有区别。
    const maxHybrid = Math.max(1, layers - 1);
    const requested = Number(settings?.gpuLayers);
    if (Number.isFinite(requested) && requested > 0) {
      return Math.max(1, Math.min(maxHybrid, Math.round(requested)));
    }
    return Math.max(1, Math.min(maxHybrid, Math.round(layers * 0.5)));
  }
  return 0;
}

function estimateNeedGb(spec, contextSize) {
  const sizeGb = (Number(spec?.totalSize) || 0) / 1e9;
  const ctxRatio = Math.max(0.25, Math.min(4, (Number(contextSize) || 2048) / 2048));
  // 权重 + KV Cache + 运行时缓冲的保守估算，仅用于自动模式决策，不作为内存门槛。
  return sizeGb * 1.15 + Math.max(0.25, sizeGb * 0.12) * ctxRatio;
}

/**
 * 自动模式决策。
 * perf: { cpu?: {ok,tps}, gpu?: {ok,tps}, hybrid?: {ok,tps} }
 */
export function decideBackend({ requestedMode, spec, settings, backendInfo, availMem, perf }) {
  const requested = normalizeMode(requestedMode);
  const cap = gpuCapability(backendInfo);
  const layers = modelLayerCount(spec);
  const sizeGb = (Number(spec?.totalSize) || 0) / 1e9;
  const availGb = Number(availMem) > 0 ? Number(availMem) / 1e9 : 0;
  const records = perf || {};

  const base = {
    requestedMode: requested,
    gpuAvailable: cap.available,
    gpuReason: cap.reason,
    gpuDevice: cap.device,
  };

  if (requested === 'cpu') {
    return { ...base, mode: 'cpu', gpuLayers: 0, reason: '手动选择 CPU' };
  }

  if (requested === 'gpu') {
    if (!cap.available) {
      return {
        ...base,
        mode: 'cpu',
        gpuLayers: 0,
        degraded: true,
        reason: `GPU 不可用：${cap.reason}，已回退 CPU`,
      };
    }
    return {
      ...base,
      mode: 'gpu',
      gpuLayers: computeGpuLayers('gpu', spec, settings, cap),
      reason: '手动选择 GPU/Vulkan',
    };
  }

  if (requested === 'hybrid') {
    if (!cap.available) {
      return {
        ...base,
        mode: 'cpu',
        gpuLayers: 0,
        degraded: true,
        reason: `GPU 不可用：${cap.reason}，无法进行 CPU+GPU 混合，已回退 CPU`,
      };
    }
    return {
      ...base,
      mode: 'hybrid',
      gpuLayers: computeGpuLayers('hybrid', spec, settings, cap),
      reason: '手动选择 CPU+GPU 混合',
    };
  }

  // ---------------- 自动 ----------------
  if (!cap.available) {
    return {
      ...base,
      mode: 'cpu',
      gpuLayers: 0,
      reason: `未检测到可用的 Vulkan GPU：${cap.reason}`,
    };
  }

  const failed = records.gpu && records.gpu.ok === false;
  if (failed) {
    return {
      ...base,
      mode: 'cpu',
      gpuLayers: 0,
      reason: '该模型上次 GPU 运行失败，自动模式优先稳定，已选择 CPU',
    };
  }

  const needGb = estimateNeedGb(spec, settings?.contextSize);
  if (sizeGb >= 3.5 || (availGb > 0 && needGb > availGb * 0.78)) {
    return {
      ...base,
      mode: 'cpu',
      gpuLayers: 0,
      reason: `显存/内存余量不足（估算需要 ${needGb.toFixed(1)} GB，可用 ${availGb ? availGb.toFixed(1) : '未知'} GB），自动选择 CPU`,
    };
  }

  // 有真机对比数据时，按生成速度选更快的配置。
  const cpuTps = Number(records.cpu?.tps) || 0;
  const gpuTps = Number(records.gpu?.tps) || 0;
  if (records.gpu?.ok && gpuTps > 0) {
    if (cpuTps > 0 && gpuTps <= cpuTps * 1.05) {
      return {
        ...base,
        mode: 'cpu',
        gpuLayers: 0,
        reason: `实测 GPU ${gpuTps.toFixed(1)} tok/s 未明显快于 CPU ${cpuTps.toFixed(1)} tok/s，选择 CPU`,
      };
    }
    return {
      ...base,
      mode: 'gpu',
      gpuLayers: computeGpuLayers('gpu', spec, settings, cap),
      reason: `实测 GPU ${gpuTps.toFixed(1)} tok/s 优于 CPU，选择 GPU`,
    };
  }

  // 没有实测记录：小模型完整卸载风险低；3B 先混合以控制内存；7B 已在上方回退 CPU。
  if (sizeGb <= 1.2) {
    return {
      ...base,
      mode: 'gpu',
      gpuLayers: -1,
      unverified: true,
      reason: '小模型可完整放入 GPU 缓冲区（尚未真机验证性能）',
    };
  }
  if (sizeGb <= 2.6 && availGb > 0 && availGb >= 5.0) {
    return {
      ...base,
      mode: 'gpu',
      gpuLayers: -1,
      unverified: true,
      reason: `内存余量足够，3B 尝试完整 GPU（尚未真机验证，可随时切回 CPU）`,
    };
  }
  return {
    ...base,
    mode: 'hybrid',
    gpuLayers: Math.max(1, Math.min(layers - 1, Math.round(layers * 0.5))),
    unverified: true,
    reason: '内存余量有限，自动选择 CPU+GPU 各执行一半层（尚未真机验证）',
  };
}
