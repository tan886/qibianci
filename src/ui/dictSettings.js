import { listBanks } from '../data/db.js';
import { inspectDictFile, importDictFile, countDict } from '../data/dict.js';
import { esc, toast, openSheet } from './dom.js';
import { openDictHelp } from './dictHelp.js';

function columnLabel(index, header) {
  const cell = String(header[index] ?? '').trim();
  return `第 ${index + 1} 列${cell ? `：${cell}` : ''}`;
}

function mappingSelectHtml(key, label, header, selected) {
  return `
    <div class="tts-field">
      <span>${label}</span>
      <select class="tts-select" data-map="${key}">
        <option value="-1" ${selected < 0 ? 'selected' : ''}>不使用</option>
        ${header.map((_, i) => `<option value="${i}" ${selected === i ? 'selected' : ''}>${esc(columnLabel(i, header))}</option>`).join('')}
      </select>
    </div>
  `;
}

function mappingText(mapping, header) {
  if (!mapping) return '未识别到表头';
  const parts = [];
  if (mapping.word >= 0) parts.push(`单词=${columnLabel(mapping.word, header)}`);
  if (mapping.phonetic >= 0) parts.push(`音标=${columnLabel(mapping.phonetic, header)}`);
  if (mapping.meaning >= 0) parts.push(`释义=${columnLabel(mapping.meaning, header)}`);
  if (mapping.pos >= 0) parts.push(`词性=${columnLabel(mapping.pos, header)}`);
  return parts.join(' · ') || '未识别到表头';
}

export function wireDictImport(app) {
  const input = app.root.querySelector('#dict-file');
  const trigger = app.root.querySelector('[data-dict-import]');
  if (!input || !trigger) return;

  trigger.addEventListener('click', () => input.click());
  input.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    let info;
    try {
      info = await inspectDictFile(file);
    } catch (err) {
      toast(err.message || '词典读取失败');
      return;
    }
    const banks = await listBanks();
    const hasBanks = banks.length > 0;
    const canMap = info.kind === 'csv' || info.kind === 'tsv' || (info.kind === 'txt' && info.delimiter);
    const header = info.header || [];
    const detected = info.mapping;
    const selected = {
      word: detected?.word >= 0 ? detected.word : 0,
      phonetic: detected?.phonetic ?? -1,
      meaning: detected?.meaning >= 0 ? detected.meaning : (header.length > 1 ? 1 : -1),
      pos: detected?.pos ?? -1,
    };

    const body = document.createElement('div');
    body.innerHTML = `
      <div class="sheet-info">
        <div class="sheet-kv"><span>文件</span><b>${esc(file.name)}</b></div>
        <div class="sheet-kv"><span>类型</span><b>${info.kind.toUpperCase()}</b></div>
        ${info.count != null ? `<div class="sheet-kv"><span>词条</span><b>${info.count} 条</b></div>` : ''}
      </div>
      <div class="tts-inline-btns dict-help-row">
        <button class="mini-chip" type="button" data-dict-help>格式说明 / 推荐来源</button>
      </div>
      <div class="muted dict-detect">${info.kind === 'json' ? 'JSON 词典：直接按对象字段读取 word / phonetic / translation / pos。' : (detected?.hasHeader ? `已自动识别：${esc(mappingText(detected, header))}` : '没有识别到表头，请在下面手动选择列（第一行会当作数据）。')}</div>
      ${canMap ? `
        <div class="dict-mapping">
          ${mappingSelectHtml('word', '单词列', header, selected.word)}
          ${mappingSelectHtml('phonetic', '音标列', header, selected.phonetic)}
          ${mappingSelectHtml('meaning', '释义列', header, selected.meaning)}
          ${mappingSelectHtml('pos', '词性列', header, selected.pos)}
        </div>
      ` : ''}
      <label class="check-row">
        <input type="checkbox" data-only-existing ${hasBanks ? 'checked' : ''} ${hasBanks ? '' : 'disabled'} />
        <span><b>只保留我现有词库里出现的单词</b><small>${hasBanks ? '大词典只存需要的部分' : '还没有词库，将导入全部词条'}</small></span>
      </label>
      <div class="dict-progress" data-dict-progress hidden></div>
    `;
    const sheet = openSheet({
      title: '导入词典',
      subtitle: '音标 / 释义 / 词性会用来补全词库',
      body,
      footer: `
        <button class="btn-ghost" type="button" data-cancel>取消</button>
        <button class="btn-primary" type="button" data-start>开始导入</button>
      `,
    });
    sheet.footer.querySelector('[data-cancel]').addEventListener('click', () => sheet.close());
    body.querySelector('[data-dict-help]')?.addEventListener('click', () => openDictHelp());
    const startBtn = sheet.footer.querySelector('[data-start]');
    const progressEl = body.querySelector('[data-dict-progress]');
    const onlyBox = body.querySelector('[data-only-existing]');
    let done = false;

    startBtn.addEventListener('click', async () => {
      if (done) {
        sheet.close();
        return;
      }
      const mapping = canMap ? {
        word: Number(body.querySelector('[data-map="word"]').value),
        phonetic: Number(body.querySelector('[data-map="phonetic"]').value),
        meaning: Number(body.querySelector('[data-map="meaning"]').value),
        pos: Number(body.querySelector('[data-map="pos"]').value),
        fallbackMeaning: Number(detected?.fallbackMeaning ?? -1),
      } : null;
      if (canMap && mapping.word < 0) {
        toast('请选择单词列');
        return;
      }
      const hasHeader = canMap
        ? (info.kind === 'txt' ? false : !!detected?.hasHeader)
        : false;
      startBtn.disabled = true;
      startBtn.textContent = '导入中…';
      progressEl.hidden = false;
      progressEl.textContent = '正在读取…';
      try {
        const res = await importDictFile(file, {
          onlyExisting: onlyBox.checked,
          mapping,
          hasHeader,
          delimiter: info.delimiter || ',',
          kind: info.kind,
          onProgress: ({ parsed, written, matched }) => {
            progressEl.textContent = `解析 ${parsed} 条 · 写入 ${written} 条 · 匹配 ${matched} 个`;
          },
        });
        const total = await countDict();
        progressEl.textContent = `解析 ${res.parsed} 条，写入 ${res.written} 条，匹配到你词库里的 ${res.matched} 个词 · 当前词典共 ${total} 条`;
        startBtn.textContent = '完成';
        startBtn.disabled = false;
        done = true;
        sheet.footer.querySelector('[data-cancel]').hidden = true;
        toast('词典导入完成');
      } catch (err) {
        startBtn.disabled = false;
        startBtn.textContent = '重试';
        progressEl.textContent = err.message || '导入失败';
      }
    });
  });
}
