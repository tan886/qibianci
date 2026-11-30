import { esc, toast, openSheet } from './dom.js';

export function openMeaningEditor(word, onSave) {
  if (!word) return;
  const body = document.createElement('div');
  body.innerHTML = `
    <label class="field-label">释义</label>
    <textarea class="paste-area" data-meaning>${esc(word.meaning)}</textarea>
  `;
  const sheet = openSheet({
    title: '改释义',
    subtitle: word.word,
    body,
    footer: '<button class="primary-btn wide" type="button" data-save>保存</button>',
  });
  sheet.footer.querySelector('[data-save]').addEventListener('click', async () => {
    const value = body.querySelector('[data-meaning]').value.trim();
    try {
      await onSave(value);
      sheet.close();
      toast('释义已保存');
    } catch (err) {
      toast(err.message || '保存失败');
    }
  });
}
