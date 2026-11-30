import { getBank } from '../data/db.js';
import { esc } from './dom.js';

export async function renderHardCreated(app) {
  const bankId = await app.getCurrentBankId();
  const bank = bankId ? await getBank(bankId) : null;
  const sentence = (bank?.kind || 'word') === 'sentence';
  app.root.innerHTML = `
    <div class="page">
      <div class="empty-state">
        <div class="done-icon">📚</div>
        <div class="empty-title">${sentence ? '难句本已生成' : '难词本已生成'}</div>
        <div class="empty-sub">${bank ? esc(bank.name) : (sentence ? '独立句本' : '独立词本')} · 从第 1 遍完整重走七遍</div>
        <button class="primary-btn" type="button" data-study>去学习页从第 1 遍开始</button>
        <button class="ghost-btn wide" type="button" data-home>返回首页</button>
      </div>
    </div>
  `;
  app.root.querySelector('[data-study]').addEventListener('click', () => app.navigate('study'));
  app.root.querySelector('[data-home]').addEventListener('click', () => app.navigate('home'));
  app.setCleanup(null);
}
