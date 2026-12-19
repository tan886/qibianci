import {
  getLlmStatus,
  switchLocalModel,
  getLlmBackendInfo,
  cancelLocalModelLoad,
  generateWithLocalModel,
  stopLocalGeneration,
  unloadLocalModel,
  createRequestId,
} from '../platform/llm/localLlm.js';
import {
  listModels,
  downloadModel,
  importModelFile,
  addModelListeners,
} from '../platform/llm/modelManager.js';
import { getSettings, saveSettings } from '../data/settings.js';
import {
  getModelRuntimeSettings,
  saveModelRuntimeSettings,
  resolveLoadPlan,
  setLastGoodConfig,
  recordModelPerf,
} from '../data/modelSettings.js';
import { recordGeneration } from '../data/aiPerf.js';
import {
  createSession,
  saveSession,
  ensureCurrentSession,
} from '../platform/aiHistory.js';
import {
  buildPrompt,
  quickQuestions,
  scenarioFromContext,
  contextText,
  AI_MODES,
} from '../core/aiPrompt.js';
import {
  getModelSpec,
  defaultModelSpec,
  modelDisplayName,
  verificationLabel,
  formatBytes,
} from '../core/modelCatalog.js';
import { App } from '@capacitor/app';
import { esc, toast, confirmDialog } from './dom.js';
import { pushBackHandler, removeBackHandler } from './backStack.js';

const MAX_HISTORY = 40;
let activeAssistantClose = null;

function normalizeMode(mode) {
  return AI_MODES.some((m) => m.id === mode) ? mode : 'beginner';
}

