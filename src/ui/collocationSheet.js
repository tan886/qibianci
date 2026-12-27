import {
  formatCollocationLines,
  getBuiltinCollocations,
  normalizeCollocKey,
  parseCollocationInput,
} from '../core/collocations.js';
import {
  ensureOnlineCollocationsCached,
  fetchOnlineCollocations,
  resolveWordCollocations,
  saveWordCollocations,
} from '../data/collocationsStore.js';
import { updateWordInBank } from '../data/db.js';
import { esc, openSheet, toast } from './dom.js';
import { speak, cleanCollocationSpeech } from '../platform/speech.js';
import { triggerRatingHaptic } from '../platform/haptics.js';

/** 渲染卡片正面纯英文主考搭配提示（绝不显示中文释义；无命中时零占位） */
export function buildFrontCollocationHintHtml(
  wordObj,
  collocationsMap = {},
  { enabled = true } = {},
) {
  if (!enabled) return '';
  const { items } = resolveWordCollocations(wordObj, collocationsMap, { limit: 1 });
  const top = items[0];
  if (!top?.phrase) return '';
  return `
    <div class="mc-front-colloc" data-collocation-box>
      <button class="mc-front-colloc-btn" type="button" data-colloc-speak="${esc(top.phrase)}" title="点击朗读主考搭配">
        <span class="mc-front-colloc-tag">搭配</span>
        <span class="mc-front-colloc-en">${esc(top.phrase)}</span>
        <span class="mc-front-colloc-spk" aria-hidden="true">🔊</span>
      </button>
    </div>
  `;
}

/** 绑定正面纯英文主考搭配的点读与后台冷门词静默补齐（不触发翻牌/划卡） */
export function wireFrontCollocationHint(
  containerEl,
  wordObj,
  collocationsMap,
  { autoFetchIfEmpty = true, onFetched } = {},
) {
  const wordText = typeof wordObj === 'string' ? wordObj : String(wordObj?.word || '');
  const box = containerEl?.querySelector?.('[data-collocation-box]');

  box?.addEventListener('click', (e) => {
    const speakBtn = e.target.closest('[data-colloc-speak]');
    if (speakBtn) {
      e.stopPropagation();
      speak(cleanCollocationSpeech(speakBtn.dataset.collocSpeak));
    }
  });

  if (autoFetchIfEmpty && wordText) {
    const resolved = resolveWordCollocations(wordObj, collocationsMap, { limit: 2 });
    const isLegacyOnline = resolved.source === 'online' && resolved.schemaVersion < 2;
    if ((!resolved.items.length || isLegacyOnline) && resolved.source !== 'manual') {
      ensureOnlineCollocationsCached(wordText, collocationsMap)
        .then((fetched) => {
          if (fetched.length && containerEl?.isConnected) {
            onFetched?.(collocationsMap);
          }
        })
        .catch(() => {});
    }
  }
}

/** 渲染卡片背面极简搭配条（对齐图 2：[搭配] be aware of 意识到 [+ 更多]） */
export function buildCollocationBarHtml(
  wordObj,
  collocationsMap = {},
  { limit = 1, showEditBtn = true } = {},
) {
  const probe = resolveWordCollocations(wordObj, collocationsMap, { limit: 2 });
  const effectiveLimit = probe.source === 'manual' && probe.items.length > 1 ? Math.max(limit, 2) : limit;
  const items = probe.items.slice(0, effectiveLimit);
  if (!items.length) {
    if (!showEditBtn) return '';
    return `
      <div class="mc-colloc-bar is-empty" data-collocation-box>
        <button class="mc-colloc-quiet-btn" type="button" data-colloc-edit>+ 添加固定搭配</button>
      </div>
    `;
  }

  return `
    <div class="mc-colloc-bar" data-collocation-box>
      <span class="mc-colloc-label">搭配</span>
      <div class="mc-colloc-list">
        ${items.map((it) => `
          <button class="mc-colloc-item" type="button" data-colloc-speak="${esc(it.phrase)}" title="点击朗读搭配">
            <b class="mc-colloc-en">${esc(it.phrase)}</b>
            ${it.zh ? `<span class="mc-colloc-zh">${esc(it.zh)}</span>` : ''}
          </button>
        `).join('')}
      </div>
      ${showEditBtn ? '<button class="mc-colloc-more-btn" type="button" data-colloc-edit aria-label="更多或添加固定搭配">+ 更多</button>' : ''}
    </div>
  `;
}

