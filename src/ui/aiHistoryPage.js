import { listSessions, deleteSession, setCurrentSessionId } from '../platform/aiHistory.js';
import { getModelSpec } from '../core/modelCatalog.js';
import { esc, toast, confirmDialog } from './dom.js';
import { openAiAssistant } from './aiAssistant.js';

function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export async function renderAiHistory(app) {
  const sessions = listSessions();
  app.root.innerHTML = `
    <div class="page ai-history-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">AI 聊天历史</div>
        <div class="topbar-spacer"></div>
      </header>
      <div class="settings-group">
        <div class="card settings-card">
          <button class="action-row" type="button" data-action="new"><span>新建对话</span><span class="chev">›</span></button>
        </div>
        <div class="muted settings-note">聊天记录只保存在本机浏览器存储，不进入学习数据备份，也不会上传。</div>
      </div>
      <div class="ai-history-list">
        ${sessions.length ? sessions.map((s) => `
          <div class="card ai-history-item" data-session="${esc(s.id)}">
            <div class="ai-history-main">
              <b>${esc(s.title)}</b>
              <small>${formatTime(s.updatedAt)} · ${s.messageCount} 条消息${s.modelId ? ` · ${esc(getModelSpec(s.modelId)?.shortName || s.modelId)}` : ''}</small>
            </div>
            <div class="ai-history-actions">
              <button class="mini-chip" type="button" data-open="${esc(s.id)}">打开</button>
              <button class="mini-chip danger" type="button" data-delete="${esc(s.id)}">删除</button>
            </div>
          </div>
        `).join('') : '<div class="muted">还没有聊天记录。</div>'}
      </div>
    </div>
  `;

  app.root.querySelector('[data-action="back"]')?.addEventListener('click', () => app.navigate('settings'));
  app.root.querySelector('[data-action="new"]')?.addEventListener('click', async () => {
    setCurrentSessionId('');
    await openAiAssistant(app, app.aiContext || null);
  });
  app.root.querySelectorAll('[data-open]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      setCurrentSessionId(btn.dataset.open);
      await openAiAssistant(app, app.aiContext || null);
    });
  });
  app.root.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '删除这段对话？',
        message: '删除后不可恢复，不会影响其他对话。',
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      deleteSession(btn.dataset.delete);
      toast('已删除');
      app.refresh();
    });
  });
}
