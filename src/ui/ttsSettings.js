import { getSettings, saveSettings } from '../data/settings.js';
import { esc, toast, openSheet } from './dom.js';
import {
  getBaiduKeys,
  saveBaiduKeys,
  getAccessToken,
  speakText,
  downloadTtsTexts,
} from '../platform/baiduTts.js';
import { collectAllTexts, collectBankTexts } from '../platform/ttsBulk.js';
import { getTtsStats, clearTtsCache } from '../data/ttsCache.js';

const PER_OPTIONS = [
  { value: 0, label: '度小美（女声，per=0）' },
  { value: 1, label: '度小宇（男声，per=1）' },
  { value: 3, label: '度逍遥基础（per=3）' },
  { value: 4, label: '度丫丫（童声，per=4）' },
];

function formatMb(bytes) {
  return (Number(bytes || 0) / 1024 / 1024).toFixed(1);
}

function perLabel(per) {
  return PER_OPTIONS.find((o) => Number(o.value) === Number(per))?.label || `自定义 per=${per}`;
}

function sliderRow(key, label, value) {
  return `
    <div class="tts-slider-row">
      <span>${label}</span>
      <input type="range" min="0" max="15" step="1" value="${Number(value)}" data-tts-range="${key}" />
      <b data-tts-value="${key}">${Number(value)}</b>
    </div>
  `;
}

export async function ttsSettingsHtml(settings) {
  const keys = await getBaiduKeys();
  const stats = await getTtsStats();
  const per = Number(settings.ttsPer) || 0;
  const isPreset = PER_OPTIONS.some((o) => o.value === per);
  const custom = !!settings.ttsCustomPer || !isPreset;

  return `
    <div class="settings-group">
      <div class="settings-title">发音</div>
      <div class="card settings-card tts-card">
        <div class="tts-key-head">
          <b>百度语音合成</b>
          <button class="tts-show-keys" type="button" data-tts-show-keys>显示密钥</button>
        </div>
        <div class="tts-key-hint">在百度智能云控制台创建「语音合成」应用后，把 API Key / Secret Key 填在这里。密钥只保存在本机，不写入源码。</div>
        <input class="text-input tts-input" type="password" data-tts-key="apiKey" placeholder="API Key" value="${esc(keys.apiKey)}" autocomplete="off" />
        <input class="text-input tts-input" type="password" data-tts-key="secretKey" placeholder="Secret Key" value="${esc(keys.secretKey)}" autocomplete="off" />
        <div class="tts-inline-btns">
          <button class="mini-chip" type="button" data-tts-test>保存并测试连接</button>
          <button class="mini-chip" type="button" data-tts-audition>试听 apple</button>
        </div>

        <div class="tts-field">
          <span>发音人</span>
          <select class="tts-select" data-tts-per>
            ${PER_OPTIONS.map((o) => `<option value="${o.value}" ${per === o.value && !custom ? 'selected' : ''}>${o.label}</option>`).join('')}
            <option value="custom" ${custom ? 'selected' : ''}>自定义 per 值</option>
          </select>
        </div>
        <div class="tts-field ${custom ? '' : 'hidden'}" data-tts-custom-wrap>
          <span>自定义 per</span>
          <input class="tts-number" type="number" min="0" max="9" step="1" data-tts-custom value="${per}" />
        </div>
        ${sliderRow('ttsSpd', '语速 spd', settings.ttsSpd)}
        ${sliderRow('ttsPit', '音调 pit', settings.ttsPit)}
        ${sliderRow('ttsVol', '音量 vol', settings.ttsVol)}

        <div class="tts-cache-line">
          <span>已缓存发音 <b data-tts-count>${stats.count}</b> 个 · 占用 <b data-tts-size>${formatMb(stats.bytes)}</b> MB</span>
        </div>
        <div class="tts-inline-btns">
          <button class="mini-chip" type="button" data-tts-clear>清理发音缓存</button>
          <button class="mini-chip" type="button" data-tts-download-current>下载当前词库的全部发音</button>
          <button class="mini-chip" type="button" data-tts-download-all>下载所有词库的发音</button>
        </div>
        <div class="tts-progress" data-tts-progress hidden>
          <div class="tts-progress-text" data-tts-progress-text></div>
          <div class="tts-inline-btns">
            <button class="mini-chip" type="button" data-tts-pause>暂停</button>
            <button class="mini-chip" type="button" data-tts-cancel>取消</button>
          </div>
        </div>
      </div>
      <div class="muted settings-note">换发音人或参数后相当于换一套缓存，旧音色缓存会保留。导出备份默认包含发音缓存、不包含密钥。</div>
    </div>
  `;
}

