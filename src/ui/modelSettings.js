import {
  MODEL_INFO,
  getModelStatus,
  getModelStorage,
  downloadModel,
  pauseModelDownload,
  cancelModelDownload,
  deleteModel,
  importModelFile,
  verifyModel,
  addModelListeners,
  isModelManagerSupported,
} from '../platform/llm/modelManager.js';
import { getLlmStatus, loadLocalModel, unloadLocalModel } from '../platform/llm/localLlm.js';
import { esc, toast, confirmDialog } from './dom.js';

function mb(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '未知';
  return (n / 1024 / 1024).toFixed(0);
}

function statusLine(status, llm) {
  if (!status?.supported) return '当前环境不支持模型下载，请在 Android APP 中使用';
  if (status.verified) {
    return llm?.loaded
      ? `模型已加载 · ${llm.backend || 'CPU'} · 上下文 ${llm.contextSize || 2048}`
      : '模型已安装并通过 SHA-256 校验，尚未加载';
  }
  if (status.downloading) return '正在下载模型…';
  if (status.exists) return '模型文件存在但未通过校验，请重新校验或删除';
  return '模型未安装';
}

export async function modelSettingsHtml() {
  const [status, llm, storage] = await Promise.all([
    getModelStatus(),
    getLlmStatus(),
    getModelStorage(),
  ]);
  const supported = isModelManagerSupported();
  const percent = status.expectedSize ? Math.min(100, Math.round((Number(status.downloadedBytes || status.partBytes || 0) / status.expectedSize) * 100)) : 0;
  return `
    <div class="settings-group">
      <div class="settings-title">本地 AI 模型</div>
      <div class="card settings-card">
        <div class="setting-row model-head">
          <div class="setting-text">
            <b>${esc(MODEL_INFO.name)}</b>
            <small>${esc(MODEL_INFO.fileName)} · ${mb(MODEL_INFO.size)} MB · ${esc(MODEL_INFO.license)}</small>
          </div>
          <span class="mini-chip">${status.verified ? '已校验' : '未安装'}</span>
        </div>
        <div class="muted model-status" data-model-status>${esc(statusLine(status, llm))}</div>
        <div class="muted model-meta">可用空间 ${mb(storage.freeBytes)} MB · 模型约 ${mb(MODEL_INFO.size)} MB · 来源 ${esc(MODEL_INFO.repo)}</div>
        ${status.downloading || status.partBytes > 0 ? `
          <div class="model-progress">
            <div class="model-progress-track"><div class="model-progress-fill" data-model-fill style="width:${percent}%"></div></div>
            <div class="muted" data-model-progress-text>${percent}% · ${mb(status.downloadedBytes || status.partBytes)} / ${mb(MODEL_INFO.size)} MB</div>
          </div>
        ` : ''}
        <div class="model-actions">
          <button class="mini-chip" type="button" data-model-download>${status.partBytes > 0 ? '继续下载' : '下载模型'}</button>
          <button class="mini-chip" type="button" data-model-pause>暂停</button>
          <button class="mini-chip" type="button" data-model-cancel>取消下载</button>
          <button class="mini-chip" type="button" data-model-import>从文件导入</button>
          <button class="mini-chip" type="button" data-model-verify>校验 SHA-256</button>
          <button class="mini-chip" type="button" data-model-load>加载模型</button>
          <button class="mini-chip" type="button" data-model-unload>卸载模型</button>
          <button class="mini-chip danger" type="button" data-model-delete>删除模型</button>
        </div>
        <div class="key-warn">
          模型不打包进 APK，只保存在应用私有目录；不写入 IndexedDB，也不进入学习数据备份。
          下载约 ${mb(MODEL_INFO.size)} MB，建议使用 Wi-Fi。真机推理需要至少 8GB 可用内存。
        </div>
        ${supported ? '' : '<div class="key-warn">浏览器环境只显示界面；下载、导入和推理需安装 Android APK。</div>'}
      </div>
    </div>
  `;
}

