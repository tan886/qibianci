import { getLlmStatus, getLlmDiagnostics, generateWithLocalModel, createRequestId } from '../platform/llm/localLlm.js';
import { buildPrompt } from '../core/aiPrompt.js';
import {
  listLogs,
  logStats,
  logEvent,
  clearLogs,
  buildDiagnosticText,
  formatLogLine,
} from '../data/diagnosticLog.js';
import { esc, toast, confirmDialog } from './dom.js';

const APP_VERSION = '0.19.16';
const MIN_VALID_EPOCH_MS = 946684800000; // 2000-01-01T00:00:00Z

/** 兼容旧版 native 单调时钟毫秒数：早于 2000 年的值回退为当前 Unix 毫秒时间戳。 */
export function normalizeNativeTimestamp(ms, fallbackNow = Date.now()) {
  const n = Number(ms);
  return Number.isFinite(n) && n >= MIN_VALID_EPOCH_MS ? n : fallbackNow;
}

/** 构造带 Qwen2.5 ChatML 指令模板的诊断测试提示词。 */
export function buildDiagnosticTestPrompt(contextSize = 2048) {
  return buildPrompt({
    mode: 'concise',
    scenario: 'general',
    userText: '请用一句中文解释 apple 的意思。',
    contextSize: Number(contextSize) || 2048,
    maxTokens: 32,
  }).prompt;
}

function levelFromNative(code) {
  if (code >= 6) return 'FATAL';
  if (code >= 5) return 'ERROR';
  if (code >= 4) return 'WARN';
  if (code >= 2) return 'DEBUG';
  return 'INFO';
}

/** 把 native / java 的环形日志并入 JS 持久化日志，避免重启后丢失。 */
function ingestNativeLogs(diag) {
  const parse = (raw) => {
    if (!raw) return [];
    try {
      const list = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(list) ? list : [];
    } catch (err) {
      return [];
    }
  };
  for (const line of parse(diag?.nativeLogs)) {
    logEvent({
      timestamp: normalizeNativeTimestamp(line.ms),
      level: levelFromNative(Number(line.level) || 3),
      tag: `Native/${line.tag || 'llama'}`,
      stage: 'NATIVE_LOG',
      message: line.msg || '',
      details: { seq: line.seq },
    });
  }
  for (const line of parse(diag?.javaLogs)) {
    logEvent({
      timestamp: normalizeNativeTimestamp(line.ms),
      level: line.level || 'INFO',
      tag: `Java/${line.tag || 'LocalLlm'}`,
      stage: 'JAVA_LOG',
      message: line.msg || '',
    });
  }
}

