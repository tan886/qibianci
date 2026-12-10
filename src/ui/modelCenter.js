import {
  listModels,
  getModelStorage,
  downloadModel,
  pauseModelDownload,
  cancelModelDownload,
  deleteModel,
  importModelFile,
  verifyModel,
  addModelListeners,
} from '../platform/llm/modelManager.js';
import {
  getLlmStatus,
  getLlmBackendInfo,
  unloadLocalModel,
  switchLocalModel,
  generateWithLocalModel,
  stopLocalGeneration,
  createRequestId,
} from '../platform/llm/localLlm.js';
import {
  getModelRuntimeSettings,
  saveModelRuntimeSettings,
  resetModelRuntimeSettings,
  resolveLoadPlan,
  recordModelPerf,
  setLastGoodConfig,
  BACKEND_MODES,
} from '../data/modelSettings.js';
import { gpuCapability, MODE_LABELS } from '../platform/llm/backendPolicy.js';
import { getSettings, saveSettings } from '../data/settings.js';
import { modelTitle, setModelAlias } from '../data/modelAliases.js';
import {
  formatBytes,
  formatSpeed,
  formatEta,
  verificationLabel,
  downloadStateLabel,
  memoryAdvice,
  DEFAULT_MODEL_ID,
} from '../core/modelCatalog.js';
import { esc, toast, confirmDialog } from './dom.js';

function stateBadge(m) {
  if (m.loaded) return { text: '使用中', cls: 'ok' };
  if (m.downloadState && ['DOWNLOADING', 'WAITING', 'VERIFYING'].includes(m.downloadState)) {
    return { text: downloadStateLabel(m.downloadState), cls: 'busy' };
  }
  if (m.downloadState === 'PAUSED') return { text: '已暂停', cls: 'warn' };
  if (m.downloadState === 'FAILED') return { text: '下载失败', cls: 'bad' };
  if (m.inUse) return { text: m.stateLabel || '模型忙', cls: 'busy' };
  if (m.installed) return { text: '已安装', cls: 'ok' };
  if (m.partBytes > 0) return { text: '有未完成下载', cls: 'warn' };
  return { text: '未安装', cls: 'muted' };
}

function actionButtons(m, currentModelId) {
  const buttons = [];
  const busy = m.inUse || ['DOWNLOADING', 'WAITING', 'VERIFYING'].includes(m.downloadState);
  if (m.installed) {
    if (m.loaded) {
      buttons.push('<button class="mini-chip" type="button" data-act="unload">卸载</button>');
    } else {
      buttons.push(`<button class="mini-chip" type="button" data-act="load" ${m.state && m.state !== 'IDLE' && m.state !== 'READY' ? 'disabled' : ''}>加载/切换</button>`);
    }
    if (currentModelId !== m.modelId) {
      buttons.push('<button class="mini-chip" type="button" data-act="use">设为当前</button>');
    } else {
      buttons.push('<span class="mini-chip ghost">当前模型</span>');
    }
    buttons.push('<button class="mini-chip" type="button" data-act="verify">重新校验</button>');
    buttons.push('<button class="mini-chip" type="button" data-act="rename">重命名</button>');
    buttons.push(`<button class="mini-chip danger" type="button" data-act="delete" ${busy ? 'disabled' : ''}>删除</button>`);
  } else if (['DOWNLOADING', 'WAITING'].includes(m.downloadState)) {
    buttons.push('<button class="mini-chip" type="button" data-act="pause">暂停</button>');
    buttons.push('<button class="mini-chip danger" type="button" data-act="cancel">取消</button>');
  } else if (m.downloadState === 'PAUSED') {
    buttons.push('<button class="mini-chip" type="button" data-act="resume">继续下载</button>');
    buttons.push('<button class="mini-chip danger" type="button" data-act="cancel">取消</button>');
  } else {
    buttons.push('<button class="mini-chip" type="button" data-act="download">下载</button>');
    if (!m.split) {
      buttons.push('<button class="mini-chip" type="button" data-act="import">从文件导入</button>');
    }
    if (m.partBytes > 0) {
      buttons.push('<button class="mini-chip danger" type="button" data-act="cancel">取消下载</button>');
    }
  }
  return buttons.join('');
}

