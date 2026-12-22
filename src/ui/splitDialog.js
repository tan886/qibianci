import { defaultPartsSelection, averagePartSize } from '../core/split.js';
import { summarizeWordFrequencies } from '../core/wordFrequency.js';
import { esc, toast, openSheet } from './dom.js';

/**
 * 1:1 还原截图「分几份？」弹窗（自动适配全部主题色，无硬编码紫色）：
 * - 单词库模式：
 *   1. 高频词集中前几份（高频在前，中频在中，低频在后，含专升本核心考频）
 *   2. 均匀分配到每份（默认选中：蛇形分桶，每份高中低频数量相近）
 *   3. 不打乱单词顺序（开关：开启后忽略考频分配，从头按顺序一段一段切）
 * - 句子库模式：隐藏考频分配卡片，仅保留「打乱句子顺序」开关。
 */
export async function openSplitDialog({
  bank,
  total,
  words = [],
  sentence = false,
  title,
  subtitle,
  confirmText = '开始学习',
  unit = '词',
  perPart = 60,
  onConfirm,
}) {
  const isSentence = sentence || unit === '句';
  const def = defaultPartsSelection(total, perPart);
  let parts = def.preset || def.custom || 1;
  let isPreset = !!def.preset;
  let freqMode = 'freq-even'; // 'freq-front' | 'freq-even'
  let sequential = false;
  let sentenceShuffle = false;

  const freqStats = !isSentence && Array.isArray(words) && words.length
    ? summarizeWordFrequencies(words)
    : null;

  const body = document.createElement('div');
  body.className = 'split-dialog';
  body.innerHTML = `
    <div class="preset-row">
      ${[10, 15, 20].map((n) => `
        <button class="preset-btn" type="button" data-preset="${n}" ${n > total ? 'disabled' : ''}>${n}</button>
      `).join('')}
    </div>
    <div class="custom-row">
      <span class="custom-label">自定义</span>
      <input class="custom-input" type="number" inputmode="numeric" min="1" max="${Math.max(1, total)}" value="${def.custom ?? ''}" placeholder="输入份数" />
      <button class="btn-small" type="button" data-apply>应用</button>
    </div>
    <div class="split-hint" data-hint></div>

    ${isSentence ? `
      <div class="switch-row split-switch-card">
        <span class="option-text"><b>打乱句子顺序</b><small>关闭：按原顺序切块分份；开启：随机洗牌后再分份（1 份也会打乱）</small></span>
        <label class="switch">
          <input type="checkbox" data-shuffle />
          <span class="switch-track"></span>
        </label>
      </div>
      <div class="split-note" data-sentence-note></div>
    ` : `
      <button class="option-card split-freq-card" type="button" data-split-mode="freq-front">
        <span class="option-text">
          <b>高频词集中前几份</b>
          <small>高频在前，中频在中，低频在后（含专升本核心考频）</small>
        </span>
      </button>

      <button class="option-card split-freq-card" type="button" data-split-mode="freq-even">
        <span class="option-text">
          <b>均匀分配到每份</b>
          <small>每份的高中低频数量相近</small>
        </span>
      </button>

      <div class="switch-row split-switch-card">
        <span class="option-text">
          <b>不打乱单词顺序</b>
          <small>从最前面开始，一段一段往后切（忽略上面的考频分配）</small>
        </span>
        <label class="switch">
          <input type="checkbox" data-seq />
          <span class="switch-track"></span>
        </label>
      </div>

      ${freqStats ? `
        <div class="split-freq-preview" data-freq-preview>
          专升本 + 通用考频识别：<b>高频 ${freqStats.high}</b> · <b>中频 ${freqStats.mid}</b> · <b>低频 ${freqStats.low}</b>${freqStats.zsbCore ? `（专升本核心 ${freqStats.zsbCore} 词）` : ''}
        </div>
      ` : ''}
    `}
  `;

  const sheet = openSheet({
    title,
    subtitle,
    body,
    footer: `<button class="primary-btn wide" type="button" data-confirm>${esc(confirmText)}</button>`,
  });

  const hint = body.querySelector('[data-hint]');
  const customInput = body.querySelector('.custom-input');
  const seqSwitch = body.querySelector('[data-seq]');
  const shuffleSwitch = body.querySelector('[data-shuffle]');
  const sentenceNote = body.querySelector('[data-sentence-note]');
  const clamp = (n) => Math.max(1, Math.min(Math.max(1, total), Math.floor(Number(n) || 1)));

  const paint = () => {
    body.querySelectorAll('[data-preset]').forEach((btn) => {
      const n = Number(btn.dataset.preset);
      btn.classList.toggle('selected', isPreset && n === parts);
    });
    hint.textContent = `分为 ${parts} 份，每份约 ${averagePartSize(total, parts)} 个${isSentence ? '句子' : '单词'}`;

    if (isSentence) {
      if (shuffleSwitch) shuffleSwitch.checked = sentenceShuffle;
      if (sentenceNote) {
        sentenceNote.textContent = sentenceShuffle
          ? '已开启随机打乱：全部句子先洗牌再分份，第 1 句也会随机变化'
          : '当前按原顺序切块：从第 1 句开始依次往后学';
      }
      return;
    }

    if (seqSwitch) seqSwitch.checked = sequential;
    body.querySelectorAll('[data-split-mode]').forEach((card) => {
      const m = card.dataset.splitMode;
      card.classList.toggle('selected', !sequential && m === freqMode);
      card.classList.toggle('disabled', sequential);
      card.disabled = sequential;
    });
  };

  body.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      isPreset = true;
      parts = Number(btn.dataset.preset);
      customInput.value = '';
      paint();
    });
  });

  body.querySelector('[data-apply]').addEventListener('click', () => {
    parts = clamp(customInput.value);
    isPreset = false;
    customInput.value = parts;
    paint();
  });

  if (isSentence) {
    shuffleSwitch?.addEventListener('change', () => {
      sentenceShuffle = shuffleSwitch.checked;
      paint();
    });
  } else {
    body.querySelectorAll('[data-split-mode]').forEach((card) => {
      card.addEventListener('click', () => {
        if (sequential) return;
        freqMode = card.dataset.splitMode === 'freq-front' ? 'freq-front' : 'freq-even';
        paint();
      });
    });
    seqSwitch?.addEventListener('change', () => {
      sequential = seqSwitch.checked;
      paint();
    });
  }

  sheet.footer.querySelector('[data-confirm]').addEventListener('click', async () => {
    try {
      const mode = isSentence
        ? (sentenceShuffle ? 'shuffle' : 'sequential')
        : (sequential ? 'sequential' : freqMode);
      await onConfirm({ partCount: parts, mode });
      sheet.close();
    } catch (err) {
      toast(err.message || '操作失败');
    }
  });

  paint();
}
