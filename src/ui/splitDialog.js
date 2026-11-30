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
  let sequential = false;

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

    <button class="option-card" type="button" data-even>
      <span class="option-radio"></span>
      <span class="option-text"><b>均匀分配到每份</b><small>按原顺序轮询分发，每份数量相近</small></span>
    </button>

    <div class="switch-row">
      <span class="option-text"><b>不打乱${unit}顺序</b><small>从最前面开始，一段一段往后切</small></span>
      <label class="switch">
        <input type="checkbox" data-seq />
        <span class="switch-track"></span>
      </label>
    </div>
    <div class="split-note" data-seq-note hidden>已按原顺序切块分份 —— 上面的分配不再生效</div>
  `;

  const sheet = openSheet({
    title,
    subtitle,
    body,
    footer: `<button class="primary-btn wide" type="button" data-confirm>${esc(confirmText)}</button>`,
  });

  const hint = body.querySelector('[data-hint]');
  const customInput = body.querySelector('.custom-input');
  const evenCard = body.querySelector('[data-even]');
  const seqSwitch = body.querySelector('[data-seq]');
  const seqNote = body.querySelector('[data-seq-note]');
  const clamp = (n) => Math.max(1, Math.min(Math.max(1, total), Math.floor(Number(n) || 1)));

  const paint = () => {
    body.querySelectorAll('[data-preset]').forEach((btn) => {
      const n = Number(btn.dataset.preset);
      btn.classList.toggle('selected', isPreset && !sequential && n === parts);
    });
    evenCard.classList.toggle('selected', !sequential);
    seqSwitch.checked = sequential;
    seqNote.hidden = !sequential;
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

  evenCard.addEventListener('click', () => {
    sequential = false;
    paint();
  });

  seqSwitch.addEventListener('change', () => {
    sequential = seqSwitch.checked;
    paint();
  });

  sheet.footer.querySelector('[data-confirm]').addEventListener('click', async () => {
    try {
      await onConfirm({ partCount: parts, mode: sequential ? 'sequential' : 'even' });
      sheet.close();
    } catch (err) {
      toast(err.message || '操作失败');
    }
  });

  paint();
}
