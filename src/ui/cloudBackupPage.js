import { esc, toast, confirmDialog, openSheet } from './dom.js';
import { estimateBackupSize } from '../platform/backup.js';
import { countDict } from '../data/dict.js';
import { isWebDavSupported, DEFAULT_WEBDAV_URL, DEFAULT_WEBDAV_DIR } from '../platform/webdav.js';
import {
  getCloudBackupConfig,
  saveCloudBackupConfig,
  getCloudBackupState,
  testCloudBackupConnection,
  runCloudBackupNow,
  listCloudSnapshots,
  pinCloudSnapshot,
  deleteCloudSnapshot,
  restoreCloudSnapshot,
  normalizeRetentionCount,
  getCloudDictMeta,
  uploadCloudDict,
  restoreCloudDict,
  deleteCloudDict,
} from '../platform/cloudBackup.js';
import { dateKey } from '../core/dates.js';
import { now } from '../core/clock.js';

const RETENTION_PRESETS = [
  { value: 7, label: '7 次' },
  { value: 30, label: '30 次' },
  { value: 90, label: '90 次' },
  { value: 365, label: '一年' },
  { value: 0, label: '永久保存' },
];

function formatSize(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function formatTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return '—';
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function retentionSummary(count) {
  const n = normalizeRetentionCount(count);
  if (n === 0) return '永久保存（不自动清理）';
  if (n === 365) return '保留最近 365 次（约一年）';
  return `保留最近 ${n} 次每日快照`;
}

export async function renderCloudBackup(app) {
  const [config, state] = await Promise.all([getCloudBackupConfig(), getCloudBackupState()]);
  const today = dateKey(now());
  const native = isWebDavSupported();
  let snapshots = [];
  let listError = '';
  let listLoaded = false;
  let localDictCount = await countDict().catch(() => 0);
  let cloudDictMeta = null;

  app.root.innerHTML = `
    <div class="page cloud-backup-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">云端自动备份</div>
        <div class="topbar-spacer"></div>
      </header>

      <div class="card cb-status-card">
        <div class="cb-status-top">
          <div>
            <div class="cb-status-title" id="cb-status-title"></div>
            <div class="muted cb-status-sub" id="cb-status-sub"></div>
          </div>
          <span class="chip" id="cb-status-chip"></span>
        </div>
        <div class="cb-stats-grid">
          <div class="cb-stat-item">
            <span class="cb-stat-label">预计单次全盘包</span>
            <b id="cb-est-size">计算中…</b>
          </div>
          <div class="cb-stat-item">
            <span class="cb-stat-label">预计月上传流量</span>
            <b id="cb-est-month">计算中…</b>
          </div>
        </div>
        <div class="cb-warn-line" id="cb-quota-warn" hidden>
          预计每月上传超过 800 MB，接近坚果云免费版 1 GB/月上限；可关注音频缓存增长。
        </div>
        <div class="cb-warn-line" id="cb-error-line" ${state.lastError ? '' : 'hidden'}>
          上次失败：${esc(state.lastError || '')}
        </div>
        ${native ? '' : '<div class="cb-warn-line">当前为浏览器预览环境，WebDAV 直连上传与恢复需在 Android APP 客户端内使用。</div>'}
      </div>

      <div class="settings-group">
        <div class="settings-title">坚果云 / WebDAV 连接</div>
        <div class="card settings-card cb-form-card">
          <label class="field-label" for="cb-url">服务器地址</label>
          <input class="text-input" id="cb-url" value="${esc(config.url || DEFAULT_WEBDAV_URL)}" placeholder="${DEFAULT_WEBDAV_URL}" autocomplete="off" />

          <label class="field-label spaced" for="cb-dir">云端备份目录</label>
          <input class="text-input" id="cb-dir" value="${esc(config.remoteDir || DEFAULT_WEBDAV_DIR)}" placeholder="${DEFAULT_WEBDAV_DIR}" autocomplete="off" />

          <label class="field-label spaced" for="cb-user">账号（邮箱）</label>
          <input class="text-input" id="cb-user" value="${esc(config.username || '')}" placeholder="例如 you@qq.com" autocomplete="off" />

          <label class="field-label spaced" for="cb-pass">应用专用密码</label>
          <div class="cb-pass-row">
            <input class="text-input" id="cb-pass" type="password" value="${esc(config.password || '')}" placeholder="坚果云第三方应用密码" autocomplete="off" />
            <button class="mini-chip cb-toggle-pass" type="button" data-toggle-pass>显示</button>
          </div>

          <div class="muted cb-tip">
            坚果云获取路径：网页版 → 账户信息 → 安全选项 → 第三方应用管理 → 添加应用并复制专用密码（<b>不是登录密码</b>）。<br />
            安全承诺：全盘备份包含词库、句库、学习进度、打卡、通用设置与全部发音缓存（ZIP），<b>绝不上传腾讯/百度语音密钥与本页网盘密码</b>；恢复时自动保留本机密钥。
          </div>

          <div class="cb-btn-row">
            <button class="ghost-btn" type="button" data-test-conn>测试连接</button>
            <button class="btn-primary" type="button" data-save-config>保存配置</button>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <div class="settings-title">自动备份与保留策略</div>
        <div class="card settings-card">
          <div class="setting-row">
            <div class="setting-text">
              <b>每日自动云备份</b>
              <small>每天首次打开或回到首页时静默全盘备份一次（含发音）</small>
            </div>
            <label class="switch">
              <input type="checkbox" id="cb-enabled" ${config.enabled ? 'checked' : ''} />
              <span class="switch-track"></span>
            </label>
          </div>

          <div class="setting-row">
            <div class="setting-text">
              <b>仅 Wi-Fi 自动备份</b>
              <small>默认关闭（流量和 Wi-Fi 都会自动传），开启后仅在 Wi-Fi 下自动上传</small>
            </div>
            <label class="switch">
              <input type="checkbox" id="cb-wifi-only" ${config.wifiOnly ? 'checked' : ''} />
              <span class="switch-track"></span>
            </label>
          </div>

          <div class="cb-retention-block">
            <div class="cb-retention-head">
              <b>每日快照保留次数</b>
              <span class="muted" id="cb-retention-desc">${esc(retentionSummary(config.retentionCount))}</span>
            </div>
            <div class="cb-preset-row">
              ${RETENTION_PRESETS.map((p) => `
                <button class="mini-chip ${config.retentionCount === p.value ? 'active' : ''}" type="button" data-retention-preset="${p.value}">${p.label}</button>
              `).join('')}
            </div>
            <div class="cb-custom-retention">
              <span class="muted">自定义次数（填 0 代表永久保存）：</span>
              <input class="goal-input" id="cb-retention-input" type="number" inputmode="numeric" min="0" max="3650" value="${config.retentionCount}" />
            </div>
            <div class="muted cb-tip">说明：「固定快照」永远不参与自动清理，除非你手动删除。</div>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <div class="settings-title">手动备份与固定快照</div>
        <div class="cb-action-pair">
          <button class="primary-btn" type="button" data-backup-now>立即云备份（今日）</button>
          <button class="ghost-btn" type="button" data-backup-pin>创建固定快照</button>
        </div>
        <div class="muted cb-progress-line" id="cb-progress" hidden></div>
      </div>

      <div class="settings-group">
        <div class="settings-title">离线词典单独备份（换机专用）</div>
        <div class="card settings-card cb-form-card">
          <div class="sheet-kv"><span>本机词典</span><b id="cb-dict-local">${localDictCount ? `${localDictCount} 条` : '尚未导入'}</b></div>
          <div class="sheet-kv"><span>云端词典</span><b id="cb-dict-cloud">待查询…</b></div>
          <div class="muted cb-tip">
            离线词典体积较大且平时不变，<b>不随每日自动备份重复上传</b>（省坚果云月流量）。导入一次后点下方上传即可永久留存，以后换手机点恢复一键还原，不影响词库进度与密钥。
          </div>
          <div class="cb-btn-row">
            <button class="ghost-btn" type="button" data-dict-upload>上传词典到坚果云</button>
            <button class="btn-primary" type="button" data-dict-restore>从坚果云恢复词典</button>
          </div>
          <button class="mini-chip cb-act-del" type="button" data-dict-delete hidden style="margin-top:10px;">删除云端词典</button>
        </div>
      </div>

      <div class="settings-group">
        <div class="cb-list-head">
          <div class="settings-title">云端历史快照与回滚</div>
          <button class="mini-chip" type="button" data-refresh-list>刷新列表</button>
        </div>
        <div class="card settings-card cb-snap-card" id="cb-snap-list">
          <div class="cb-empty-list muted">正在读取云端快照…</div>
        </div>
      </div>
    </div>
  `;

  const $ = (sel) => app.root.querySelector(sel);
  const urlInput = $('#cb-url');
  const dirInput = $('#cb-dir');
  const userInput = $('#cb-user');
  const passInput = $('#cb-pass');
  const enabledInput = $('#cb-enabled');
  const wifiInput = $('#cb-wifi-only');
  const retentionInput = $('#cb-retention-input');
  const retentionDesc = $('#cb-retention-desc');
  const progressEl = $('#cb-progress');
  const snapListEl = $('#cb-snap-list');
  const errorLine = $('#cb-error-line');

  const readFormConfig = () => ({
    url: urlInput.value.trim() || DEFAULT_WEBDAV_URL,
    remoteDir: dirInput.value.trim() || DEFAULT_WEBDAV_DIR,
    username: userInput.value.trim(),
    password: passInput.value,
    enabled: enabledInput.checked,
    wifiOnly: wifiInput.checked,
    retentionCount: normalizeRetentionCount(retentionInput.value),
  });

  function updateStatusBanner(cfg, st) {
    const titleEl = $('#cb-status-title');
    const subEl = $('#cb-status-sub');
    const chipEl = $('#cb-status-chip');
    const backedToday = st.lastSuccessDate === today;
    if (!cfg.enabled) {
      titleEl.textContent = '每日自动备份未开启';
      subEl.textContent = st.lastSuccessAt ? `上次备份：${formatTime(st.lastSuccessAt)}（${formatSize(st.lastSizeBytes)}）` : '配置坚果云并保存后可开启自动备份';
      chipEl.textContent = '已关闭';
      chipEl.className = 'chip';
    } else if (backedToday) {
      titleEl.textContent = '今日已完成全盘云备份';
      subEl.textContent = `${formatTime(st.lastSuccessAt)} · ${formatSize(st.lastSizeBytes)} · ${cfg.wifiOnly ? '仅 Wi-Fi' : '流量/Wi-Fi'}`;
      chipEl.textContent = '已同步';
      chipEl.className = 'chip green';
    } else {
      titleEl.textContent = '等待执行今日自动备份';
      subEl.textContent = st.lastSuccessAt ? `上次备份：${formatTime(st.lastSuccessAt)} · ${cfg.wifiOnly ? '仅 Wi-Fi' : '流量/Wi-Fi'}` : `首次备份待执行 · ${cfg.wifiOnly ? '仅 Wi-Fi' : '流量/Wi-Fi'}`;
      chipEl.textContent = '待备份';
      chipEl.className = 'chip indigo';
    }
    if (st.lastError) {
      errorLine.hidden = false;
      errorLine.textContent = `上次失败：${st.lastError}`;
    } else {
      errorLine.hidden = true;
    }
  }

  function renderPresetHighlight(val) {
    const norm = normalizeRetentionCount(val);
    retentionDesc.textContent = retentionSummary(norm);
    app.root.querySelectorAll('[data-retention-preset]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.retentionPreset) === norm);
    });
  }

  function renderSnapshots() {
    if (!native) {
      snapListEl.innerHTML = '<div class="cb-empty-list muted">需在 Android 客户端内拉取云端快照</div>';
      return;
    }
    if (!userInput.value.trim() || !passInput.value) {
      snapListEl.innerHTML = '<div class="cb-empty-list muted">请先填写坚果云账号和应用专用密码，再刷新列表</div>';
      return;
    }
    if (listError) {
      snapListEl.innerHTML = `<div class="cb-empty-list cb-err-text">${esc(listError)}</div>`;
      return;
    }
    if (!listLoaded) {
      snapListEl.innerHTML = '<div class="cb-empty-list muted">正在读取云端快照…</div>';
      return;
    }
    if (!snapshots.length) {
      snapListEl.innerHTML = '<div class="cb-empty-list muted">云端还没有备份快照，点上方「立即云备份」生成第一份</div>';
      return;
    }

    snapListEl.innerHTML = snapshots.map((s) => {
      const isPin = s.kind === 'pin';
      const metaBits = [formatSize(s.size)];
      if (s.bankCount) metaBits.push(`${s.bankCount} 词库`);
      if (s.wordCount) metaBits.push(`${s.wordCount} 词`);
      if (s.audioCount) metaBits.push(`${s.audioCount} 发音`);
      return `
        <div class="cb-snap-item">
          <div class="cb-snap-head">
            <span class="cb-snap-badge ${isPin ? 'pin' : 'daily'}">${isPin ? '固定' : '每日'}</span>
            <b class="cb-snap-title">${esc(s.date || s.fileName)}</b>
            <span class="cb-snap-time muted">${s.createdAt ? formatTime(s.createdAt).slice(11) : ''}</span>
          </div>
          ${s.note ? `<div class="cb-snap-note">${esc(s.note)}</div>` : ''}
          <div class="cb-snap-meta muted">${esc(metaBits.join(' · '))} · ${esc(s.fileName)}</div>
          <div class="cb-snap-actions">
            <button class="mini-chip cb-act-restore" type="button" data-restore="${esc(s.fileName)}">回滚到此版本</button>
            ${isPin ? '' : `<button class="mini-chip" type="button" data-pin="${esc(s.fileName)}">固定保留</button>`}
            <button class="mini-chip cb-act-del" type="button" data-del="${esc(s.fileName)}">删除</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderCloudDictState() {
    const localEl = $('#cb-dict-local');
    const cloudEl = $('#cb-dict-cloud');
    const delBtn = $('[data-dict-delete]');
    if (localEl) localEl.textContent = localDictCount ? `${localDictCount} 条` : '尚未导入';
    if (!native) {
      if (cloudEl) cloudEl.textContent = '需在客户端内查看';
      if (delBtn) delBtn.hidden = true;
      return;
    }
    if (!userInput.value.trim() || !passInput.value) {
      if (cloudEl) cloudEl.textContent = '请先填写坚果云账号';
      if (delBtn) delBtn.hidden = true;
      return;
    }
    if (cloudDictMeta) {
      const bits = [];
      if (cloudDictMeta.count) bits.push(`${cloudDictMeta.count} 条`);
      if (cloudDictMeta.size) bits.push(formatSize(cloudDictMeta.size));
      if (cloudDictMeta.uploadedAt) bits.push(formatTime(cloudDictMeta.uploadedAt));
      if (cloudEl) cloudEl.textContent = bits.length ? bits.join(' · ') : '已上传';
      if (delBtn) delBtn.hidden = false;
    } else {
      if (cloudEl) cloudEl.textContent = '云端暂无词典备份';
      if (delBtn) delBtn.hidden = true;
    }
  }

  async function refreshSnapshots() {
    const cfg = readFormConfig();
    if (!native || !cfg.username || !cfg.password) {
      listLoaded = true;
      listError = '';
      cloudDictMeta = null;
      renderSnapshots();
      renderCloudDictState();
      return;
    }
    listLoaded = false;
    listError = '';
    renderSnapshots();
    try {
      const [list, dictMeta] = await Promise.all([
        listCloudSnapshots(cfg),
        getCloudDictMeta(cfg).catch(() => null),
      ]);
      snapshots = list;
      cloudDictMeta = dictMeta;
      listLoaded = true;
    } catch (err) {
      listError = err?.message || '读取云端快照失败';
      listLoaded = true;
    }
    renderSnapshots();
    renderCloudDictState();
  }

  async function setBusy(busy, label = '') {
    progressEl.hidden = !busy && !label;
    progressEl.textContent = label || '';
    app.root.querySelectorAll('[data-backup-now],[data-backup-pin],[data-test-conn],[data-save-config],[data-refresh-list],[data-dict-upload],[data-dict-restore],[data-dict-delete]').forEach((b) => {
      b.disabled = busy;
    });
  }

  updateStatusBanner(config, state);
  renderPresetHighlight(config.retentionCount);
  renderCloudDictState();

  estimateBackupSize({ includeTts: true })
    .then((bytes) => {
      const monthBytes = bytes * 30;
      $('#cb-est-size').textContent = formatSize(bytes);
      $('#cb-est-month').textContent = formatSize(monthBytes);
      $('#cb-quota-warn').hidden = monthBytes < 800 * 1024 * 1024;
    })
    .catch(() => {
      $('#cb-est-size').textContent = '暂无法估算';
      $('#cb-est-month').textContent = '—';
    });

  $('[data-action="back"]').addEventListener('click', () => app.navigate('settings'));

  $('[data-toggle-pass]').addEventListener('click', (e) => {
    const showing = passInput.type === 'text';
    passInput.type = showing ? 'password' : 'text';
    e.currentTarget.textContent = showing ? '显示' : '隐藏';
  });

  app.root.querySelectorAll('[data-retention-preset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const val = Number(btn.dataset.retentionPreset);
      retentionInput.value = String(val);
      renderPresetHighlight(val);
      const next = await saveCloudBackupConfig(readFormConfig());
      updateStatusBanner(next, await getCloudBackupState());
    });
  });

  retentionInput.addEventListener('change', async () => {
    const val = normalizeRetentionCount(retentionInput.value);
    retentionInput.value = String(val);
    renderPresetHighlight(val);
    const next = await saveCloudBackupConfig(readFormConfig());
    updateStatusBanner(next, await getCloudBackupState());
  });

  enabledInput.addEventListener('change', async () => {
    const cfg = readFormConfig();
    if (cfg.enabled && (!cfg.username || !cfg.password)) {
      enabledInput.checked = false;
      toast('请先填写并保存坚果云账号和应用专用密码');
      return;
    }
    const next = await saveCloudBackupConfig(cfg);
    updateStatusBanner(next, await getCloudBackupState());
    toast(next.enabled ? '已开启每日自动云备份' : '已关闭每日自动云备份');
  });

  wifiInput.addEventListener('change', async () => {
    const next = await saveCloudBackupConfig(readFormConfig());
    updateStatusBanner(next, await getCloudBackupState());
    toast(next.wifiOnly ? '已改为仅 Wi-Fi 自动备份' : '已改为流量和 Wi-Fi 均可自动备份');
  });

  $('[data-save-config]').addEventListener('click', async () => {
    const saved = await saveCloudBackupConfig(readFormConfig());
    updateStatusBanner(saved, await getCloudBackupState());
    toast('云端备份配置已保存');
    await refreshSnapshots();
  });

  $('[data-test-conn]').addEventListener('click', async () => {
    const cfg = readFormConfig();
    if (!cfg.username || !cfg.password) {
      toast('请先填写账号和应用专用密码');
      return;
    }
    await setBusy(true, '正在测试坚果云 / WebDAV 连接…');
    try {
      await testCloudBackupConnection(cfg);
      await saveCloudBackupConfig(cfg);
      toast('连接成功，备份目录读写正常');
      await refreshSnapshots();
    } catch (err) {
      toast(err?.message || '连接失败');
    } finally {
      await setBusy(false, '');
    }
  });

  $('[data-backup-now]').addEventListener('click', async () => {
    await saveCloudBackupConfig(readFormConfig());
    await setBusy(true, '正在准备全盘备份…');
    try {
      const res = await runCloudBackupNow({
        kind: 'daily',
        reason: 'manual',
        onProgress: ({ label }) => { progressEl.textContent = label; },
      });
      toast(`备份成功（${formatSize(res.size)}${res.prunedCount ? `，清理旧包 ${res.prunedCount} 个` : ''}）`);
      updateStatusBanner(await getCloudBackupConfig(), await getCloudBackupState());
      await refreshSnapshots();
    } catch (err) {
      toast(err?.message || '云端备份失败');
      updateStatusBanner(await getCloudBackupConfig(), await getCloudBackupState());
    } finally {
      await setBusy(false, '');
    }
  });

  $('[data-backup-pin]').addEventListener('click', () => {
    const body = document.createElement('div');
    body.innerHTML = `
      <label class="field-label" for="pin-note">固定快照备注（可选）</label>
      <input class="text-input" id="pin-note" placeholder="例如：考前完整进度 / 换机前存档" autocomplete="off" />
      <div class="muted cb-tip">固定快照永久保留在云端，不参与每日自动清理，可随时一键回滚。</div>
    `;
    const sheet = openSheet({
      title: '创建固定快照',
      subtitle: '全盘备份词库、进度与发音（不含任何密钥）',
      body,
      footer: `
        <button class="btn-ghost" type="button" data-cancel>取消</button>
        <button class="btn-primary" type="button" data-ok>立即固定备份</button>
      `,
    });
    sheet.footer.querySelector('[data-cancel]').addEventListener('click', () => sheet.close());
    sheet.footer.querySelector('[data-ok]').addEventListener('click', async () => {
      const note = body.querySelector('#pin-note').value.trim();
      sheet.close();
      await saveCloudBackupConfig(readFormConfig());
      await setBusy(true, '正在创建固定快照…');
      try {
        const res = await runCloudBackupNow({
          kind: 'pin',
          note,
          reason: 'manual_pin',
          onProgress: ({ label }) => { progressEl.textContent = label; },
        });
        toast(`固定快照已保存（${formatSize(res.size)}）`);
        updateStatusBanner(await getCloudBackupConfig(), await getCloudBackupState());
        await refreshSnapshots();
      } catch (err) {
        toast(err?.message || '创建固定快照失败');
      } finally {
        await setBusy(false, '');
      }
    });
  });

  $('[data-refresh-list]').addEventListener('click', () => refreshSnapshots());

  $('[data-dict-upload]')?.addEventListener('click', async () => {
    const cfg = await saveCloudBackupConfig(readFormConfig());
    if (!cfg.username || !cfg.password) {
      toast('请先填写并保存坚果云账号和应用专用密码');
      return;
    }
    localDictCount = await countDict().catch(() => 0);
    if (!localDictCount) {
      toast('本机还没有导入离线词典，请先在设置页导入词典');
      return;
    }
    if (cloudDictMeta) {
      const ok = await confirmDialog({
        title: '覆盖云端词典备份？',
        message: `将用本机 ${localDictCount} 条离线词典覆盖坚果云上的旧词典包（仅上传这一次，不会随每日自动备份重复传）。`,
        confirmText: '覆盖上传',
      });
      if (!ok) return;
    }
    await setBusy(true, '正在准备上传离线词典…');
    try {
      const meta = await uploadCloudDict({
        onProgress: ({ label }) => { progressEl.textContent = label; },
      });
      cloudDictMeta = meta;
      renderCloudDictState();
      toast(`离线词典已上传（${meta.count} 条 · ${formatSize(meta.size)}）`);
    } catch (err) {
      toast(err?.message || '上传词典失败');
    } finally {
      await setBusy(false, '');
    }
  });

  $('[data-dict-restore]')?.addEventListener('click', async () => {
    const cfg = await saveCloudBackupConfig(readFormConfig());
    if (!cfg.username || !cfg.password) {
      toast('请先填写并保存坚果云账号和应用专用密码');
      return;
    }
    const ok = await confirmDialog({
      title: '从坚果云恢复离线词典？',
      message: '将下载云端 qibianci-dict.zip 并补充导入本机词典库，不会覆盖或影响现有词库、学习进度、发音缓存和任何密钥。',
      confirmText: '开始恢复',
    });
    if (!ok) return;
    await setBusy(true, '正在下载云端离线词典…');
    try {
      const res = await restoreCloudDict({
        onProgress: ({ label }) => { progressEl.textContent = label; },
      });
      localDictCount = await countDict().catch(() => localDictCount);
      renderCloudDictState();
      toast(`词典已恢复（写入 ${res.count} 条，本机现有 ${localDictCount} 条）`);
    } catch (err) {
      toast(err?.message || '恢复词典失败');
    } finally {
      await setBusy(false, '');
    }
  });

  $('[data-dict-delete]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '删除云端词典备份？',
      message: '将从坚果云删除 qibianci-dict.zip，不影响本机已导入的词典。',
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;
    await setBusy(true, '正在删除云端词典…');
    try {
      await deleteCloudDict();
      cloudDictMeta = null;
      renderCloudDictState();
      toast('已删除云端词典备份');
    } catch (err) {
      toast(err?.message || '删除云端词典失败');
    } finally {
      await setBusy(false, '');
    }
  });

  snapListEl.addEventListener('click', async (e) => {
    const restoreBtn = e.target.closest('[data-restore]');
    if (restoreBtn) {
      const fileName = restoreBtn.dataset.restore;
      const item = snapshots.find((x) => x.fileName === fileName);
      const ok = await confirmDialog({
        title: '回滚到此云端快照？',
        message: `将使用「${item?.date || fileName}${item?.note ? ` · ${item.note}` : ''}」替换当前全部词库、学习进度、通用设置与发音缓存。本机的腾讯/百度语音密钥与坚果云配置会完整保留。`,
        confirmText: '确认回滚',
        danger: true,
      });
      if (!ok) return;
      await setBusy(true, '正在下载云端快照…');
      try {
        const res = await restoreCloudSnapshot(fileName, {
          onProgress: ({ label }) => { progressEl.textContent = label; },
        });
        toast(`回滚完成（恢复发音 ${res.audio?.imported || 0} 条）`);
        app.navigate('home');
      } catch (err) {
        toast(err?.message || '回滚失败');
      } finally {
        await setBusy(false, '');
      }
      return;
    }

    const pinBtn = e.target.closest('[data-pin]');
    if (pinBtn) {
      const fileName = pinBtn.dataset.pin;
      const body = document.createElement('div');
      body.innerHTML = `
        <label class="field-label" for="pin-existing-note">备注（可选）</label>
        <input class="text-input" id="pin-existing-note" placeholder="例如：某天稳定存档" autocomplete="off" />
      `;
      const sheet = openSheet({
        title: '转存为固定快照',
        subtitle: fileName,
        body,
        footer: `
          <button class="btn-ghost" type="button" data-cancel>取消</button>
          <button class="btn-primary" type="button" data-ok>固定保留</button>
        `,
      });
      sheet.footer.querySelector('[data-cancel]').addEventListener('click', () => sheet.close());
      sheet.footer.querySelector('[data-ok]').addEventListener('click', async () => {
        const note = body.querySelector('#pin-existing-note').value.trim();
        sheet.close();
        await setBusy(true, '正在转存固定快照…');
        try {
          await pinCloudSnapshot(fileName, note);
          toast('已固定保留，不会自动清理');
          await refreshSnapshots();
        } catch (err) {
          toast(err?.message || '固定失败');
        } finally {
          await setBusy(false, '');
        }
      });
      return;
    }

    const delBtn = e.target.closest('[data-del]');
    if (delBtn) {
      const fileName = delBtn.dataset.del;
      const ok = await confirmDialog({
        title: '删除此云端快照？',
        message: `确定要从云端永久删除「${fileName}」吗？此操作不影响当前手机里的学习数据。`,
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      await setBusy(true, '正在删除云端快照…');
      try {
        await deleteCloudSnapshot(fileName);
        toast('已删除云端快照');
        await refreshSnapshots();
      } catch (err) {
        toast(err?.message || '删除失败');
      } finally {
        await setBusy(false, '');
      }
    }
  });

  app.setCleanup(null);
  if (config.username && config.password && native) {
    refreshSnapshots();
  } else {
    listLoaded = true;
    renderSnapshots();
  }
}