/** 绑定点击朗读短语、点击编辑固定搭配与可选的冷门词后台自动联网补齐 */
export function wireCollocationBar(
  containerEl,
  wordObj,
  collocationsMap,
  { bankId = '', autoFetchIfEmpty = false, onChanged } = {},
) {
  const wordText = typeof wordObj === 'string' ? wordObj : String(wordObj?.word || '');
  const box = containerEl?.querySelector?.('[data-collocation-box]');

  box?.addEventListener('click', (e) => {
    const speakBtn = e.target.closest('[data-colloc-speak]');
    if (speakBtn) {
      e.stopPropagation();
      speak(cleanCollocationSpeech(speakBtn.dataset.collocSpeak));
      return;
    }
    const editBtn = e.target.closest('[data-colloc-edit]');
    if (editBtn) {
      e.stopPropagation();
      openCollocationEditorSheet(wordObj, {
        collocationsMap,
        bankId,
        onSaved: onChanged,
      });
    }
  });

  if (autoFetchIfEmpty && wordText) {
    const resolved = resolveWordCollocations(wordObj, collocationsMap, { limit: 2 });
    const isLegacyOnline = resolved.source === 'online' && resolved.schemaVersion < 2;
    if ((!resolved.items.length || isLegacyOnline) && resolved.source !== 'manual') {
      ensureOnlineCollocationsCached(wordText, collocationsMap)
        .then((fetched) => {
          if (fetched.length && containerEl?.isConnected) {
            onChanged?.(collocationsMap);
          }
        })
        .catch(() => {});
    }
  }
}

