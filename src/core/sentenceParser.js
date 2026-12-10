import { parseDelimitedText } from './dictParser.js';

const CJK = /[\u4e00-\u9fa5]/;

function clean(text) {
  return String(text == null ? '' : text).replace(/^\uFEFF/, '').trim();
}

function keyOf(text) {
  return clean(text).toLowerCase();
}

/** 单行拆成「英文句子 + 中文翻译」 */
export function splitSentenceLine(raw) {
  const line = clean(raw).replace(/\s+/g, ' ');
  if (!line) return null;

  if (line.includes('|')) {
    const idx = line.indexOf('|');
    return normalize(line.slice(0, idx), line.slice(idx + 1));
  }
  if (line.includes('\t')) {
    const idx = line.indexOf('\t');
    return normalize(line.slice(0, idx), line.slice(idx + 1));
  }
  if (line.includes('===')) {
    const idx = line.indexOf('===');
    return normalize(line.slice(0, idx), line.slice(idx + 3));
  }
  const dash = line.match(/^(.+?)\s+-\s+(.+)$/);
  if (dash) return normalize(dash[1], dash[2]);

  const hasCjk = CJK.test(line);
  if (hasCjk) {
    const idx = line.search(CJK);
    if (idx <= 0) return null; // 整行中文，没有英文
    return normalize(line.slice(0, idx), line.slice(idx));
  }
  return normalize(line, '');
}

function normalize(enRaw, zhRaw) {
  const word = clean(enRaw).replace(/\s+/g, ' ');
  const meaning = clean(zhRaw).replace(/^[，,、;；:：.\s]+/, '').replace(/\s+/g, ' ');
  if (!word) return null;
  return { word, meaning };
}

/**
 * 自动判断是否「两行一组」：大多数奇数行不含中文、偶数行含中文。
 * lines 已去空行。
 */
export function detectSentencePairs(lines) {
  const pairs = Math.floor(lines.length / 2);
  if (!pairs) return false;
  let good = 0;
  for (let i = 0; i < pairs; i += 1) {
    const en = lines[i * 2];
    const zh = lines[i * 2 + 1];
    if (!CJK.test(en) && CJK.test(zh)) good += 1;
  }
  return good > pairs / 2;
}

function finish(items, existingSentences) {
  const existing = new Set((existingSentences || []).map(keyOf).filter(Boolean));
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const word = clean(item.word).replace(/\s+/g, ' ');
    if (!word) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ word, meaning: clean(item.meaning), dup: existing.has(key) });
  }
  return {
    items: out,
    stats: {
      total: out.length,
      newCount: out.filter((it) => !it.dup).length,
      dupCount: out.filter((it) => it.dup).length,
    },
  };
}

export function parseSentenceText(text, {
  existingSentences = [],
  pairMode = null,
  skipHeader = false,
} = {}) {
  let lines = String(text == null ? '' : text).replace(/^\uFEFF/, '').split(/\r?\n/)
    .map(clean)
    .filter(Boolean);
  if (skipHeader && lines.length) lines = lines.slice(1);
  const detected = detectSentencePairs(lines);
  const usePairs = pairMode == null ? detected : !!pairMode;
  const parsed = [];
  if (usePairs) {
    for (let i = 0; i < lines.length; i += 2) {
      const en = lines[i];
      const zh = lines[i + 1] || '';
      if (!en) continue;
      parsed.push({ word: en, meaning: CJK.test(en) ? '' : zh });
    }
  } else {
    for (const line of lines) {
      const item = splitSentenceLine(line);
      if (item) parsed.push(item);
    }
  }
  return { ...finish(parsed, existingSentences), pairDetected: detected, usePairs };
}

const EN_HEADERS = ['en', 'english', 'sentence', '句子', '英文'];
const ZH_HEADERS = ['zh', 'chinese', 'translation', '翻译', '中文', '译文'];

export function parseSentenceCsv(text, { existingSentences = [] } = {}) {
  const rows = parseDelimitedText(text, ',');
  if (!rows.length) return { ...finish([], existingSentences), pairDetected: false, usePairs: false };
  const head = rows[0].map((c) => clean(c).toLowerCase());
  const enIdx = head.findIndex((c) => EN_HEADERS.includes(c));
  const zhIdx = head.findIndex((c) => ZH_HEADERS.includes(c));
  let body = rows;
  let enCol = 0;
  let zhCol = 1;
  if (enIdx >= 0 && zhIdx >= 0) {
    body = rows.slice(1);
    enCol = enIdx;
    zhCol = zhIdx;
  }
  const parsed = [];
  for (const row of body) {
    if (row.length <= 1) {
      const item = splitSentenceLine(row[0]);
      if (item) parsed.push(item);
      continue;
    }
    const word = clean(row[enCol]);
    if (!word) continue;
    parsed.push({ word, meaning: clean(row[zhCol]) });
  }
  return { ...finish(parsed, existingSentences), pairDetected: false, usePairs: false };
}

export function parseSentenceJson(text, { existingSentences = [] } = {}) {
  let data;
  try {
    data = JSON.parse(String(text == null ? '' : text).replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new Error('JSON 解析失败，请检查文件格式');
  }
  const arr = Array.isArray(data) ? data : (Array.isArray(data?.sentences) ? data.sentences : null);
  if (!arr) throw new Error('JSON 里没有找到句子数组');
  const parsed = [];
  for (const item of arr) {
    if (typeof item === 'string') {
      const hit = splitSentenceLine(item);
      if (hit) parsed.push(hit);
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const word = clean(item.en ?? item.english ?? item.sentence ?? item.text ?? item.句子 ?? '');
    const meaning = clean(item.zh ?? item.chinese ?? item.translation ?? item.翻译 ?? item.中文 ?? item.译文 ?? '');
    if (word) parsed.push({ word, meaning });
  }
  return { ...finish(parsed, existingSentences), pairDetected: false, usePairs: false };
}

export function parseSentenceFile(kind, text, opts = {}) {
  if (kind === 'json') return parseSentenceJson(text, opts);
  if (kind === 'csv') return parseSentenceCsv(text, opts);
  return parseSentenceText(text, opts);
}

/** 句库生成：只留英文句子和中文翻译 */
export function sentenceItemsFromWords(words) {
  return (words || []).map((w) => ({ word: w.word, meaning: w.meaning }));
}