function advancedHtml(m) {
  const s = getModelRuntimeSettings(m.modelId);
  const layers = Math.max(1, Number(m.nLayers) || 28);
  return `
    <details class="model-advanced">
      <summary>运行参数（仅对此模型生效）</summary>
      <div class="model-params">
        <label>上下文长度<input type="number" min="512" max="${Math.min(8192, m.contextLength || 8192)}" step="256" data-param="contextSize" value="${s.contextSize}" /></label>
        <label>CPU 线程<input type="number" min="1" max="8" step="1" data-param="threads" value="${s.threads}" /></label>
        <label>最大输出 Token<input type="number" min="64" max="1024" step="32" data-param="maxTokens" value="${s.maxTokens}" /></label>
        <label>Batch Size<input type="number" min="128" max="1024" step="64" data-param="batchSize" value="${s.batchSize}" /></label>
        <label>GPU offload 层数（-1=全部，0=不卸载，最大 ${layers}）<input type="number" min="-1" max="${layers}" step="1" data-param="gpuLayers" value="${s.gpuLayers}" /></label>
        <label>Temperature<input type="number" min="0" max="2" step="0.05" data-param="temperature" value="${s.temperature}" /></label>
        <label>Top P<input type="number" min="0.1" max="1" step="0.05" data-param="topP" value="${s.topP}" /></label>
        <label>Top K<input type="number" min="1" max="100" step="1" data-param="topK" value="${s.topK}" /></label>
        <label>重复惩罚<input type="number" min="1" max="2" step="0.05" data-param="repeatPenalty" value="${s.repeatPenalty}" /></label>
      </div>
      <div class="model-param-actions">
        <button class="mini-chip" type="button" data-act="save-params">保存参数</button>
        <button class="mini-chip" type="button" data-act="reset-params">恢复推荐值</button>
      </div>
      <div class="muted model-recommend">推荐：上下文 ${m.recommended?.contextSize || 2048} · 线程 ${m.recommended?.threads || 4} · 最大输出 ${m.recommended?.maxTokens || 512} · ${esc(memoryAdvice(m))}</div>
    </details>
  `;
}

function cardHtml(m, currentModelId) {
  const badge = stateBadge(m);
  const v = verificationLabel(m.verificationLevel);
  const percent = Math.max(0, Math.min(100, Number(m.percent) || 0));
  const downloading = ['DOWNLOADING', 'WAITING', 'VERIFYING', 'PAUSED', 'FAILED'].includes(m.downloadState)
    || m.partBytes > 0;
  const line = m.downloadState === 'VERIFYING'
    ? `正在校验 SHA-256 ${percent}%`
    : `${formatBytes(m.downloadedBytes || 0)} / ${formatBytes(m.totalSize)} · ${percent}%`;
  const extra = m.downloadState === 'DOWNLOADING'
    ? ` · ${formatSpeed(m.downloadSpeedBps)} · ${formatEta(m.downloadEtaMs)}`
    : '';
  return `
    <div class="card model-card" data-model-card="${esc(m.modelId)}">
      <div class="model-card-head">
        <div>
          <div class="model-title">${esc(modelTitle({ ...m, id: m.modelId }))} <span class="model-badge">${esc(m.params || '')} · ${esc(m.quantization || '')}</span></div>
          <div class="model-sub">${esc(m.name)} · ${formatBytes(m.totalSize)} · ${m.fileCount || 1} 个文件${m.legacy ? ' · R10 兼容包' : ''}</div>
        </div>
        <span class="model-state ${badge.cls}">${esc(badge.text)}</span>
      </div>
      <div class="model-desc">${esc(m.description || '')}</div>
      <div class="model-tags">${(m.useCases || []).map((u) => `<span>${esc(u)}</span>`).join('')}</div>
      <div class="model-verify ${v.tone}">
        <b>${esc(v.text)}</b>
        <small>${esc(v.detail)}</small>
      </div>
      ${m.downloadError ? `<div class="model-error">${esc(m.downloadError)}</div>` : ''}
      <div class="model-download" data-download-block ${downloading ? '' : 'hidden'}>
        <div class="model-progress-track"><div class="model-progress-fill" data-fill style="width:${percent}%"></div></div>
        <div class="muted" data-download-line>${esc(line + extra)}</div>
      </div>
      <div class="model-actions">
        ${actionButtons(m, currentModelId)}
      </div>
      ${advancedHtml(m)}
      <div class="model-foot">
        来源 ${esc(m.repo || '—')} @ ${esc(String(m.revision || '').slice(0, 10))}
        ${m.split ? ' · 分两段文件，加载第一段即可自动读取第二段' : ''}
      </div>
    </div>
  `;
}