export async function openAiAssistant(app, contextInput = null) {
  if (activeAssistantClose) {
    try { activeAssistantClose(); } catch (err) { /* ignore */ }
    activeAssistantClose = null;
  }
  const context = contextInput || app?.aiContext || null;
  document.getElementById('ai-assistant-overlay')?.remove();
  const settings = await getSettings();
  let modelId = settings.aiModelId || '';
  let mode = normalizeMode(settings.aiMode);
  let scenario = scenarioFromContext(context);
  let session = ensureCurrentSession({ modelId, mode });

  const overlay = document.createElement('div');
  overlay.id = 'ai-assistant-overlay';
  overlay.className = 'ai-overlay';
  overlay.innerHTML = `
    <div class="ai-panel">
      <header class="ai-head">
        <div class="ai-head-text">
          <div class="ai-title">AI 英语助手</div>
          <div class="ai-sub" data-ai-model-status>检查本地模型…</div>
        </div>
        <div class="ai-head-actions">
          <button type="button" class="ai-icon-btn" data-ai-models title="模型中心">模型</button>
          <button type="button" class="ai-icon-btn" data-ai-history title="聊天历史">历史</button>
          <button type="button" class="ai-icon-btn" data-ai-new title="新建对话">新建</button>
          <button type="button" class="ai-icon-btn" data-ai-close aria-label="关闭">✕</button>
        </div>
      </header>
      <div class="ai-context" data-ai-context>${esc(contextText(context))}</div>
      <div class="ai-toolbar">
        <div class="ai-modes" data-ai-modes>
          ${AI_MODES.map((m) => `<button type="button" class="ai-mode-chip${m.id === mode ? ' active' : ''}" data-mode="${m.id}" title="${esc(m.desc)}">${esc(m.label)}</button>`).join('')}
          <button type="button" class="ai-mode-chip${scenario === 'correction' ? ' active' : ''}" data-correction>纠错</button>
        </div>
        <div class="ai-model-line" data-ai-model-line></div>
      </div>
      <div class="ai-setup" data-ai-setup hidden></div>
      <div class="ai-quick" data-ai-quick></div>
      <div class="ai-messages" data-ai-messages></div>
      <div class="ai-compose">
        <textarea data-ai-input rows="2" placeholder="问语法、词义、句子结构，或让 AI 出题…"></textarea>
        <div class="ai-compose-actions">
          <button class="ai-stop" type="button" data-ai-stop hidden>停止</button>
          <button class="ai-send" type="button" data-ai-send>发送</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('open'));

  const $ = (sel) => overlay.querySelector(sel);
  const messagesEl = $('[data-ai-messages]');
  const input = $('[data-ai-input]');
  const sendBtn = $('[data-ai-send]');
  const stopBtn = $('[data-ai-stop]');
  const statusEl = $('[data-ai-model-status]');
  const quickEl = $('[data-ai-quick]');
  const setupEl = $('[data-ai-setup]');
  const modelLine = $('[data-ai-model-line]');
  const composeEl = $('.ai-compose');
  const modesEl = $('[data-ai-modes]');

  let closed = false;
  let modelStatus = null;
  let llmStatus = null;
  let loadedModelId = '';
  let loading = false;
  let sending = false;
  let messages = Array.isArray(session.messages) ? session.messages.slice() : [];
  let activeRequest = null;
  let appStateHandle = null;
  let setupListener = null;
  let setupProgress = '';
  let modelListener = null;
  let backToken = 0;

  function close() {
    if (closed) return;
    closed = true;
    if (backToken) {
      removeBackHandler(backToken);
      backToken = 0;
    }
    if (activeAssistantClose === close) activeAssistantClose = null;
    overlay.classList.remove('open');
    setTimeout(() => overlay.remove(), 180);
    if (activeRequest && !activeRequest.stopped) {
      activeRequest.stopped = true;
      stopLocalGeneration();
    }
    if (loading) cancelLocalModelLoad();
    saveCurrentSession();
    try { appStateHandle?.remove?.(); } catch (err) { /* ignore */ }
    try { setupListener?.remove?.(); } catch (err) { /* ignore */ }
    try { modelListener?.remove?.(); } catch (err) { /* ignore */ }
    appStateHandle = null;
    setupListener = null;
    modelListener = null;
  }

  activeAssistantClose = close;
  backToken = pushBackHandler(() => close());

  function saveCurrentSession() {
    if (!session) return;
    session.messages = messages;
    session.modelId = modelId;
    session.mode = mode;
    try {
      saveSession(session);
    } catch (err) {
      // ignore
    }
  }

  function currentSpec() {
    return getModelSpec(modelId) || defaultModelSpec();
  }

  function setStatus(text, cls = '') {
    statusEl.textContent = text;
    statusEl.className = `ai-sub ${cls}`;
  }

  function renderMessages() {
    if (!messages.length) {
      messagesEl.innerHTML = '<div class="ai-empty">可以问当前单词、当前句子、语法、时态或让 AI 出题。</div>';
      return;
    }
    messagesEl.innerHTML = messages.map((m, index) => {
      const meta = m.meta ? `<span class="ai-msg-meta">${esc(m.meta)}</span>` : '';
      const actions = m.role === 'assistant'
        ? `<div class="ai-msg-actions">
             <button type="button" data-copy="${index}">复制</button>
             <button type="button" data-regen="${index}">重新生成</button>
           </div>`
        : '';
      return `
        <div class="ai-msg ${m.role}" data-index="${index}">
          <div class="ai-msg-role">${m.role === 'assistant' ? 'AI' : '你'}${meta}</div>
          <div class="ai-msg-body">${esc(m.content)}</div>
          ${actions}
        </div>
      `;
    }).join('');
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function appendMessage(role, content, meta = '') {
    messages.push({ role, content, meta });
    if (messages.length > MAX_HISTORY) messages = messages.slice(-MAX_HISTORY);
    saveCurrentSession();
    renderMessages();
  }

  function setQuick() {
    const list = quickQuestions(context, scenario);
    quickEl.innerHTML = list.map((q) => `<button type="button">${esc(q)}</button>`).join('');
    quickEl.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (sending || loading) return;
        input.value = btn.textContent;
        send();
      });
    });
  }

  function setChatEnabled(enabled) {
    composeEl.hidden = !enabled;
    quickEl.hidden = !enabled;
    setupEl.hidden = enabled;
  }

  function updateModelLine() {
    const spec = currentSpec();
    if (!spec) {
      modelLine.textContent = '';
      return;
    }
    const v = verificationLabel(modelStatus?.verificationLevel);
    const loadedTag = loadedModelId === spec.id ? ' · 已加载' : '';
    modelLine.textContent = `${spec.shortName} · ${formatBytes(spec.totalSize)} · ${v.text}${loadedTag}`;
  }

  function renderSetup(message) {
    setStatus(message || '尚未安装本地模型');
    setChatEnabled(false);
    const spec = currentSpec() || defaultModelSpec();
    const sizeText = spec ? formatBytes(spec.totalSize) : '未知大小';
    setupEl.hidden = false;
    setupEl.innerHTML = `
      <div class="ai-setup-title">先安装本地模型</div>
      <div class="ai-setup-text">${esc(message || `${spec?.shortName || '模型'} 尚未安装。本地模型不打包进 APK，需要下载或从文件导入，并进行 SHA-256 校验。`)}</div>
      <div class="ai-setup-note">当前选择：${esc(spec?.name || '未选择')} · ${sizeText}</div>
      <div class="ai-setup-progress" data-ai-setup-progress>${esc(setupProgress)}</div>
      <div class="ai-setup-actions">
        <button class="mini-chip" type="button" data-ai-setup-download>下载模型（${sizeText}）</button>
        <button class="mini-chip" type="button" data-ai-setup-import ${spec?.files?.length > 1 ? 'disabled title="该模型由多个文件组成，请使用下载"' : ''}>从文件导入 GGUF</button>
        <button class="mini-chip" type="button" data-ai-setup-center>打开模型中心</button>
      </div>
    `;
    setupEl.querySelector('[data-ai-setup-download]').addEventListener('click', async () => {
      if (!spec) return;
      const ok = await confirmDialog({
        title: `下载 ${spec.shortName}？`,
        message: `将下载约 ${formatBytes(spec.totalSize)}，建议使用 Wi-Fi。下载完成后会自动校验 SHA-256。`,
        confirmText: '开始下载',
      });
      if (!ok) return;
      const res = await downloadModel(spec.id);
      if (!res.ok) {
        toast(res.message || '下载启动失败');
        return;
      }
      setupProgress = '已开始下载…';
      renderSetup('正在下载模型');
    });
    setupEl.querySelector('[data-ai-setup-import]').addEventListener('click', async () => {
      if (!spec) return;
      const res = await importModelFile(spec.id);
      if (!res.ok) {
        toast(res.message || '导入失败');
        return;
      }
      setupProgress = '';
      toast('模型导入并通过校验');
      await refreshModel();
    });
    setupEl.querySelector('[data-ai-setup-center]').addEventListener('click', () => {
      close();
      app.navigate('models');
    });
  }

  function setupProgressEvent(event) {
    if (!event || (event.modelId && event.modelId !== modelId)) return;
    if (event.stage === 'verifying') {
      setupProgress = `正在校验 SHA-256 ${event.percent || 0}%`;
    } else if (event.stage === 'importing') {
      setupProgress = `正在导入 ${event.percent || 0}%`;
    } else if (event.stage === 'paused') {
      setupProgress = '下载已暂停，可到模型中心继续';
    } else if (event.downloadedBytes != null && event.totalBytes) {
      const percent = Math.min(100, Math.round((event.downloadedBytes / event.totalBytes) * 100));
      setupProgress = `下载中 ${percent}%`;
    }
    const line = setupEl.querySelector('[data-ai-setup-progress]');
    if (line) line.textContent = setupProgress;
  }

  async function refreshModel({ keepStatus = false } = {}) {
    const [list, llm] = await Promise.all([listModels(), getLlmStatus()]);
    llmStatus = llm;
    const models = Array.isArray(list.models) ? list.models : [];
    if (!modelId) {
      const installed = models.filter((m) => m.installed);
      const legacy = installed.find((m) => m.modelId === 'qwen2.5-7b-instruct-legacy');
      modelId = legacy?.modelId || installed[0]?.modelId || list.defaultModelId || defaultModelSpec()?.id || '';
      if (modelId) saveSettings({ aiModelId: modelId }).catch(() => {});
    }
    modelStatus = models.find((m) => m.modelId === modelId) || null;
    if (!modelStatus) {
      modelStatus = { modelId, installed: false, verified: false, verificationLevel: 'unverified' };
    }
    loadedModelId = llm?.loaded ? (llm.modelId || '') : '';
    updateModelLine();
    if (!list.supported) {
      setStatus('浏览器环境不支持本地推理，请安装 Android APK');
      setChatEnabled(true);
      return;
    }
    if (!modelStatus.installed) {
      renderSetup(modelStatus.exists ? '模型文件存在但未通过校验，请在模型中心重新校验或删除后重装。' : null);
      return;
    }
    setupProgress = '';
    setChatEnabled(true);
    const v = verificationLabel(modelStatus.verificationLevel);
    if (loadedModelId === modelId) {
      setStatus(`${modelDisplayName(currentSpec())} · 已加载 · ${llm.backend || 'CPU'}`);
    } else if (keepStatus) {
      setStatus(`${modelDisplayName(currentSpec())} · ${v.text}`);
    } else {
      setStatus(`${modelDisplayName(currentSpec())} · ${v.text} · 发送消息时加载`);
    }
    if (modelStatus.needsVerify) {
      setStatus(`${modelDisplayName(currentSpec())} · 记录过期，加载时会重新校验`, 'warn');
    }
  }

  /**
   * 等待 native 状态收敛。
   * 首次 token 超时或用户停止后，native 需要一点时间把 STOPPING 收尾成 READY；
   * 旧逻辑直接用上次缓存的 llmStatus 判断，第二次提问会被 INVALID_STATE 拒绝。
   */
  async function waitUntilReady(timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const st = await getLlmStatus();
      llmStatus = st;
      if (!st || st.state === 'READY' || st.state === 'IDLE' || st.state === 'FAILED') return st;
      if (Date.now() >= deadline) return st;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  async function ensureModelReady() {
    if (!modelStatus?.installed) {
      renderSetup();
      return false;
    }
    if (llmStatus?.state === 'STOPPING' || llmStatus?.state === 'FAILED') {
      llmStatus = await waitUntilReady(5000);
      if (llmStatus?.state === 'FAILED' && loadedModelId) {
        await unloadLocalModel().catch(() => {});
        loadedModelId = '';
        llmStatus = null;
      }
    }
    // 只有真正 READY 才算就绪；STOPPING/GENERATING 不允许直接发新请求。
    if (loadedModelId && loadedModelId === modelId && llmStatus?.state === 'READY') return true;
    if (loading) return false;
    loading = true;
    sendBtn.disabled = true;
    try {
      // 热切换：不再先 stop + unload，原生层会在同一进程内串行完成
      // 停止生成 -> 释放旧模型 -> 校验 -> 加载新模型。
      if (loadedModelId && loadedModelId !== modelId) {
        setStatus('正在切换模型：停止生成并释放旧模型…');
      }
      const spec = currentSpec();
      const backend = await getLlmBackendInfo();
      const plan = resolveLoadPlan(modelId, backend?.backendInfo, backend?.memory?.availMem);
      if (plan.decision?.degraded) {
        setStatus(plan.decision.reason || 'GPU 不可用，已回退 CPU', 'warn');
      } else {
        setStatus(`正在校验 ${spec.shortName} 的 SHA-256…`);
      }
      const res = await switchLocalModel({
        modelId,
        nCtx: plan.nCtx,
        nThreads: plan.nThreads,
        nGpuLayers: plan.nGpuLayers,
        nBatch: plan.nBatch,
        backendMode: plan.backendMode,
        onProgress: (event) => {
          if (closed) return;
          if (event.stage === 'stopping') {
            setStatus('正在停止当前推理并释放旧模型…');
          } else if (event.stage === 'unloaded') {
            setStatus('旧模型已释放，正在校验新模型…');
          } else if (event.stage === 'verifying') {
            setStatus(`正在校验 ${spec.shortName} SHA-256 ${event.percent || 0}%`);
          } else if (event.stage === 'initializing-backend') {
            setStatus(`正在初始化 ${plan.backendMode === 'cpu' ? 'CPU' : 'Vulkan'} 后端…`);
          } else if (event.stage === 'loading') {
            setStatus(`正在加载 ${spec.shortName}…`);
          } else if (event.stage === 'cancelling') {
            setStatus('正在取消加载…');
          }
        },
      });
      if (closed) return false;
      if (!res.ok) {
        if (res.cancelled) setStatus('已取消加载', 'warn');
        else setStatus(`${res.message}${res.code ? `（${res.code}）` : ''}`, 'bad');
        return false;
      }
      loadedModelId = modelId;
      llmStatus = await getLlmStatus();
      if (llmStatus?.gpuFallback) {
        // 真实回退必须记录，自动模式下次会优先选择 CPU。
        recordModelPerf(modelId, plan.requestedMode === 'auto' ? 'gpu' : plan.backendMode, {
          ok: false,
          loadMs: llmStatus.loadMs || 0,
          error: llmStatus.gpuFallbackReason || 'Vulkan 初始化失败',
        });
      }
      if (llmStatus) {
        setLastGoodConfig(modelId, {
          mode: plan.backendMode,
          gpuLayers: llmStatus.gpuLayersEffective || plan.nGpuLayers,
          threads: plan.nThreads,
          contextSize: plan.nCtx,
        });
      }
      const fallbackNote = llmStatus?.gpuFallback ? '（Vulkan 初始化失败，已回退 CPU）' : '';
      setStatus(`${modelDisplayName(spec)} · 已加载 · ${llmStatus?.backend || 'CPU'}${fallbackNote}`);
      if (Number(llmStatus?.memory?.thermalStatus) >= 3) {
        toast('设备温度较高，建议降低模型规格或暂停使用');
      }
      refreshModel({ keepStatus: true }).catch(() => {});
      return true;
    } finally {
      loading = false;
      sendBtn.disabled = false;
    }
  }

  /** 从 native 的 {code,stage,detail} JSON 中取出真正的异常文本。 */
  function nativeDetailText(raw) {
    if (!raw) return '';
    try {
      const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return obj?.detail || obj?.message || '';
    } catch (err) {
      return String(raw);
    }
  }

  /** 把笼统的“内部错误”展开成代码/阶段/详情，禁止 UI 吞掉错误。 */
  function buildGenerationErrorText(res) {
    const lines = ['生成失败'];
    if (res.code) lines.push(`错误代码：${res.code}`);
    if (res.stage) lines.push(`阶段：${res.stage}`);
    if (res.message) lines.push(`详情：${res.message}`);
    const nativeDetail = nativeDetailText(res.details);
    if (nativeDetail && nativeDetail !== res.message) lines.push(`原生信息：${nativeDetail}`);
    lines.push('可点击下方按钮复制错误、打开日志中心或切换 CPU。');
    return lines.join('\n');
  }

  function attachErrorActions(index, res) {
    const body = messagesEl.querySelector(`[data-index="${index}"] .ai-msg-body`);
    if (!body) return;
    const bar = document.createElement('div');
    bar.className = 'ai-error-actions';
    bar.innerHTML = `
      <button type="button" data-err="copy">复制错误</button>
      <button type="button" data-err="log">日志中心</button>
      <button type="button" data-err="retry">重试</button>
      <button type="button" data-err="cpu">切换 CPU</button>
    `;
    bar.addEventListener('click', async (event) => {
      const act = event.target.closest('[data-err]')?.dataset.err;
      if (!act) return;
      if (act === 'copy') {
        const text = buildGenerationErrorText(res);
        try {
          await navigator.clipboard.writeText(text);
          toast('错误详情已复制');
        } catch (err) {
          toast('复制失败，请打开日志中心查看');
        }
      } else if (act === 'log') {
        close();
        app.navigate('diagnostics');
      } else if (act === 'retry') {
        regenerateAt(index);
      } else if (act === 'cpu') {
        saveModelRuntimeSettings(modelId, { backendMode: 'cpu' });
        toast('已将当前模型切换为 CPU 模式，请重新发送');
        refreshModel();
      }
    });
    body.appendChild(bar);
  }

  async function runSend(text, { appendUser = true } = {}) {
    if (sending || loading || closed) return;
    if (!modelStatus?.installed) {
      toast('请先安装本地模型');
      return;
    }
    sending = true;
    sendBtn.disabled = true;
    try {
      if (!(await ensureModelReady())) return;
      if (closed) return;
      if (appendUser) {
        input.value = '';
        appendMessage('user', text);
      }
      const bubbleIndex = messages.length;
      messages.push({ role: 'assistant', content: '', meta: '' });
      saveCurrentSession();
      renderMessages();
      const bubble = messagesEl.querySelector(`[data-index="${bubbleIndex}"]`);
      const body = bubble?.querySelector('.ai-msg-body');
      bubble?.classList.add('streaming');

      const requestId = createRequestId('gen');
      activeRequest = { id: requestId, stopped: false };
      stopBtn.hidden = false;
      let assistantText = '';
      let pending = '';
      let rafId = 0;
      const renderStream = () => {
        rafId = 0;
        if (closed || !body) return;
        body.textContent = pending;
        messagesEl.scrollTop = messagesEl.scrollHeight;
      };
      const onToken = (piece, full) => {
        if (closed || activeRequest?.stopped) return;
        assistantText = full;
        pending = full;
        if (!rafId) rafId = requestAnimationFrame(renderStream);
      };

      const history = messages.slice(0, -2);
      // 每次发送只读取一次该模型的运行配置，避免多次读 localStorage 与字段漂移。
      const runtimeSettings = getModelRuntimeSettings(modelId);
      const built = buildPrompt({
        mode,
        scenario,
        context,
        history,
        userText: text,
        contextSize: llmStatus?.contextSize || runtimeSettings.contextSize,
        maxTokens: runtimeSettings.maxTokens,
      });
      if (built.compressed) {
        bubble?.classList.add('compressed');
      }

      const res = await generateWithLocalModel({
        prompt: built.prompt,
        modelId,
        requestId,
        maxTokens: runtimeSettings.maxTokens,
        temperature: runtimeSettings.temperature,
        topP: runtimeSettings.topP,
        topK: runtimeSettings.topK,
        repeatPenalty: runtimeSettings.repeatPenalty,
        onToken,
        onDone: (stats) => {
          if (stats) recordGeneration(stats);
        },
        onError: ({ message }) => {
          if (!closed && body) setStatus(message || '生成失败', 'bad');
        },
      });
      if (rafId) cancelAnimationFrame(rafId);
      if (closed) {
        saveCurrentSession();
        return;
      }
      const finalText = res.text || assistantText;
      const msg = messages[bubbleIndex];
      let genError = null;
      if (!res.ok && res.code && res.code !== 'GEN_CANCELLED') {
        genError = res;
      }
      if (msg) {
        msg.content = genError
          ? buildGenerationErrorText(genError)
          : (finalText || `（没有返回内容${res.message ? `：${res.message}` : ''}）`);
        const stats = res.stats || {};
        const parts = [];
        if (stats.tokens) parts.push(`${stats.tokens} tokens`);
        if (stats.tokensPerSecond) parts.push(`${Number(stats.tokensPerSecond).toFixed(1)} tok/s`);
        if (stats.firstTokenMs != null && stats.firstTokenMs >= 0) parts.push(`首字 ${stats.firstTokenMs}ms`);
        if (built.compressed) parts.push('上下文已压缩');
        if (res.cancelled || activeRequest?.stopped) parts.push('已停止');
        msg.meta = parts.join(' · ');
      }
      if (genError) {
        setStatus(`${genError.message || '生成失败'}（${genError.code}）`, 'bad');
      } else if (res.cancelled || activeRequest?.stopped) {
        setStatus('已停止生成', 'warn');
      } else {
        await refreshModel({ keepStatus: true });
      }
      saveCurrentSession();
      renderMessages();
      if (genError) attachErrorActions(bubbleIndex, genError);
    } catch (err) {
      if (!closed) {
        toast(err?.message || '发送失败');
        setStatus(err?.message || '发送失败', 'bad');
      }
    } finally {
      sending = false;
      activeRequest = null;
      stopBtn.hidden = true;
      sendBtn.disabled = false;
    }
  }

  function send(textOverride, options) {
    const text = (textOverride ?? input.value).trim();
    if (!text) return;
    if (sending) return;
    if (!modelStatus?.supported) {
      toast('本地模型仅在 Android APP 内可用');
      return;
    }
    runSend(text, options);
  }

  async function stopGeneration() {
    if (!activeRequest) return;
    activeRequest.stopped = true;
    setStatus('正在停止生成…');
    await stopLocalGeneration();
  }

  async function regenerateAt(index) {
    if (sending || loading) return;
    const target = messages[index];
    if (!target || target.role !== 'assistant') return;
    let userText = '';
    for (let i = index - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        userText = messages[i].content;
        break;
      }
    }
    if (!userText) return;
    messages = messages.slice(0, index);
    saveCurrentSession();
    renderMessages();
    await runSend(userText, { appendUser: false });
  }

  async function copyAt(index) {
    const msg = messages[index];
    if (!msg) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(msg.content);
      } else {
        const area = document.createElement('textarea');
        area.value = msg.content;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      toast('已复制');
    } catch (err) {
      toast('复制失败');
    }
  }

  messagesEl.addEventListener('click', (event) => {
    const copyBtn = event.target.closest('[data-copy]');
    if (copyBtn) {
      copyAt(Number(copyBtn.dataset.copy));
      return;
    }
    const regenBtn = event.target.closest('[data-regen]');
    if (regenBtn) regenerateAt(Number(regenBtn.dataset.regen));
  });

  modesEl.addEventListener('click', async (event) => {
    const modeBtn = event.target.closest('[data-mode]');
    const correctionBtn = event.target.closest('[data-correction]');
    if (modeBtn) {
      mode = normalizeMode(modeBtn.dataset.mode);
      await saveSettings({ aiMode: mode });
      modesEl.querySelectorAll('[data-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === mode);
      });
      saveCurrentSession();
      setQuick();
    } else if (correctionBtn) {
      scenario = scenario === 'correction' ? scenarioFromContext(context) : 'correction';
      correctionBtn.classList.toggle('active', scenario === 'correction');
      setQuick();
    }
  });

  $('[data-ai-close]').addEventListener('click', close);
  $('[data-ai-models]').addEventListener('click', () => { close(); app.navigate('models'); });
  $('[data-ai-history]').addEventListener('click', () => { close(); app.navigate('ai-history'); });
  $('[data-ai-new]').addEventListener('click', async () => {
    if (sending) {
      const ok = await confirmDialog({ title: '正在生成', message: '新建对话会停止当前生成，继续吗？', confirmText: '停止并新建' });
      if (!ok) return;
      await stopGeneration();
    }
    saveCurrentSession();
    session = createSession({ modelId, mode });
    messages = [];
    saveCurrentSession();
    renderMessages();
    setStatus(`新对话 · ${modelDisplayName(currentSpec())}`);
  });
  sendBtn.addEventListener('click', () => send());
  stopBtn.addEventListener('click', stopGeneration);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });

  App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive && activeRequest && !activeRequest.stopped) {
      activeRequest.stopped = true;
      stopLocalGeneration();
      setStatus('APP 进入后台，已停止生成', 'warn');
    }
    if (!isActive && loading) {
      cancelLocalModelLoad();
      setStatus('APP 进入后台，已取消模型加载', 'warn');
    }
  }).then((handle) => {
    if (closed) handle?.remove?.();
    else appStateHandle = handle;
  }).catch(() => {});

  addModelListeners({
    onProgress: (event) => {
      setupProgressEvent(event);
      if (event?.modelId === modelId && event.stage === 'done') loadModelStatus();
    },
    onDone: async () => {
      toast('模型下载完成并通过校验');
      await refreshModel();
    },
    onPaused: () => { setupProgress = '下载已暂停'; },
    onError: (event) => {
      setupProgress = `下载失败：${event?.message || '未知错误'}`;
      const line = setupEl.querySelector('[data-ai-setup-progress]');
      if (line) line.textContent = setupProgress;
    },
  }).then((handle) => {
    if (closed) handle?.remove?.();
    else modelListener = handle;
  }).catch(() => {});

  async function loadModelStatus() {
    const list = await listModels();
    modelStatus = (list.models || []).find((m) => m.modelId === modelId) || modelStatus;
    updateModelLine();
  }

  renderMessages();
  setQuick();
  updateModelLine();
  await refreshModel();
}
