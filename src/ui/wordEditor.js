import { esc, toast, openSheet } from './dom.js';
import {
  formatCollocationLines,
  parseCollocationInput,
} from '../core/collocations.js';
import {
  fetchOnlineCollocations,
  resolveWordCollocations,
  saveWordCollocations,
} from '../data/collocationsStore.js';

export function openMeaningEditor(word, onSave, { collocationsMap = null, sentence = false, onCollocationsSaved } = {}) {
  if (!word) return;
  const currentCollocs = !sentence && collocationsMap
    ? resolveWordCollocations(word, collocationsMap, { limit: 8 }).items
    : [];
  const showColloc = !sentence && collocationsMap !== null;

  const body = document.createElement('div');
  body.innerHTML = `
    <label class="field-label">释义</label>
    <textarea class="paste-area" data-meaning>${esc(word.meaning)}</textarea>
    ${showColloc ? `
      <label class="field-label spaced">固定搭配（可选，每行一条）</label>
      <textarea class="text-input colloc-textarea" rows="3" placeholder="例如：evade tax 逃税" data-colloc>${esc(formatCollocationLines(currentCollocs))}</textarea>
      <div class="colloc-fetch-row">
        <button class="mini-chip active" type="button" data-fetch-colloc>🌐 获取推荐搭配</button>
        <span class="muted colloc-status" data-colloc-status></span>
      </div>
    ` : ''}
  `;
  const sheet = openSheet({
    title: showColloc ? '改释义与搭配' : '改释义',
    subtitle: word.word,
    body,
    footer: '<button class="primary-btn wide" type="button" data-save>保存</button>',
  });

  if (showColloc) {
    const collocInput = body.querySelector('[data-colloc]');
    const fetchBtn = body.querySelector('[data-fetch-colloc]');
    const statusEl = body.querySelector('[data-colloc-status]');
    fetchBtn?.addEventListener('click', async () => {
      fetchBtn.disabled = true;
      statusEl.textContent = '获取中…';
      try {
        const fetched = await fetchOnlineCollocations(word.word, { limit: 6 });
        if (!fetched.length) {
          statusEl.textContent = '暂未查到';
          return;
        }
        const existing = parseCollocationInput(collocInput.value);
        const seen = new Set(existing.map((x) => x.phrase.toLowerCase()));
        const merged = [...existing];
        for (const it of fetched) {
          if (!seen.has(it.phrase.toLowerCase())) {
            seen.add(it.phrase.toLowerCase());
            merged.push(it);
          }
        }
        collocInput.value = formatCollocationLines(merged);
        statusEl.textContent = `已填入 ${fetched.length} 条`;
      } catch (err) {
        statusEl.textContent = err?.message || '获取失败';
      } finally {
        fetchBtn.disabled = false;
      }
    });
  }

  sheet.footer.querySelector('[data-save]').addEventListener('click', async () => {
    const value = body.querySelector('[data-meaning]').value.trim();
    try {
      await onSave(value);
      if (showColloc) {
        const collocEl = body.querySelector('[data-colloc]');
        const parsed = parseCollocationInput(collocEl?.value || '');
        const res = await saveWordCollocations(word.word, parsed, { source: 'manual' });
        const key = String(word.word || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (key && collocationsMap && typeof collocationsMap === 'object') {
          collocationsMap[key] = res.collocationsMap[key];
        }
        word.phrases = parsed;
        onCollocationsSaved?.(collocationsMap, parsed);
      }
      sheet.close();
      toast(showColloc ? '释义与搭配已保存' : '释义已保存');
    } catch (err) {
      toast(err.message || '保存失败');
    }
  });
}