function modeButtonHtml(mode, selected, cap, settings) {
  const enabled = mode.id !== 'gpu' && mode.id !== 'hybrid' ? true : cap.available;
  const title = enabled ? mode.desc : `${mode.desc}（当前不可用：${cap.reason}）`;
  const perf = settings?.perf?.[mode.id];
  const verified = perf ? (perf.ok ? '已实测' : '实测失败') : '未验证';
  return `
    <button class="backend-mode ${selected ? 'active' : ''} ${enabled ? '' : 'disabled'}"
            type="button" data-mode="${mode.id}" title="${esc(title)}" ${enabled ? '' : 'disabled'}>
      <b>${esc(mode.name)}</b>
      <small>${enabled ? verified : '不可用'}</small>
    </button>
  `;
}

function deviceListHtml(info) {
  const devices = Array.isArray(info?.devices) ? info.devices : [];
  if (!devices.length) return '<div class="muted">未枚举到任何 ggml 后端设备</div>';
  return `
    <div class="backend-devices">
      ${devices.map((d) => `
        <div class="backend-device">
          <b>${esc(d.name || '未命名设备')}</b>
          <small>${esc(d.type || '')} · ${esc(d.backend || '')}${d.description ? ` · ${esc(d.description)}` : ''}</small>
          <small>内存 ${formatBytes(d.memoryFree)} / ${formatBytes(d.memoryTotal)}</small>
        </div>
      `).join('')}
    </div>
  `;
}