async function readForm(app) {
  const apiKey = app.root.querySelector('[data-tts-key="apiKey"]')?.value?.trim() || '';
  const secretKey = app.root.querySelector('[data-tts-key="secretKey"]')?.value?.trim() || '';
  const perSelect = app.root.querySelector('[data-tts-per]')?.value || '0';
  const customPer = Number(app.root.querySelector('[data-tts-custom]')?.value);
  const per = perSelect === 'custom' ? (Number.isFinite(customPer) ? customPer : 0) : Number(perSelect);
  const spd = Number(app.root.querySelector('[data-tts-range="ttsSpd"]')?.value ?? 5);
  const pit = Number(app.root.querySelector('[data-tts-range="ttsPit"]')?.value ?? 5);
  const vol = Number(app.root.querySelector('[data-tts-range="ttsVol"]')?.value ?? 5);
  return {
    apiKey, secretKey, per, spd, pit, vol,
    ttsCustomPer: perSelect === 'custom',
  };
}

async function refreshStats(app) {
  const stats = await getTtsStats();
  const count = app.root.querySelector('[data-tts-count]');
  const size = app.root.querySelector('[data-tts-size]');
  if (count) count.textContent = String(stats.count);
  if (size) size.textContent = formatMb(stats.bytes);
}

function confirmDownload(app, { title, texts, label }) {
  const settings = app.__ttsSettings || {};
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="sheet-info">
      <div class="sheet-kv"><span>范围</span><b>${esc(label)}</b></div>
      <div class="sheet-kv"><span>数量</span><b>${texts.length} 条</b></div>
      <div class="sheet-kv"><span>音色</span><b>${esc(perLabel(settings.ttsPer))}</b></div>
      <div class="sheet-kv"><span>参数</span><b>spd ${settings.ttsSpd} · pit ${settings.ttsPit} · vol ${settings.ttsVol}</b></div>
    </div>
    <p class="dialog-message">换音色后需要重新下载，旧音色的缓存仍会保留。建议先试听 apple 再批量下载，避免白白消耗额度。</p>
  `;
  const sheet = openSheet({
    title,
    body,
    footer: `
      <button class="btn-ghost" type="button" data-close>取消</button>
      <button class="btn-primary" type="button" data-start>开始下载</button>
    `,
  });
  const audition = document.createElement('button');
  audition.className = 'ghost-btn wide';
  audition.type = 'button';
  audition.textContent = '先试听 apple';
  audition.style.marginTop = '10px';
  audition.addEventListener('click', async () => {
    const res = await speakText('apple', { params: settings });
    toast(res.ok ? '正在试听 apple' : (res.message || '试听失败'));
  });
  body.appendChild(audition);
  sheet.footer.querySelector('[data-close]').addEventListener('click', () => sheet.close());
  sheet.footer.querySelector('[data-start]').addEventListener('click', () => {
    sheet.close();
    startDownload(app, texts, label);
  });
}

let bulkState = null;

async function startDownload(app, texts, label) {
  if (bulkState) {
    toast('已有下载任务在进行');
    return;
  }
  bulkState = { cancelled: false };
  const progress = app.root.querySelector('[data-tts-progress]');
  const textEl = app.root.querySelector('[data-tts-progress-text]');
  const pause = app.root.querySelector('[data-tts-pause]');
  const cancel = app.root.querySelector('[data-tts-cancel]');
  if (progress) progress.hidden = false;
  const stop = () => {
    if (bulkState) bulkState.cancelled = true;
    toast('已暂停，已下载的发音会保留');
  };
  pause?.addEventListener('click', stop);
  cancel?.addEventListener('click', stop);
  app.setCleanup(() => {
    if (bulkState) bulkState.cancelled = true;
    bulkState = null;
  });

  const settings = app.__ttsSettings || await getSettings();
  const res = await downloadTtsTexts(texts, {
    params: settings,
    state: bulkState,
    onProgress: ({ done, total, failed, downloaded, already }) => {
      if (textEl) {
        textEl.textContent = `${label}：${done} / ${total} · 新下载 ${downloaded} · 已有 ${already} · 失败 ${failed}`;
      }
    },
  });
  bulkState = null;
  if (textEl) {
    const stoppedText = res.stopped === 'quota'
      ? '（额度/权限错误已停止）'
      : (res.stopped === 'cancelled' ? '（已暂停）' : '');
    textEl.textContent = `完成：${res.done} / ${res.total} · 新下载 ${res.downloaded} · 已有 ${res.already} · 失败 ${res.failed} ${stoppedText}`;
  }
  await refreshStats(app);
  if (res.stopped === 'quota') {
    toast(res.message || '额度或权限错误，下载已停止');
  } else if (res.failed) {
    toast(`下载结束，${res.failed} 条失败`);
  } else if (!res.stopped) {
    toast('发音下载完成');
  }
}

export async function wireTtsSettings(app) {
  const settings = await getSettings();
  app.__ttsSettings = settings;

  app.root.querySelector('[data-tts-show-keys]')?.addEventListener('click', (e) => {
    const inputs = app.root.querySelectorAll('[data-tts-key]');
    const show = inputs[0]?.type === 'password';
    inputs.forEach((input) => { input.type = show ? 'text' : 'password'; });
    e.currentTarget.textContent = show ? '隐藏密钥' : '显示密钥';
  });

  app.root.querySelectorAll('[data-tts-range]').forEach((input) => {
    const key = input.dataset.ttsRange;
    const valueEl = app.root.querySelector(`[data-tts-value="${key}"]`);
    input.addEventListener('input', () => {
      if (valueEl) valueEl.textContent = input.value;
    });
    input.addEventListener('change', async () => {
      await saveSettings({ [key]: Number(input.value) });
      app.__ttsSettings = await getSettings();
    });
  });

  app.root.querySelector('[data-tts-per]')?.addEventListener('change', async (e) => {
    const custom = e.target.value === 'custom';
    const patch = custom
      ? { ttsCustomPer: true }
      : { ttsCustomPer: false, ttsPer: Number(e.target.value) };
    await saveSettings(patch);
    app.__ttsSettings = await getSettings();
    app.refresh();
  });

  app.root.querySelector('[data-tts-custom]')?.addEventListener('change', async (e) => {
    const value = Math.max(0, Math.min(9, Math.floor(Number(e.target.value) || 0)));
    e.target.value = value;
    await saveSettings({ ttsPer: value, ttsCustomPer: true });
    app.__ttsSettings = await getSettings();
  });

  app.root.querySelector('[data-tts-test]')?.addEventListener('click', async () => {
    const form = await readForm(app);
    await saveBaiduKeys(form.apiKey, form.secretKey);
    await saveSettings({
      ttsPer: form.per,
      ttsSpd: form.spd,
      ttsPit: form.pit,
      ttsVol: form.vol,
      ttsCustomPer: form.ttsCustomPer,
    });
    app.__ttsSettings = await getSettings();
    if (!form.apiKey || !form.secretKey) {
      toast('请先填写 API Key 和 Secret Key');
      return;
    }
    try {
      await getAccessToken({ force: true });
      toast('连接成功');
    } catch (err) {
      toast(err.message || '连接失败');
    }
  });

  app.root.querySelector('[data-tts-audition]')?.addEventListener('click', async () => {
    const form = await readForm(app);
    const params = { ttsPer: form.per, ttsSpd: form.spd, ttsPit: form.pit, ttsVol: form.vol };
    const res = await speakText('apple', { params });
    toast(res.ok ? '正在播放 apple' : (res.message || '试听失败'));
  });

  app.root.querySelector('[data-tts-clear]')?.addEventListener('click', async () => {
    const settingsNow = await getSettings();
    const body = document.createElement('div');
    body.innerHTML = `
      <p class="dialog-message">清理后播放会重新联网下载并消耗额度。</p>
      <button class="action-row" type="button" data-kind="other"><span>只清理非当前音色的缓存</span><span class="chev">›</span></button>
      <button class="action-row danger" type="button" data-kind="all"><span>清理全部发音缓存</span><span class="chev">›</span></button>
    `;
    const sheet = openSheet({ title: '清理发音缓存', body });
    body.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-kind]');
      if (!btn) return;
      const all = btn.dataset.kind === 'all';
      const n = await clearTtsCache({ currentPer: all ? null : Number(settingsNow.ttsPer) });
      sheet.close();
      toast(`已清理 ${n} 个发音缓存`);
      await refreshStats(app);
    });
  });

  app.root.querySelector('[data-tts-download-current]')?.addEventListener('click', async () => {
    const settingsNow = await getSettings();
    app.__ttsSettings = settingsNow;
    const bankId = await app.getCurrentBankId();
    if (!bankId) {
      toast('还没有词库');
      return;
    }
    const texts = await collectBankTexts(bankId);
    if (!texts.length) {
      toast('当前词库没有可下载的词');
      return;
    }
    confirmDownload(app, { title: '下载当前词库发音', texts, label: '当前词库' });
  });

  app.root.querySelector('[data-tts-download-all]')?.addEventListener('click', async () => {
    const settingsNow = await getSettings();
    app.__ttsSettings = settingsNow;
    const texts = await collectAllTexts();
    if (!texts.length) {
      toast('还没有可下载的词');
      return;
    }
    confirmDownload(app, { title: '下载所有词库发音', texts, label: '所有词库' });
  });
}
