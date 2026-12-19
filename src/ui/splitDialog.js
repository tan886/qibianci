import { defaultPartsSelection, averagePartSize } from '../core/split.js';
import { esc, toast, openSheet } from './dom.js';

export async function openSplitDialog({
  bank,
  total,
  title,
  subtitle,
  confirmText = '开始学习',
  unit = '词',
  perPart = 60,
  onConfirm,
}) {
  const def = defaultPartsSelection(total, perPart);
  let parts = def.preset || def.custom || 1;
  let isPreset = !!def.preset;
  let shuffle = false;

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
      <input class="custom-input" type="number" inputmode="numeric" min="1" max="${Math.max(1, total)}" value="${def.custom ?? ''}" placeholder="份数" />
      <button class="btn-small" type="button" data-apply>应用</button>
    </div>
    <div class="split-hint" data-hint></div>

    <div class="switch-row">
      <span class="option-text"><b>打乱${unit}顺序</b><small data-shuffle-sub>关闭：按原顺序切块分份；开启：随机洗牌后再分份（1 份也会打乱）</small></span>
      <label class="switch">
        <input type="checkbox" data-shuffle />
        <span class="switch-track"></span>
      </label>
    </div>
    <div class="split-note" data-shuffle-note></div>
  `;

  const sheet = openSheet({
    title,
    subtitle,
    body,
    footer: `<button class="primary-btn wide" type="button" data-confirm>${esc(confirmText)}</button>`,
  });

  const hint = body.querySelector('[data-hint]');
  const customInput = body.querySelector('.custom-input');
  const shuffleSwitch = body.querySelector('[data-shuffle]');
  const shuffleNote = body.querySelector('[data-shuffle-note]');
  const clamp = (n) => Math.max(1, Math.min(Math.max(1, total), Math.floor(Number(n) || 1)));

  const paint = () => {
    body.querySelectorAll('[data-preset]').forEach((btn) => {
      const n = Number(btn.dataset.preset);
      btn.classList.toggle('selected', isPreset && n === parts);
    });
    shuffleSwitch.checked = shuffle;
    shuffleNote.textContent = shuffle
      ? `已开启随机打乱：全部${unit}先洗牌再分份，第 1 个${unit}也会随机变化`
      : `当前按原顺序切块：从第 1 个${unit}开始依次往后学`;
    hint.textContent = `分为 ${parts} 份，每份约 ${averagePartSize(total, parts)} 个${unit}`;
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

  shuffleSwitch.addEventListener('change', () => {
    shuffle = shuffleSwitch.checked;
    paint();
  });

  sheet.footer.querySelector('[data-confirm]').addEventListener('click', async () => {
    try {
      await onConfirm({ partCount: parts, mode: shuffle ? 'shuffle' : 'sequential' });
      sheet.close();
    } catch (err) {
      toast(err.message || '操作失败');
    }
  });

  paint();
}
