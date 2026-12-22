import {
  buildConfusableIndex,
  findAutoConfusables,
  getBoundConfusableKeys,
  getConfusablePairsMap,
  bindConfusablePair,
  unbindConfusablePair,
  highlightWordDiffHtml,
} from '../data/confusables.js';
import { listBanks, getTrack, isUnifiedHardBank } from '../data/db.js';
import { esc, toast, openSheet } from './dom.js';
import { speak } from '../platform/speech.js';
import { triggerRatingHaptic } from '../platform/haptics.js';

function keyOf(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** 收集所有单词库（含统一难词本）中的词条并建立易混词检索索引 */
export async function loadConfusableContext() {
  const [banks, pairsMap] = await Promise.all([listBanks(), getConfusablePairsMap()]);
  const wordBanks = banks.filter((b) => (b.kind || 'word') !== 'sentence');
  const tracks = await Promise.all(wordBanks.map((b) => getTrack(b.id)));
  const corpusWords = [];
  for (let i = 0; i < wordBanks.length; i += 1) {
    const bank = wordBanks[i];
    const track = tracks[i];
    if (!track?.words?.length) continue;
    // 优先放入普通单元词，难词本放后补全释义
    if (!isUnifiedHardBank(bank)) corpusWords.push(...track.words);
  }
  for (let i = 0; i < wordBanks.length; i += 1) {
    if (isUnifiedHardBank(wordBanks[i]) && tracks[i]?.words?.length) {
      corpusWords.push(...tracks[i].words);
    }
  }
  return {
    index: buildConfusableIndex(corpusWords),
    pairsMap,
  };
}

/** 返回某词的「已手动绑定易混词」+「自动检出相近拼写词」列表 */
export function resolveWordConfusables(wordObj, confusableCtx, { autoLimit = 2 } = {}) {
  const wordText = typeof wordObj === 'string' ? wordObj : String(wordObj?.word || '');
  const baseKey = keyOf(wordText);
  if (!baseKey || !confusableCtx?.index) {
    return { bound: [], auto: [] };
  }

  const { index, pairsMap } = confusableCtx;
  const boundKeys = getBoundConfusableKeys(baseKey, pairsMap);
  const boundSet = new Set(boundKeys);

  const bound = boundKeys.map((k) => {
    const info = index.byKey.get(k);
    return {
      key: k,
      word: info?.word || k,
      meaning: info?.meaning || '',
      phonetic: info?.phonetic || '',
      reason: '已绑串词',
      isBound: true,
    };
  });

  const auto = findAutoConfusables(baseKey, index, { limit: autoLimit + boundSet.size })
    .filter((c) => !boundSet.has(c.key))
    .slice(0, autoLimit)
    .map((c) => ({ ...c, isBound: false }));

  return { bound, auto };
}

/** 渲染卡片背面紧凑的「易混词」区块 HTML */
export function buildConfusableBoxHtml(wordText, { bound = [], auto = [] } = {}, { showBindBtn = true } = {}) {
  const hasAny = bound.length > 0 || auto.length > 0;
  const rows = [...bound, ...auto];
  if (!hasAny) {
    if (!showBindBtn) return '';
    return `
      <div class="mc-confusable-minimal" data-confusable-box>
        <button class="mc-cf-quiet-btn" type="button" data-cf-open-bind>⚡ 易混词绑定</button>
      </div>
    `;
  }

  const rowsHtml = rows.map((item) => `
    <div class="mc-confusable-row ${item.isBound ? 'is-bound' : ''}">
      <div class="mc-cf-main">
        <div class="mc-cf-word-line">
          <button class="mc-cf-word-btn" type="button" data-cf-speak="${esc(item.word)}" aria-label="朗读${esc(item.word)}">
            <span class="mc-cf-word">${highlightWordDiffHtml(wordText, item.word)}</span>
          </button>
          ${item.isBound ? '<span class="mc-cf-tag bound">已绑</span>' : ''}
        </div>
        <div class="mc-cf-meaning">${esc(item.meaning || '（暂无释义）')}</div>
      </div>
      <div class="mc-cf-ops">
        <button class="mc-cf-icon-btn" type="button" data-cf-speak="${esc(item.word)}" aria-label="朗读${esc(item.word)}">🔊</button>
        ${item.isBound
          ? `<button class="mc-cf-icon-btn danger" type="button" data-cf-unbind="${esc(item.key)}" aria-label="解绑${esc(item.word)}">×</button>`
          : `<button class="mc-cf-icon-btn add" type="button" data-cf-quick-bind="${esc(item.word)}" aria-label="绑定${esc(item.word)}">+</button>`}
      </div>
    </div>
  `).join('');

  return `
    <div class="mc-confusable-box" data-confusable-box>
      <div class="mc-cf-head">
        <span class="mc-cf-title">⚡ 易混词</span>
        ${showBindBtn ? '<button class="mc-cf-add-btn" type="button" data-cf-open-bind>+ 绑定</button>' : ''}
      </div>
      ${rowsHtml}
    </div>
  `;
}

/**
 * 为已渲染的 .mc-confusable-box 绑定点读、一键绑串词、解绑与打开搜索抽屉事件。
 */
export function wireConfusableBox(containerEl, wordText, confusableCtx, { onChanged } = {}) {
  const box = containerEl?.querySelector('[data-confusable-box]');
  if (!box || !confusableCtx) return;

  box.addEventListener('click', async (e) => {
    const speakBtn = e.target.closest('[data-cf-speak]');
    if (speakBtn) {
      e.stopPropagation();
      speak(speakBtn.dataset.cfSpeak);
      return;
    }

    const quickBindBtn = e.target.closest('[data-cf-quick-bind]');
    if (quickBindBtn) {
      e.stopPropagation();
      const targetWord = quickBindBtn.dataset.cfQuickBind;
      const res = await bindConfusablePair(wordText, targetWord);
      confusableCtx.pairsMap = res.pairsMap;
      triggerRatingHaptic('fuzzy').catch(() => {});
      toast(`已绑定「${wordText} ↔ ${targetWord}」，下次复测会挨着对比`);
      onChanged?.(confusableCtx);
      return;
    }

    const unbindBtn = e.target.closest('[data-cf-unbind]');
    if (unbindBtn) {
      e.stopPropagation();
      const targetKey = unbindBtn.dataset.cfUnbind;
      const res = await unbindConfusablePair(wordText, targetKey);
      confusableCtx.pairsMap = res.pairsMap;
      triggerRatingHaptic('fuzzy').catch(() => {});
      toast(`已解除与「${targetKey}」的绑定`);
      onChanged?.(confusableCtx);
      return;
    }

    const openBtn = e.target.closest('[data-cf-open-bind]');
    if (openBtn) {
      e.stopPropagation();
      openBindConfusableSheet(wordText, confusableCtx, { onChanged });
    }
  });
}

/** 弹出「⚡ 串了 · 绑定易混词」搜索选择抽屉 */
export function openBindConfusableSheet(wordText, confusableCtx, { onChanged } = {}) {
  const baseKey = keyOf(wordText);
  if (!baseKey || !confusableCtx?.index) return;

  const body = document.createElement('div');
  body.className = 'cf-sheet-body';
  body.innerHTML = `
    <input class="text-input cf-search-input" type="text" placeholder="搜索全词库任意单词（如 adopt / effect）" data-cf-search />
    <div class="cf-sheet-list" data-cf-list></div>
  `;

  const sheet = openSheet({
    title: `⚡ 「${wordText}」和哪个词串了？`,
    subtitle: '绑定后两个词会在记忆检测/难词复测中挨着出题对比',
    body,
    footer: '<button class="ghost-btn wide" type="button" data-cancel>关闭</button>',
  });

  const searchEl = body.querySelector('[data-cf-search]');
  const listEl = body.querySelector('[data-cf-list]');
  const allEntries = Array.from(confusableCtx.index.byKey.values());

  const renderList = (query = '') => {
    const q = String(query || '').trim().toLowerCase();
    const boundSet = new Set(getBoundConfusableKeys(baseKey, confusableCtx.pairsMap));
    let items = [];

    if (!q) {
      const { bound, auto } = resolveWordConfusables(wordText, confusableCtx, { autoLimit: 10 });
      items = [...bound, ...auto];
    } else {
      items = allEntries
        .filter((e) => e.key !== baseKey && (e.key.includes(q) || String(e.meaning || '').toLowerCase().includes(q)))
        .slice(0, 24)
        .map((e) => ({
          key: e.key,
          word: e.word,
          meaning: e.meaning,
          reason: boundSet.has(e.key) ? '已绑串词' : '词库匹配',
          isBound: boundSet.has(e.key),
        }));
    }

    if (!items.length) {
      listEl.innerHTML = '<div class="muted" style="text-align:center;padding:18px 0">没有找到匹配的单词</div>';
      return;
    }

    listEl.innerHTML = items.map((it) => `
      <div class="mc-confusable-row ${it.isBound ? 'is-bound' : ''}">
        <div class="mc-cf-main">
          <div class="mc-cf-word-line">
            <span class="mc-cf-word">${highlightWordDiffHtml(wordText, it.word)}</span>
            <span class="mc-cf-tag ${it.isBound ? 'bound' : ''}">${esc(it.reason)}</span>
          </div>
          <div class="mc-cf-meaning">${esc(it.meaning || '（暂无释义）')}</div>
        </div>
        <button class="mini-chip ${it.isBound ? '' : 'active'}" type="button" data-sheet-toggle="${esc(it.word)}" data-bound="${it.isBound ? '1' : '0'}">
          ${it.isBound ? '解绑' : '绑定'}
        </button>
      </div>
    `).join('');
  };

  listEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-sheet-toggle]');
    if (!btn) return;
    const targetWord = btn.dataset.sheetToggle;
    const isBound = btn.dataset.bound === '1';
    if (isBound) {
      const res = await unbindConfusablePair(wordText, targetWord);
      confusableCtx.pairsMap = res.pairsMap;
      toast(`已解除「${wordText} ↔ ${targetWord}」`);
    } else {
      const res = await bindConfusablePair(wordText, targetWord);
      confusableCtx.pairsMap = res.pairsMap;
      toast(`已绑定「${wordText} ↔ ${targetWord}」，复测将挨着出题！`);
    }
    triggerRatingHaptic('fuzzy').catch(() => {});
    renderList(searchEl.value);
    onChanged?.(confusableCtx);
  });

  searchEl.addEventListener('input', () => renderList(searchEl.value));
  sheet.footer.querySelector('[data-cancel]')?.addEventListener('click', () => sheet.close());
  renderList('');
}