export async function renderDiagnostics(app) {
  let expanded = false;
  let busy = false;
  let diag = null;
  let status = null;

  async function load() {
    const [st, d] = await Promise.all([
      getLlmStatus().catch(() => null),
      getLlmDiagnostics().catch((err) => ({ error: err?.message || '诊断失败' })),
    ]);
    status = st || {};
    diag = d || {};
    ingestNativeLogs(diag);
  }

  async function render() {
    const stats = logStats();
    const logs = listLogs({ limit: expanded ? 1500 : 120 });
    const dev = diag?.device || {};
    const mem = diag?.memory || status?.memory || {};
    const info = diag?.backendInfo || status?.backendInfo || {};
    const lastError = diag?.lastErrorDetail || status?.lastErrorDetail;
    const lastErrorText = typeof lastError === 'string' ? lastError : JSON.stringify(lastError || {});
    const modelName = status?.modelName || status?.modelId || '未加载';

    app.root.innerHTML = `
      <div class="page diagnostics-page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
          <div class="topbar-title">诊断与错误日志</div>
          <div class="topbar-spacer"></div>
        </header>

        <div class="card diag-card">
          <div class="diag-row"><span>APP 版本</span><b>${esc(APP_VERSION)}</b></div>
          <div class="diag-row"><span>Android / SDK</span><b>${esc(dev.androidVersion || '未知')} / ${dev.sdkInt ?? '—'}</b></div>
          <div class="diag-row"><span>机型</span><b>${esc(`${dev.manufacturer || ''} ${dev.model || ''}`.trim() || '未知')}</b></div>
          <div class="diag-row"><span>CPU 架构</span><b>${esc(dev.abi || '未知')}</b></div>
          <div class="diag-row"><span>RAM 可用 / 总量</span><b>${Math.round((mem.availMem || 0) / 1048576)} / ${Math.round((mem.totalMem || 0) / 1048576)} MB</b></div>
          <div class="diag-row"><span>当前模型</span><b>${esc(modelName)}</b></div>
          <div class="diag-row"><span>模型状态</span><b>${esc(status?.stateLabel || status?.state || '未知')}</b></div>
          <div class="diag-row"><span>请求模式 / 实际后端</span><b>${esc(status?.backendMode || '—')} / ${esc(status?.backend || '—')}</b></div>
          <div class="diag-row"><span>Vulkan / 设备</span><b>${info.vulkanCompiled ? esc(info.vulkanApiVersion || '已编译') : '未编译'} / ${esc(info.gpuDevice || status?.gpuDevice || '未检测到')}</b></div>
          <div class="diag-row"><span>GPU offload 层</span><b>${status?.gpuLayersEffective ?? 0} / ${status?.modelLayers || 0}</b></div>
          <div class="diag-row"><span>Context / 线程 / Batch</span><b>${status?.contextSize || '—'} / ${status?.threads || '—'} / ${status?.batchSize || '—'}</b></div>
          <div class="diag-row"><span>GPU 回退</span><b>${status?.gpuFallback ? '是' : '否'}</b></div>
          ${status?.gpuFallbackReason ? `<div class="diag-detail">回退原因：${esc(status.gpuFallbackReason)}</div>` : ''}
          ${status?.lastErrorCode ? `<div class="diag-row"><span>最近错误</span><b>${esc(status.lastErrorCode)}</b></div>` : ''}
          ${status?.lastErrorMessage ? `<div class="diag-detail">${esc(status.lastErrorMessage)}</div>` : ''}
          ${lastErrorText && lastErrorText !== '{}' ? `<div class="diag-detail mono">${esc(lastErrorText)}</div>` : ''}
          ${diag?.error ? `<div class="diag-detail bad">诊断读取失败：${esc(diag.error)}</div>` : ''}
        </div>

        <div class="settings-title">日志（${stats.count} 条，错误 ${stats.errors} 条）</div>
        <div class="card diag-log-card">
          ${logs.length ? logs.map((item) => `<div class="diag-log-line ${item.level === 'ERROR' || item.level === 'FATAL' ? 'bad' : ''}">${esc(formatLogLine(item))}</div>`).join('')
            : '<div class="muted">还没有日志。发送一次消息或重新测试后会记录。</div>'}
        </div>

        <div class="diag-actions">
          <button class="mini-chip" type="button" data-action="toggle">${expanded ? '收起日志' : '查看完整日志'}</button>
          <button class="mini-chip" type="button" data-action="copy">复制日志</button>
          <button class="mini-chip" type="button" data-action="export">导出日志</button>
          <button class="mini-chip" type="button" data-action="test" ${busy ? 'disabled' : ''}>重新测试</button>
          <button class="mini-chip" type="button" data-action="chat">打开 AI 聊天</button>
          <button class="mini-chip" type="button" data-action="models">查看模型状态</button>
          <button class="mini-chip danger" type="button" data-action="clear">清除日志</button>
        </div>
        <div class="muted diag-note">日志不记录聊天正文与 Prompt 全文，只记录长度、token、后端与错误详情；最多保留 1500 条。</div>
      </div>
    `;

    app.root.querySelector('[data-action="back"]')?.addEventListener('click', () => app.navigate('settings'));
    app.root.querySelector('[data-action="toggle"]')?.addEventListener('click', () => {
      expanded = !expanded;
      render();
    });
    app.root.querySelector('[data-action="copy"]')?.addEventListener('click', async () => {
      const text = buildExportText();
      try {
        await navigator.clipboard.writeText(text);
        toast('日志已复制');
      } catch (err) {
        toast('复制失败，请使用导出');
      }
    });
    app.root.querySelector('[data-action="export"]')?.addEventListener('click', exportLogs);
    app.root.querySelector('[data-action="clear"]')?.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '清除诊断日志？',
        message: '只删除本机诊断日志，不影响聊天记录、学习数据和模型文件。',
        confirmText: '清除',
        danger: true,
      });
      if (!ok) return;
      clearLogs();
      toast('已清除诊断日志');
      render();
    });
    app.root.querySelector('[data-action="test"]')?.addEventListener('click', runTest);
    app.root.querySelector('[data-action="chat"]')?.addEventListener('click', async () => {
      const { openAiAssistant } = await import('./aiAssistant.js');
      openAiAssistant(app);
    });
    app.root.querySelector('[data-action="models"]')?.addEventListener('click', () => app.navigate('models'));
  }

  function buildExportText() {
    const dev = diag?.device || {};
    return buildDiagnosticText({
      appVersion: APP_VERSION,
      system: {
        androidVersion: dev.androidVersion,
        sdkInt: dev.sdkInt,
        model: dev.model,
        manufacturer: dev.manufacturer,
        abi: dev.abi,
      },
      status: status || {},
      backendInfo: diag?.backendInfo || {},
      memory: diag?.memory || {},
      extra: diag?.lastErrorDetail ? `lastErrorDetail=${JSON.stringify(diag.lastErrorDetail)}` : '',
    });
  }

  async function exportLogs() {
    const text = buildExportText();
    const bytes = new Blob([text]).size;
    if (bytes > 4 * 1024 * 1024) {
      toast('日志超过 4MB，请先清除日志');
      return;
    }
    const ok = await confirmDialog({
      title: '导出诊断日志？',
      message: `文件约 ${Math.round(bytes / 1024)} KB，将通过系统分享保存。`,
      confirmText: '导出',
    });
    if (!ok) return;
    try {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const filename = `qibianci-diag-${stamp}.txt`;
      const res = await Filesystem.writeFile({
        path: filename,
        data: text,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      try {
        await Share.share({
          title: '七遍词诊断日志',
          text: '七遍词诊断日志',
          files: [res.uri],
          dialogTitle: '导出诊断日志',
        });
        logEvent({ level: 'INFO', tag: 'Diagnostics', stage: 'LOG_EXPORTED', message: filename });
      } finally {
        try {
          await Filesystem.deleteFile({ path: filename, directory: Directory.Cache });
        } catch (cleanupErr) {
          // 临时文件清理失败不影响日志导出结果
        }
      }
    } catch (err) {
      toast(err?.message || '导出失败，可先复制日志');
    }
  }

  async function runTest() {
    if (busy) return;
    if (!status?.loaded) {
      toast('请先在模型中心加载模型');
      return;
    }
    busy = true;
    logEvent({ level: 'INFO', tag: 'Diagnostics', stage: 'DIAGNOSTIC_TEST_START', message: '开始诊断推理' });
    toast('开始诊断推理（固定 32 token）…');
    try {
      const res = await generateWithLocalModel({
        prompt: buildDiagnosticTestPrompt(status?.contextSize),
        modelId: status?.modelId || '',
        maxTokens: 32,
        temperature: 0.2,
        topP: 0.9,
        topK: 40,
        repeatPenalty: 1.05,
        requestId: createRequestId('diag'),
        firstTokenTimeoutMs: 120000,
        idleTimeoutMs: 120000,
      });
      if (res.ok && res.text) {
        const st = res.stats || {};
        logEvent({
          level: 'INFO',
          tag: 'Diagnostics',
          stage: 'DIAGNOSTIC_TEST_OK',
          message: '诊断推理成功',
          details: {
            tokens: st.tokens || 0,
            firstTokenMs: st.firstTokenMs || -1,
            decodeTps: st.decodeTokensPerSecond || 0,
            backend: st.backend || status?.backend || '',
          },
        });
        toast(`诊断成功：${st.tokens || 0} tokens，${st.decodeTokensPerSecond ? st.decodeTokensPerSecond.toFixed(1) + ' tok/s' : '速度未知'}`);
      } else {
        logEvent({
          level: 'ERROR',
          tag: 'Diagnostics',
          stage: res.stage || 'DIAGNOSTIC_TEST_FAILED',
          code: res.code || 'GEN_FAILED',
          message: res.message || '诊断推理失败',
          details: res.details || '',
        });
        toast(`诊断失败：${res.code || 'GEN_FAILED'} · ${res.message || ''}`);
      }
    } catch (err) {
      logEvent({
        level: 'ERROR',
        tag: 'Diagnostics',
        stage: 'DIAGNOSTIC_TEST_FAILED',
        code: err?.code || 'GEN_FAILED',
        message: err?.message || '诊断推理异常',
      });
      toast(err?.message || '诊断失败');
    } finally {
      busy = false;
      await load();
      render();
    }
  }

  await load();
  await render();
}