export async function wireModelSettings(app) {
  let modelListener;
  const refresh = async () => {
    if (app.getRoute() === 'settings') await app.refresh();
  };
  modelListener = await addModelListeners({
    onProgress: (event) => {
      const status = event || {};
      const text = app.root.querySelector('[data-model-progress-text]');
      const fill = app.root.querySelector('[data-model-fill]');
      const expected = Number(status.expectedSize) || MODEL_INFO.size;
      const downloaded = Number(status.downloadedBytes || status.partBytes || 0);
      const percent = expected ? Math.min(100, Math.round((downloaded / expected) * 100)) : 0;
      if (text) text.textContent = `${percent}% · ${mb(downloaded)} / ${mb(expected)} MB`;
      if (fill) fill.style.width = `${percent}%`;
      const line = app.root.querySelector('[data-model-status]');
      if (line) line.textContent = status.stage === 'verifying' ? '正在校验 SHA-256…' : '正在下载模型…';
    },
    onDone: () => { toast('模型下载完成并通过校验'); refresh(); },
    onPaused: () => { toast('模型下载已暂停，可继续'); refresh(); },
    onError: (event) => { toast(event?.message || '模型下载失败'); refresh(); },
  });
  // settings 页已注册其他 cleanup（如 TTS 批量下载），这里串联而不是覆盖。
  const prevCleanup = app.cleanup;
  app.setCleanup?.(async () => {
    modelListener?.remove?.();
    await prevCleanup?.();
  });

  app.root.querySelector('[data-model-download]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '下载本地 AI 模型？',
      message: `将下载约 ${mb(MODEL_INFO.size)} MB 的 Qwen2.5-7B-Instruct Q4_K_M，建议使用 Wi-Fi。下载完成后会校验 SHA-256。`,
      confirmText: '开始下载',
    });
    if (!ok) return;
    const res = await downloadModel();
    toast(res.ok ? '已开始下载' : (res.message || '下载失败'));
    await refresh();
  });
  app.root.querySelector('[data-model-pause]')?.addEventListener('click', async () => {
    const res = await pauseModelDownload();
    toast(res.ok ? '正在暂停…' : (res.message || '暂停失败'));
  });
  app.root.querySelector('[data-model-cancel]')?.addEventListener('click', async () => {
    const res = await cancelModelDownload();
    toast(res.ok ? '已取消下载' : (res.message || '取消失败'));
    await refresh();
  });
  app.root.querySelector('[data-model-import]')?.addEventListener('click', async () => {
    toast('请选择 Qwen2.5-7B-Instruct-Q4_K_M.gguf');
    const res = await importModelFile();
    if (!res.ok) toast(res.message || '导入失败');
    else toast('模型导入并通过校验');
    await refresh();
  });
  app.root.querySelector('[data-model-verify]')?.addEventListener('click', async () => {
    toast('正在校验，大文件需要一些时间…');
    const res = await verifyModel();
    toast(res.ok && res.status?.verified ? 'SHA-256 校验通过' : (res.message || '校验失败'));
    await refresh();
  });
  app.root.querySelector('[data-model-load]')?.addEventListener('click', async () => {
    const status = await getModelStatus();
    if (!status.verified) {
      toast('请先下载或导入模型，并通过 SHA-256 校验');
      return;
    }
    toast('正在加载模型，可能需要几十秒…');
    const res = await loadLocalModel({ path: status.path, nCtx: 2048, nGpuLayers: 0, nThreads: 4 });
    toast(res.ok ? '模型已加载（CPU 模式）' : (res.message || '加载失败'));
    await refresh();
  });
  app.root.querySelector('[data-model-unload]')?.addEventListener('click', async () => {
    const res = await unloadLocalModel();
    toast(res.ok ? '模型已卸载' : (res.message || '卸载失败'));
    await refresh();
  });
  app.root.querySelector('[data-model-delete]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '删除本地模型？',
      message: '删除后需要重新下载约 4.4GB 文件；学习数据不受影响。',
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;
    const res = await deleteModel();
    toast(res.ok ? '模型已删除' : (res.message || '删除失败'));
    await refresh();
  });
}