/** 弹出单个单词的固定搭配编辑 & 联网推荐选择抽屉 */
export function openCollocationEditorSheet(
  wordObj,
  { collocationsMap = {}, bankId = '', onSaved } = {},
) {
  const wordText = typeof wordObj === 'string' ? wordObj : String(wordObj?.word || '');
  const key = normalizeCollocKey(wordText);
  if (!key) return;

  const current = resolveWordCollocations(wordObj, collocationsMap, { limit: 8 }).items;
  const body = document.createElement('div');
  body.className = 'colloc-sheet-body';
  body.innerHTML = `
    <textarea
      class="text-input colloc-textarea"
      rows="4"
      placeholder="每行一条：英文短语 中文意思&#10;例如：evade tax 逃税"
      data-colloc-input
    >${esc(formatCollocationLines(current))}</textarea>
    <div class="colloc-fetch-row">
      <button class="mini-chip active" type="button" data-fetch-online>🌐 联网获取推荐搭配</button>
      <span class="muted colloc-status" data-fetch-status></span>
    </div>
    <div class="colloc-candidates" data-candidates></div>
    <div class="muted colloc-hint">保存后全词库与难词本自动共享该词搭配，点短语即可连读发音。</div>
  `;

  const sheet = openSheet({
    title: `固定搭配 · ${wordText}`,
    subtitle: '背词页与词表页同步生效，坚果云备份自动保留',
    body,
    footer: `
      <button class="btn-ghost" type="button" data-cancel>取消</button>
      <button class="btn-primary" type="button" data-save>保存</button>
    `,
  });

  const inputEl = body.querySelector('[data-colloc-input]');
  const fetchBtn = body.querySelector('[data-fetch-online]');
  const statusEl = body.querySelector('[data-fetch-status]');
  const candEl = body.querySelector('[data-candidates]');

  let candidateList = getBuiltinCollocations(wordText);

  const renderCandidates = () => {
    const existingSet = new Set(
      parseCollocationInput(inputEl.value).map((it) => it.phrase.toLowerCase()),
    );
    if (!candidateList.length) {
      candEl.innerHTML = '';
      return;
    }
    candEl.innerHTML = candidateList.map((it) => {
      const added = existingSet.has(it.phrase.toLowerCase());
      return `
        <div class="colloc-cand-row ${added ? 'is-added' : ''}">
          <div class="colloc-cand-main">
            <span class="colloc-cand-en">${esc(it.phrase)}</span>
            ${it.zh ? `<span class="colloc-cand-zh">${esc(it.zh)}</span>` : ''}
          </div>
          <div class="mc-cf-ops">
            <button class="mc-cf-icon-btn" type="button" data-cand-speak="${esc(it.phrase)}" aria-label="朗读${esc(it.phrase)}">🔊</button>
            <button class="mc-cf-icon-btn ${added ? '' : 'add'}" type="button" data-cand-add="${esc(it.phrase)}" data-cand-zh="${esc(it.zh || '')}" aria-label="加入${esc(it.phrase)}">${added ? '✓' : '+'}</button>
          </div>
        </div>
      `;
    }).join('');
  };

  candEl.addEventListener('click', (e) => {
    const speakBtn = e.target.closest('[data-cand-speak]');
    if (speakBtn) {
      e.stopPropagation();
      speak(cleanCollocationSpeech(speakBtn.dataset.candSpeak));
      return;
    }
    const addBtn = e.target.closest('[data-cand-add]');
    if (!addBtn) return;
    const phrase = addBtn.dataset.candAdd;
    const zh = addBtn.dataset.candZh || '';
    const parsed = parseCollocationInput(inputEl.value);
    if (parsed.some((it) => it.phrase.toLowerCase() === phrase.toLowerCase())) {
      toast('已经在输入框里了');
      return;
    }
    const next = [...parsed, { phrase, zh }];
    inputEl.value = formatCollocationLines(next);
    triggerRatingHaptic('fuzzy').catch(() => {});
    renderCandidates();
  });

  fetchBtn.addEventListener('click', async () => {
    fetchBtn.disabled = true;
    statusEl.textContent = '获取中…';
    try {
      const online = await fetchOnlineCollocations(wordText, { limit: 8 });
      const merged = [...getBuiltinCollocations(wordText), ...online];
      const seen = new Set();
      candidateList = merged.filter((it) => {
        const k = it.phrase.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      statusEl.textContent = online.length ? `找到 ${online.length} 条推荐` : '暂未查到在线搭配';
      renderCandidates();
    } catch (err) {
      statusEl.textContent = err?.message || '联网获取失败';
    } finally {
      fetchBtn.disabled = false;
    }
  });

  inputEl.addEventListener('input', renderCandidates);
  renderCandidates();

  sheet.footer.querySelector('[data-cancel]')?.addEventListener('click', () => sheet.close());
  sheet.footer.querySelector('[data-save]')?.addEventListener('click', async () => {
    const parsed = parseCollocationInput(inputEl.value);
    try {
      const res = await saveWordCollocations(wordText, parsed, { source: 'manual' });
      if (collocationsMap && typeof collocationsMap === 'object') {
        collocationsMap[key] = res.collocationsMap[key];
      }
      if (bankId && wordObj && typeof wordObj === 'object' && wordObj.id && !String(wordObj.id).startsWith('cf_')) {
        await updateWordInBank(bankId, wordObj.id, { phrases: parsed }).catch(() => {});
      }
      sheet.close();
      toast('固定搭配已保存');
      onSaved?.(collocationsMap, parsed);
    } catch (err) {
      toast(err?.message || '保存失败');
    }
  });
}
