import { getLlmStatus, getLlmSystemInfo } from '../platform/llm/localLlm.js';
import { listModels } from '../platform/llm/modelManager.js';
import { listGenerations, summarizeGenerations, clearGenerations } from '../data/aiPerf.js';
import { formatBytes } from '../core/modelCatalog.js';
import { getSettings, saveSettings } from '../data/settings.js';
import { esc, toast, confirmDialog } from './dom.js';

function ms(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return '—';
  return n >= 1000 ? `${(n / 1000).toFixed(1)}s` : `${Math.round(n)}ms`;
}

function time(ts) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function thermalLabel(status) {
  if (status == null || status < 0) return '系统未提供（Android 10 以下）';
  const labels = ['正常', '轻微', '中等', '较重（建议降低负载）', '严重', '紧急', '关机保护'];
  return labels[status] || `状态 ${status}`;
}

export async function renderAiPerformance(app) {
  const [llm, info, list, settings] = await Promise.all([
    getLlmStatus(),
    getLlmSystemInfo(),
    listModels(),
    getSettings(),
  ]);
  const advanced = !!settings.aiShowPerf;
  const records = listGenerations().slice().reverse();
  const summary = summarizeGenerations();
  const loaded = (list.models || []).find((m) => m.loaded);
  const mem = info?.memory || {};

  app.root.innerHTML = `
    <div class="page ai-perf-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">AI 性能统计</div>
        <div class="topbar-spacer"></div>
      </header>

      <div class="card perf-summary">
        <div class="perf-grid">
          <div><b>${summary.count}</b><small>记录次数</small></div>
          <div><b>${summary.avgTps ? summary.avgTps.toFixed(1) : '—'}</b><small>平均 tok/s</small></div>
          <div><b>${summary.avgFirstTokenMs ? Math.round(summary.avgFirstTokenMs) + 'ms' : '—'}</b><small>平均首字延迟</small></div>
          <div><b>${summary.avgTokens ? Math.round(summary.avgTokens) : '—'}</b><small>平均输出 tokens</small></div>
        </div>
        <div class="muted">只统计本机真实生成结果；没有记录时不显示任何估算值。</div>
      </div>

      <div class="settings-title">当前运行环境</div>
      <div class="card settings-card">
        <div class="perf-row"><span>模型</span><b>${esc(loaded?.name || llm?.modelName || '未加载')}</b></div>
        <div class="perf-row"><span>状态</span><b>${esc(llm?.stateLabel || llm?.state || '空闲')}</b></div>
        <div class="perf-row"><span>推理后端</span><b>${esc(llm?.backend || 'CPU')}</b></div>
        <div class="perf-row"><span>上下文</span><b>${llm?.contextSize || '—'}</b></div>
        <div class="perf-row"><span>线程 / GPU 层（实际）</span><b>${llm?.threads || '—'} / ${llm?.gpuLayersEffective ?? 0}</b></div>
        <div class="perf-row"><span>后端模式</span><b>${esc(llm?.backendMode || '—')}</b></div>
        <div class="perf-row"><span>Vulkan / GPU 设备</span><b>${llm?.vulkanCompiled ? '已编译' : '未编译'} / ${esc(llm?.gpuDevice || '未检测到')}</b></div>
        <div class="perf-row"><span>可用内存</span><b>${formatBytes(mem.availMem)} / ${formatBytes(mem.totalMem)}</b></div>
        <div class="perf-row"><span>设备温度状态</span><b>${thermalLabel(mem.thermalStatus)}</b></div>
        <div class="perf-row"><span>校验来源</span><b>${esc(llm?.verificationSource || 'unknown')}</b></div>
        <div class="perf-row"><span>官方真实性</span><b>${llm?.authenticityProven ? '官方下载且哈希匹配' : '未证明'}</b></div>
      </div>

      <div class="settings-group">
        <div class="settings-title">显示模式</div>
        <div class="card settings-card">
          <label class="check-row">
            <input type="checkbox" data-advanced ${advanced ? 'checked' : ''} />
            <span><b>高级性能信息</b><small>显示原生构建信息、内存明细与每条记录的后端参数</small></span>
          </label>
        </div>
      </div>

      ${advanced ? `
        <div class="settings-title">原生信息</div>
        <div class="card settings-card">
          <div class="muted mono perf-native">${esc(info?.systemInfo || '未获取')}</div>
          <div class="perf-row"><span>Java 堆上限</span><b>${formatBytes(mem.javaMaxMemory)}</b></div>
          <div class="perf-row"><span>Java 已用</span><b>${formatBytes((mem.javaTotalMemory || 0) - (mem.javaFreeMemory || 0))}</b></div>
        </div>
      ` : ''}

      <div class="settings-title">最近生成</div>
      <div class="perf-list">
        ${records.length ? records.map((r) => `
          <div class="card perf-item">
            <div class="perf-item-head">
              <b>${r.tokens} tokens · ${Number(r.tokensPerSecond || 0).toFixed(1)} tok/s</b>
              <small>${time(r.at)}</small>
            </div>
            <div class="muted">
              首字 ${ms(r.firstTokenMs)} · 总时长 ${ms(r.elapsedMs)} · 输入 ${r.promptTokens || '—'} tokens
              ${r.decodeTokensPerSecond ? ` · 生成 ${Number(r.decodeTokensPerSecond).toFixed(1)} tok/s` : ''}
              ${r.promptTokensPerSecond ? ` · Prompt ${Number(r.promptTokensPerSecond).toFixed(1)} tok/s` : ''}
              · ${esc(r.modelName || r.modelId || '未知模型')}${r.cancelled ? ' · 已停止' : ''}
            </div>
            ${advanced ? `<div class="muted mono">backend=${esc(r.backend || '—')} mode=${esc(r.backendMode || '—')} ctx=${r.contextSize || '—'} gpuLayers=${r.gpuLayers || 0} threads=${r.threads || '—'}</div>` : ''}
          </div>
        `).join('') : '<div class="muted">还没有生成记录。先在 AI 助手里完成一次回复。</div>'}
      </div>

      <div class="card settings-card">
        <button class="mini-chip danger" type="button" data-action="clear" ${records.length ? '' : 'disabled'}>清空性能记录</button>
      </div>
    </div>
  `;

  app.root.querySelector('[data-action="back"]')?.addEventListener('click', () => app.navigate('settings'));
  app.root.querySelector('[data-advanced]')?.addEventListener('change', async (e) => {
    await saveSettings({ aiShowPerf: e.target.checked });
    app.refresh();
  });
  app.root.querySelector('[data-action="clear"]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '清空性能记录？',
      message: '只删除本机统计记录，不影响聊天和学习数据。',
      confirmText: '清空',
      danger: true,
    });
    if (!ok) return;
    clearGenerations();
    toast('已清空性能记录');
    app.refresh();
  });
}
