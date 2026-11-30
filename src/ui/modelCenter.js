import {
  listModels,
  getModelStorage,
  isModelManagerSupported,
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
  loadLocalModel,
  unloadLocalModel,
  stopLocalGeneration,
} from '../platform/llm/localLlm.js';
import {
  getModelRuntimeSettings,
  saveModelRuntimeSettings,
  resetModelRuntimeSettings,
} from '../data/modelSettings.js';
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
      buttons.push(`<button class="mini-chip" type="button" data-act="load" ${m.state && m.state !== 'IDLE' ? 'disabled' : ''}>加载</button>`);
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
  return `
    <details class="model-advanced">
      <summary>运行参数（仅对此模型生效）</summary>
      <div class="model-params">
        <label>上下文长度<input type="number" min="512" max="${Math.min(8192, m.contextLength || 8192)}" step="256" data-param="contextSize" value="${s.contextSize}" /></label>
        <label>CPU 线程<input type="number" min="1" max="8" step="1" data-param="threads" value="${s.threads}" /></label>
        <label>最大输出 Token<input type="number" min="64" max="1024" step="32" data-param="maxTokens" value="${s.maxTokens}" /></label>
        <label>Batch Size<input type="number" min="128" max="1024" step="64" data-param="batchSize" value="${s.batchSize}" /></label>
        <label>GPU 层数（实验）<input type="number" min="0" max="99" step="1" data-param="gpuLayers" value="${s.gpuLayers}" /></label>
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

export async function renderModelCenter(app) {
  if (!app || app.getRoute() !== 'models') return;
  const [list, storage, llm, settings] = await Promise.all([
    listModels(),
    getModelStorage(),
    getLlmStatus(),
    getSettings(),
  ]);
  const currentModelId = settings.aiModelId || DEFAULT_MODEL_ID;
  const models = list.models || [];
  const vulkan = /vulkan=1/.test(llm?.systemInfo || '');
  const loadedName = models.find((m) => m.loaded)?.shortName || '';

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
          <span class="mini-chip ${vulkan ? 'ok' : ''}">${vulkan ? 'Vulkan 构建' : 'CPU 模式'}</span>
        </div>
        <div class="muted">同一时间只驻留一个模型。切换模型会先停止生成并卸载旧模型，不会同时占用两份内存。</div>
        <div class="model-summary-actions">
          <button class="mini-chip" type="button" data-action="perf">性能统计</button>
          <button class="mini-chip" type="button" data-action="ai">打开 AI 助手</button>
        </div>
      </div>

      ${list.supported ? '' : '<div class="key-warn">浏览器只显示界面；下载、导入、加载需要 Android APK。</div>'}

      <div class="settings-title">模型列表</div>
      <div class="model-list">
        ${models.map((m) => cardHtml(m, currentModelId)).join('') || '<div class="muted">模型清单为空</div>'}
      </div>

      <div class="settings-title">GPU / Vulkan</div>
      <div class="card model-gpu-card">
        <div class="model-summary-row">
          <div>
            <b>${vulkan ? '当前安装包包含 Vulkan 后端' : '当前安装包为 CPU 构建'}</b>
            <small>${vulkan ? '仍需在单模型参数里设置 GPU 层数并实测；编译成功不等于 GPU 加速生效。' : '默认 CPU 模式最稳定。Vulkan 需要单独构建并用真机对比验证。'}</small>
          </div>
        </div>
        <div class="muted mono">${esc(llm?.systemInfo || '未获取到原生信息')}</div>
        <div class="muted">构建命令：<code>cd android &amp;&amp; ./gradlew assembleDebug -PqibianciVulkan</code>（实验）。只有实测 tokens/s 提升且输出正确时，才可标记 GPU 加速有效。</div>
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
          if (llm?.loaded && llm.modelId && llm.modelId !== modelId) {
            const ok = await confirmDialog({
              title: '切换模型？',
              message: '需要先停止生成并卸载当前模型，再加载新模型。',
              confirmText: '切换',
            });
            if (!ok) return;
            await stopLocalGeneration();
            const un = await unloadLocalModel();
            if (!un.ok) {
              toast(un.message || '卸载旧模型失败');
              return;
            }
          }
          const p = getModelRuntimeSettings(modelId);
          toast('正在校验并加载模型…');
          const res = await loadLocalModel({
            modelId,
            nCtx: p.contextSize,
            nThreads: p.threads,
            nGpuLayers: p.gpuLayers,
            nBatch: p.batchSize,
            onProgress: (e) => {
              const line = card.querySelector('[data-download-line]');
              const block = card.querySelector('[data-download-block]');
              if (block) block.hidden = false;
              if (line && e.stage === 'verifying') line.textContent = `正在校验 SHA-256 ${e.percent || 0}%`;
              if (line && e.stage === 'loading') line.textContent = '正在加载模型…';
            },
          });
          if (res.ok) {
            await saveSettings({ aiModelId: modelId });
            toast(`已加载 ${model.shortName}`);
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
          toast(`参数已保存（上下文 ${next.contextSize} / 线程 ${next.threads}）`);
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