export async function renderModelCenter(app) {
  if (!app || app.getRoute() !== 'models') return;
  const [list, storage, llm, backend, settings] = await Promise.all([
    listModels(),
    getModelStorage(),
    getLlmStatus(),
    getLlmBackendInfo(),
    getSettings(),
  ]);
  const currentModelId = settings.aiModelId || DEFAULT_MODEL_ID;
  const models = list.models || [];
  const cap = gpuCapability(backend?.backendInfo);
  const loadedName = models.find((m) => m.loaded)?.shortName || '';
  const selectedModelId = currentModelId;
  const selectedSpec = models.find((m) => m.modelId === selectedModelId);
  const runtime = getModelRuntimeSettings(selectedModelId);
  const lastPerf = runtime.perf?.[runtime.backendMode] || null;
  const llmInfo = backend?.backendInfo || {};

  app.root.innerHTML = `
    <div class="page model-center-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">AI 模型中心</div>
        <div class="topbar-spacer"></div>
      </header>

      <div class="model-summary card">
        <div class="model-summary-row">
          <div>
            <b>${loadedName ? `当前已加载：${esc(loadedName)}` : '当前没有已加载模型'}</b>
            <small>${esc(list.stateLabel || '空闲')} · 可用空间 ${formatBytes(storage.freeBytes)}</small>
          </div>
          <span class="mini-chip ${cap.available ? 'ok' : ''}">${cap.available ? 'Vulkan GPU 可用' : (llmInfo.vulkanCompiled ? 'Vulkan 已编译 / 无设备' : 'CPU 构建')}</span>
        </div>
        <div class="muted">同一时间只驻留一个模型。切换模型会在当前进程内停止生成、释放旧模型并加载新模型，不需要退出 APP。</div>
        <div class="model-summary-actions">
          <button class="mini-chip" type="button" data-action="perf">历史性能统计</button>
          <button class="mini-chip" type="button" data-action="ai">打开 AI 助手</button>
        </div>
      </div>

      ${list.supported ? '' : '<div class="key-warn">浏览器只显示界面；下载、导入、加载需要 Android APK。</div>'}

      <div class="settings-title">推理后端（每个模型独立保存）</div>
      <div class="card model-gpu-card">
        <div class="model-summary-row">
          <div>
            <b>${esc(selectedSpec?.shortName || '未选择模型')} 的后端配置</b>
            <small>当前实际后端：${esc(llm.backend || '未知')} · 状态 ${esc(llm.stateLabel || llm.state || '')}</small>
          </div>
          <select class="mini-select" data-gpu-model>
            ${models.filter((m) => m.installed).map((m) => `<option value="${esc(m.modelId)}" ${m.modelId === selectedModelId ? 'selected' : ''}>${esc(m.shortName)}</option>`).join('')}
          </select>
        </div>

        <div class="backend-modes">
          ${BACKEND_MODES.map((mode) => modeButtonHtml(mode, runtime.backendMode === mode.id, cap, runtime)).join('')}
        </div>
        <div class="muted backend-mode-desc">${esc(BACKEND_MODES.find((m) => m.id === runtime.backendMode)?.desc || '')}</div>

        <div class="backend-status-grid">
          <div><span>推理模式</span><b>${esc(MODE_LABELS[runtime.backendMode] || runtime.backendMode)}</b></div>
          <div><span>实际后端</span><b>${esc(llm.backend || '未知')}</b></div>
          <div><span>GPU 设备</span><b>${esc(llmInfo.gpuDevice || llm.gpuDevice || (cap.available ? '未命名' : '未检测到'))}</b></div>
          <div><span>Vulkan API</span><b>${esc(llmInfo.vulkanApiVersion || '—')}</b></div>
          <div><span>GPU offload 层数</span><b>${llm.gpuLayersEffective ? `${llm.gpuLayersEffective} / ${llm.modelLayers || selectedSpec?.nLayers || '—'}` : (llm.state === 'READY' || llm.loaded ? '0（CPU）' : '未加载')}</b></div>
          <div><span>CPU 线程</span><b>${llm.threads || runtime.threads}</b></div>
          <div><span>当前模型</span><b>${esc(selectedSpec?.name || '—')}</b></div>
          <div><span>首 Token / 速度</span><b>${lastPerf ? `${lastPerf.firstTokenMs ? `${lastPerf.firstTokenMs} ms` : '—'} · ${lastPerf.tps ? `${lastPerf.tps.toFixed(1)} tok/s` : '—'}` : '尚无实测'}</b></div>
        </div>

        ${!cap.available ? `<div class="key-warn">GPU 模式不可用原因：${esc(cap.reason || '未检测到 Vulkan GPU')}</div>` : ''}
        ${selectedSpec?.params === '7B' ? `<div class="key-warn">7B 模型文件约 ${formatBytes(selectedSpec.totalSize)}，加载后还需要 KV Cache 与推理缓冲。若系统可用内存不足，请把上下文降到 1024/512、选择 CPU 模式，或改用 3B 模型；不会为了“显示已加载”而绕过内存检查。</div>` : ''}
        ${llm.gpuFallback ? `<div class="key-warn">本次加载发生了真实回退：${esc(llm.gpuFallbackReason || llmInfo.gpuFallbackReason || 'GPU 初始化失败，已回退 CPU')}</div>` : ''}
        ${lastPerf && lastPerf.ok === false ? `<div class="key-warn">该模式上次实测失败：${esc(lastPerf.error || '未知原因')}</div>` : ''}

        <div class="model-summary-actions">
          <button class="mini-chip" type="button" data-action="detect">重新检测 GPU</button>
          <button class="mini-chip" type="button" data-action="gpu-test" ${selectedSpec?.installed ? '' : 'disabled'}>真机性能测试（当前模式）</button>
          <button class="mini-chip" type="button" data-action="apply-load" ${selectedSpec?.installed ? '' : 'disabled'}>应用并加载</button>
          <button class="mini-chip" type="button" data-action="diagnostics">诊断当前模型</button>
          <button class="mini-chip" type="button" data-action="reset-gpu">恢复默认配置</button>
        </div>

        <div class="backend-devices-wrap">
          <div class="muted">ggml 运行时设备枚举：</div>
          ${deviceListHtml(llmInfo)}
        </div>
        <div class="muted mono">${esc(llm.systemInfo || '未获取到原生信息')}</div>
        <div class="muted">只有真的完成一次 GPU 推理并记录 tok/s，才能认为 Vulkan 加速在当前设备生效。编译成功、库加载成功都不等于 GPU 加速成功。</div>
      </div>

      <div class="settings-title">模型列表</div>
      <div class="model-list">
        ${models.map((m) => cardHtml(m, currentModelId)).join('') || '<div class="muted">模型清单为空</div>'}
      </div>

      <div class="settings-title">存储</div>
      <div class="card settings-card">
        <div class="model-summary-row">
          <div><b>可用 ${formatBytes(storage.freeBytes)}</b><small>模型只保存在应用私有目录，不进入学习数据备份</small></div>
        </div>
        <button class="mini-chip" type="button" data-action="refresh">刷新状态</button>
      </div>
    </div>
  `;

  app.root.querySelector('[data-action="back"]')?.addEventListener('click', () => app.navigate('settings'));
  app.root.querySelector('[data-action="refresh"]')?.addEventListener('click', () => app.refresh());
  app.root.querySelector('[data-action="perf"]')?.addEventListener('click', () => app.navigate('ai-performance'));
  app.root.querySelector('[data-action="ai"]')?.addEventListener('click', async () => {
    const { openAiAssistant } = await import('./aiAssistant.js');
    openAiAssistant(app, app.aiContext || null);
  });

  // ---------------- 后端设置交互 ----------------
  app.root.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.mode;
      saveModelRuntimeSettings(selectedModelId, { backendMode: mode });
      toast(`已为 ${selectedSpec?.shortName || selectedModelId} 选择 ${MODE_LABELS[mode] || mode}`);
      app.refresh();
    });
  });
  app.root.querySelector('[data-gpu-model]')?.addEventListener('change', async (event) => {
    await saveSettings({ aiModelId: event.target.value });
    app.refresh();
  });

  // 同一时刻只允许一个“加载/切换/性能测试”操作，避免重复点击造成重复加载。
  let modelOpBusy = false;

  /** 等待原生状态收敛；生成/停止中不允许直接叠加新的加载任务。 */
  const waitForLlmReady = async (timeoutMs = 8000) => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const st = await getLlmStatus().catch(() => null);
      if (!st || st.state === 'READY' || st.state === 'IDLE' || st.state === 'FAILED') return st;
      if (Date.now() >= deadline) return st;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  };

  /** 先停止正在进行的生成并等待其退出，再发起模型操作。 */
  const settleBeforeModelOp = async () => {
    const st = await waitForLlmReady(600);
    if (st?.state === 'GENERATING' || st?.state === 'STOPPING') {
      await stopLocalGeneration().catch(() => {});
      return waitForLlmReady(8000);
    }
    return st;
  };

  /** 当前已加载的模型/后端/层数与目标一致时，不需要重复卸载再加载。 */
  const isSameRuntime = (st, mode, gpuLayers) => {
    if (!st?.loaded || st.state !== 'READY') return false;
    if (st.modelId !== selectedModelId) return false;
    if (String(st.backendMode || '') !== String(mode)) return false;
    const effective = Number(st.gpuLayersEffective || 0);
    const target = Number(gpuLayers) < 0 ? effective : Number(gpuLayers);
    return effective === target;
  };

  const setModelActionsDisabled = (disabled) => {
    app.root.querySelectorAll('[data-action="gpu-test"],[data-action="apply-load"],[data-action="detect"]')
      .forEach((btn) => { btn.disabled = disabled; });
  };

  const applyAndLoad = async () => {
    if (!selectedSpec?.installed) {
      toast('该模型尚未安装');
      return;
    }
    const plan = resolveLoadPlan(selectedModelId, backend?.backendInfo, backend?.memory?.availMem);
    if (plan.decision?.degraded) toast(plan.decision.reason || 'GPU 不可用，已回退 CPU');
    // 先停止并等待旧生成退出，避免“生成线程还在跑就卸载模型”。
    const before = await settleBeforeModelOp();
    if (before?.state === 'GENERATING' || before?.state === 'STOPPING') {
      toast('当前生成任务尚未停止，请稍后再试');
      return;
    }
    if (isSameRuntime(before, plan.backendMode, plan.nGpuLayers)) {
      toast(`${selectedSpec.shortName} 已按当前配置加载，无需重复加载`);
      return;
    }
    toast(`正在切换并加载 ${selectedSpec.shortName}…`);
    const res = await switchLocalModel({
      modelId: selectedModelId,
      nCtx: plan.nCtx,
      nThreads: plan.nThreads,
      nGpuLayers: plan.nGpuLayers,
      nBatch: plan.nBatch,
      backendMode: plan.backendMode,
      onProgress: (event) => {
        const card = app.root.querySelector(`[data-model-card="${selectedModelId}"] [data-download-line]`);
        const block = app.root.querySelector(`[data-model-card="${selectedModelId}"] [data-download-block]`);
        if (block) block.hidden = false;
        if (!card) return;
        if (event.stage === 'stopping') card.textContent = '正在停止生成并释放旧模型…';
        else if (event.stage === 'unloaded') card.textContent = '旧模型已释放，正在校验新模型…';
        else if (event.stage === 'verifying') card.textContent = `正在校验 SHA-256 ${event.percent || 0}%`;
        else if (event.stage === 'initializing-backend') card.textContent = '正在初始化推理后端…';
        else if (event.stage === 'loading') card.textContent = '正在加载模型…';
      },
    });
    if (!res.ok) {
      toast(res.message || '模型加载失败');
      app.refresh();
      return;
    }
    await saveSettings({ aiModelId: selectedModelId });
    const st = res.status || {};
    if (st.gpuFallback) {
      recordModelPerf(selectedModelId, plan.requestedMode === 'auto' ? 'gpu' : plan.backendMode, {
        ok: false, loadMs: st.loadMs || 0, error: st.gpuFallbackReason || 'Vulkan 初始化失败',
      });
      toast(`已回退 CPU：${st.gpuFallbackReason || 'Vulkan 初始化失败'}`);
    } else {
      toast(`已加载 ${selectedSpec.shortName} · ${st.backend || ''}`);
    }
    app.refresh();
  };

  app.root.querySelector('[data-action="apply-load"]')?.addEventListener('click', async (event) => {
    if (modelOpBusy) {
      toast('已有模型操作进行中，请稍候');
      return;
    }
    modelOpBusy = true;
    event.target.disabled = true;
    setModelActionsDisabled(true);
    try {
      await applyAndLoad();
    } catch (err) {
      toast(err?.message || '操作失败');
      app.refresh();
    } finally {
      modelOpBusy = false;
      setModelActionsDisabled(false);
      event.target.disabled = false;
    }
  });

  app.root.querySelector('[data-action="diagnostics"]')?.addEventListener('click', () => app.navigate('diagnostics'));

  app.root.querySelector('[data-action="detect"]')?.addEventListener('click', async (event) => {
    event.target.disabled = true;
    try {
      const res = await getLlmBackendInfo();
      const info = res?.backendInfo || {};
      const c = gpuCapability(info);
      toast(c.available
        ? `检测到 GPU：${c.device || '未命名'} · Vulkan ${c.apiVersion || '未知'}`
        : `GPU 不可用：${c.reason}`);
      app.refresh();
    } finally {
      event.target.disabled = false;
    }
  });

  app.root.querySelector('[data-action="gpu-test"]')?.addEventListener('click', async (event) => {
    if (modelOpBusy) {
      toast('已有模型操作进行中，请稍候');
      return;
    }
    if (!selectedSpec?.installed) {
      toast('该模型尚未安装');
      return;
    }
    modelOpBusy = true;
    event.target.disabled = true;
    setModelActionsDisabled(true);
    const requestedMode = runtime.backendMode;
    let t0 = Date.now();
    try {
      toast(`开始 ${MODE_LABELS[requestedMode] || requestedMode} 真机测试：先加载，再生成固定测试句…`);
      const plan = resolveLoadPlan(selectedModelId, backend?.backendInfo, backend?.memory?.availMem);
      // 若上一次生成还在跑，先停止并等它退出，避免加载与生成争抢同一个 native 模型。
      const before = await settleBeforeModelOp();
      if (before?.state === 'GENERATING' || before?.state === 'STOPPING') {
        toast('当前生成任务尚未停止，请稍后再试');
        return;
      }
      t0 = Date.now();
      let load;
      if (isSameRuntime(before, plan.backendMode, plan.nGpuLayers)) {
        // 已按同一配置加载：直接复用，绝不重复卸载/加载。
        load = { ok: true, status: before };
      } else {
        load = await switchLocalModel({
          modelId: selectedModelId,
          nCtx: plan.nCtx,
          nThreads: plan.nThreads,
          nGpuLayers: plan.nGpuLayers,
          nBatch: plan.nBatch,
          backendMode: plan.backendMode,
        });
      }
      if (!load.ok) {
        recordModelPerf(selectedModelId, requestedMode, {
          ok: false, loadMs: Date.now() - t0, error: load.message || '加载失败',
        });
        toast(load.message || '测试加载失败');
        return;
      }
      const degraded = !!plan.decision?.degraded;
      const gen = await generateWithLocalModel({
        prompt: '请用一句简短中文解释英语单词 apple 的意思。',
        modelId: selectedModelId,
        maxTokens: 48,
        temperature: 0.2,
        topP: 0.9,
        topK: 40,
        repeatPenalty: 1.05,
        requestId: createRequestId('perf'),
        firstTokenTimeoutMs: 120000,
        idleTimeoutMs: 120000,
      });
      const st = gen.stats || {};
      recordModelPerf(selectedModelId, requestedMode, {
        ok: gen.ok && !!gen.text && !degraded,
        loadMs: load.status?.loadMs || (Date.now() - t0),
        firstTokenMs: st.firstTokenMs || -1,
        prefillMs: st.prefillMs || 0,
        evalMs: st.evalMs || 0,
        promptTokens: st.promptTokens || 0,
        tokens: st.tokens || 0,
        tps: st.decodeTokensPerSecond || st.tokensPerSecond || 0,
        promptTps: st.promptTokensPerSecond || 0,
        backend: st.backend || load.status?.backend || '',
        gpuLayers: st.gpuLayers || load.status?.gpuLayersEffective || 0,
        error: degraded ? (plan.decision?.reason || 'GPU 不可用，已回退 CPU')
          : (gen.ok ? '' : (gen.message || '生成失败')),
      });
      if (gen.ok && gen.text) {
        setLastGoodConfig(selectedModelId, {
          mode: plan.backendMode,
          gpuLayers: st.gpuLayers || load.status?.gpuLayersEffective || 0,
          threads: plan.nThreads,
          contextSize: plan.nCtx,
        });
        const speed = st.decodeTokensPerSecond ? `${st.decodeTokensPerSecond.toFixed(1)} tok/s` : '已记录';
        const first = st.firstTokenMs > 0 ? `${st.firstTokenMs} ms` : '未知';
        toast(degraded
          ? `已回退 CPU 完成测试：${speed}，首 Token ${first}`
          : `测试完成：${speed}，首 Token ${first}`);
      } else {
        toast(`测试失败：${gen.message || '模型没有返回内容'}`);
      }
      app.refresh();
    } catch (err) {
      recordModelPerf(selectedModelId, requestedMode, {
        ok: false, loadMs: Date.now() - t0, error: err?.message || '测试异常',
      });
      toast(err?.message || '测试失败');
      app.refresh();
    } finally {
      modelOpBusy = false;
      setModelActionsDisabled(false);
      event.target.disabled = false;
    }
  });

  app.root.querySelector('[data-action="reset-gpu"]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '恢复默认配置？',
      message: '只重置当前模型的推理参数与后端选择，不影响模型文件和学习数据。',
      confirmText: '恢复默认',
    });
    if (!ok) return;
    resetModelRuntimeSettings(selectedModelId);
    toast('已恢复该模型的默认配置');
    app.refresh();
  });

  // ---------------- 模型列表交互（保留原有下载/导入/校验/删除） ----------------
  let listener = null;
  let refreshTimer = 0;
  const scheduleRefresh = () => {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      if (app.getRoute() === 'models') app.refresh();
    }, 500);
  };

  const applyProgress = (event) => {
    if (!event?.modelId) return;
    const card = app.root.querySelector(`[data-model-card="${event.modelId}"]`);
    if (!card) return;
    const fill = card.querySelector('[data-fill]');
    const line = card.querySelector('[data-download-line]');
    const block = card.querySelector('[data-download-block]');
    const total = Number(event.totalBytes) || 0;
    const done = Number(event.downloadedBytes) || 0;
    const percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
    if (block) block.hidden = false;
    if (fill) fill.style.width = `${percent}%`;
    if (line) {
      if (event.stage === 'verifying') line.textContent = `正在校验 SHA-256 ${percent}%`;
      else if (event.stage === 'importing') line.textContent = `正在导入 ${percent}%`;
      else line.textContent = `${formatBytes(done)} / ${formatBytes(total)} · ${percent}%`;
    }
  };

  listener = await addModelListeners({
    onProgress: applyProgress,
    onDone: () => { toast('模型下载完成并通过校验'); scheduleRefresh(); },
    onPaused: () => { scheduleRefresh(); },
    onError: (event) => { toast(event?.error || '模型下载失败'); scheduleRefresh(); },
    onDeleted: () => scheduleRefresh(),
  });

  const prevCleanup = app.cleanup;
  app.setCleanup?.(async () => {
    if (refreshTimer) clearTimeout(refreshTimer);
    try { await listener?.remove?.(); } catch (err) { /* ignore */ }
    await prevCleanup?.();
  });

  app.root.querySelectorAll('[data-model-card]').forEach((card) => {
    const modelId = card.dataset.modelCard;
    card.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      const model = models.find((m) => m.modelId === modelId);
      if (!model) return;
      btn.disabled = true;
      try {
        if (act === 'download') {
          const ok = await confirmDialog({
            title: `下载 ${model.shortName}？`,
            message: `约 ${formatBytes(model.totalSize)}，建议使用 Wi-Fi。下载完成后会校验 SHA-256；失败不会影响已安装模型。`,
            confirmText: '开始下载',
          });
          if (!ok) return;
          const res = await downloadModel(modelId);
          toast(res.ok ? '已加入下载队列' : (res.message || '下载启动失败'));
          scheduleRefresh();
        } else if (act === 'pause') {
          const res = await pauseModelDownload(modelId);
          toast(res.ok ? '正在暂停…' : (res.message || '暂停失败'));
          scheduleRefresh();
        } else if (act === 'resume') {
          const res = await downloadModel(modelId);
          toast(res.ok ? '已继续下载' : (res.message || '继续失败'));
          scheduleRefresh();
        } else if (act === 'cancel') {
          const ok = await confirmDialog({
            title: '取消下载？',
            message: '会删除该模型的临时文件，不影响其他模型和已安装模型。',
            confirmText: '取消下载',
            danger: true,
          });
          if (!ok) return;
          const res = await cancelModelDownload(modelId);
          toast(res.ok ? '已取消下载' : (res.message || '取消失败'));
          scheduleRefresh();
        } else if (act === 'import') {
          const res = await importModelFile(modelId);
          toast(res.ok ? '模型导入并通过校验' : (res.message || '导入失败'));
          scheduleRefresh();
        } else if (act === 'verify') {
          toast('正在校验，大文件需要一些时间…');
          const res = await verifyModel(modelId);
          toast(res.ok ? 'SHA-256 校验通过' : (res.message || '校验失败'));
          scheduleRefresh();
        } else if (act === 'load') {
          await saveSettings({ aiModelId: modelId });
          const plan = resolveLoadPlan(modelId, backend?.backendInfo, backend?.memory?.availMem);
          toast(`正在校验并加载 ${model.shortName}（${MODE_LABELS[plan.backendMode] || plan.backendMode}）…`);
          const res = await switchLocalModel({
            modelId,
            nCtx: plan.nCtx,
            nThreads: plan.nThreads,
            nGpuLayers: plan.nGpuLayers,
            nBatch: plan.nBatch,
            backendMode: plan.backendMode,
            onProgress: (e) => {
              const line = card.querySelector('[data-download-line]');
              const block = card.querySelector('[data-download-block]');
              if (block) block.hidden = false;
              if (!line) return;
              if (e.stage === 'stopping') line.textContent = '正在停止生成并释放旧模型…';
              else if (e.stage === 'unloaded') line.textContent = '旧模型已释放，正在校验新模型…';
              else if (e.stage === 'verifying') line.textContent = `正在校验 SHA-256 ${e.percent || 0}%`;
              else if (e.stage === 'initializing-backend') line.textContent = '正在初始化推理后端…';
              else if (e.stage === 'loading') line.textContent = '正在加载模型…';
            },
          });
          if (res.ok) {
            await saveSettings({ aiModelId: modelId });
            const st = res.status || {};
            if (st.gpuFallback) {
              recordModelPerf(modelId, plan.requestedMode === 'auto' ? 'gpu' : plan.backendMode, {
                ok: false, loadMs: st.loadMs || 0, error: st.gpuFallbackReason || 'Vulkan 初始化失败',
              });
              toast(`已回退 CPU：${st.gpuFallbackReason || 'Vulkan 初始化失败'}`);
            } else {
              toast(`已加载 ${model.shortName} · ${st.backend || ''}`);
            }
          } else {
            toast(res.message || '加载失败');
          }
          scheduleRefresh();
        } else if (act === 'unload') {
          const res = await unloadLocalModel();
          toast(res.ok ? '模型已卸载' : (res.message || '卸载失败'));
          scheduleRefresh();
        } else if (act === 'delete') {
          const ok = await confirmDialog({
            title: `删除 ${model.shortName}？`,
            message: '删除后需要重新下载或导入；学习数据不受影响。模型正在使用时会拒绝删除。',
            confirmText: '删除',
            danger: true,
          });
          if (!ok) return;
          const res = await deleteModel(modelId);
          toast(res.ok ? '模型已删除' : (res.message || '删除失败'));
          scheduleRefresh();
        } else if (act === 'use') {
          await saveSettings({ aiModelId: modelId });
          toast(`已设为当前模型：${model.shortName}`);
          scheduleRefresh();
        } else if (act === 'rename') {
          const next = window.prompt('输入显示名称（留空恢复默认）', modelTitle({ ...model, id: modelId }));
          if (next == null) return;
          setModelAlias(modelId, next);
          toast('显示名称已更新');
          scheduleRefresh();
        } else if (act === 'save-params') {
          const patch = {};
          card.querySelectorAll('[data-param]').forEach((input) => {
            patch[input.dataset.param] = Number(input.value);
          });
          const next = saveModelRuntimeSettings(modelId, patch);
          toast(`参数已保存（上下文 ${next.contextSize} / 线程 ${next.threads} / offload ${next.gpuLayers}）`);
        } else if (act === 'reset-params') {
          const next = resetModelRuntimeSettings(modelId);
          toast(`已恢复推荐参数（上下文 ${next.contextSize} / 线程 ${next.threads}）`);
          scheduleRefresh();
        }
      } catch (err) {
        toast(err?.message || '操作失败');
      } finally {
        btn.disabled = false;
      }
    });
  });
}
