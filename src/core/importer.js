import { POS_ABBRS } from './constants.js';

const CJK = '\\u4e00-\\u9fa5';

/** 行首要剥掉的杂物：空白、引号、破折号、圆点、数字、各种中英标点 */
const LEAD_JUNK = /^[\s"'“”‘’\-–—.·•*+0-9０-９\u3000,，、;；:：!！?？()（）[\]【】<>《》]+/;
/** 行尾：空白、引号、句号、顿号、逗号、分号 */
const TRAIL_JUNK = /[\s"'“”‘’。、，,;；:：]+$/;
const ORDINAL = /^\d{1,3}\s*[.、)）]\s*/;

const CJK_SHORT = new RegExp(`^[${CJK}]{1,20}$`);

export function cleanLine(raw) {
  let line = String(raw == null ? '' : raw).replace(/^\uFEFF/, '').trim();
  line = line.replace(LEAD_JUNK, '');
  line = line.replace(TRAIL_JUNK, '');
  line = line.replace(ORDINAL, '').trim();
  return line;
}

function normalizePair(wordRaw, meaningRaw) {
  const word = String(wordRaw == null ? '' : wordRaw)
    .replace(/\s+/g, ' ')
    .trim();
  const meaning = String(meaningRaw == null ? '' : meaningRaw)
    .replace(/^[，,、;；:：.\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return { word, meaning };
}

/** 第 1 条：制表符 / 全角竖线 / 竖线 / 等号 */
function ruleSeparator(line) {
  const m = line.match(/^([^\t｜|=＝]+?)[\t｜|=＝]\s*(.+)$/);
  return m ? [m[1], m[2]] : null;
}

/** 第 2 条：1~4 个汉字 + 空白 */
function ruleShortCjk(line) {
  const m = line.match(new RegExp(`^([${CJK}]{1,4})\\s+(.+)$`));
  return m ? [m[1], m[2]] : null;
}

/** 第 3 条：破折号 1~2 个，前段最多 60 字符 */
function ruleDash(line) {
  const m = line.match(/^(.{1,60}?)\s*[—–]{1,2}\s*(.+)$/);
  return m ? [m[1], m[2]] : null;
}

/** 第 4 条：2 个以上空格（含全角空格） */
function ruleMultiSpace(line) {
  const m = line.match(/^(.{1,60}?)[\u3000 ]{2,}(.+)$/);
  return m ? [m[1], m[2]] : null;
}

/** 第 5 条：问号 / 叹号 / 冒号 + 空格 */
function rulePunctSpace(line) {
  const m = line.match(/^(.{1,60}?[？！：:])\s+(.+)$/);
  return m ? [m[1], m[2]] : null;
}

/** 第 6 条：1~12 个汉字 + 单个空格，且释义要够长 */
function ruleCjkWord(line) {
  const m = line.match(new RegExp(`^([${CJK}]{1,12}) (.+)$`));
  if (!m) return null;
  const word = m[1];
  const meaning = m[2];
  if (meaning.length < 8) return null;
  if (meaning.length < word.length * 1.5) return null;
  return [word, meaning];
}

/** 第 7 条：冒号（前段最多 30 字符且不含冒号） */
function ruleColon(line) {
  const m = line.match(/^([^：:]{1,30})[：:](.+)$/);
  return m ? [m[1], m[2]] : null;
}

const RULES = [
  ruleSeparator,
  ruleShortCjk,
  ruleDash,
  ruleMultiSpace,
  rulePunctSpace,
  ruleCjkWord,
  ruleColon,
];

/** 逗号特例：左侧不含英文，或左侧是 1~20 个汉字的短句 */
function ruleComma(line) {
  const idx = line.search(/[，,]/);
  if (idx <= 0) return null;
  const left = line.slice(0, idx).trim();
  const right = line.slice(idx + 1).trim();
  if (!left || !right) return null;
  const hasEnglish = /[A-Za-z\u00C0-\u024F]/.test(left);
  if (!hasEnglish || CJK_SHORT.test(left)) return [left, right];
  return null;
}

/**
 * 英文处理：从行首连续取出英文 token。
 * 「give up 放弃」整条保留；末尾 token 是词性缩写（带点）时剥出来拼到释义前。
 */
function splitEnglish(line) {
  const tokens = [];
  let rest = line;
  for (;;) {
    const m = rest.match(/^([A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F'’\-]*\.?)(?=\s|$)/);
    if (!m) break;
    tokens.push(m[1]);
    rest = rest.slice(m[0].length).replace(/^\s+/, '');
    if (!/^[A-Za-z\u00C0-\u024F]/.test(rest)) break;
  }
  if (!tokens.length) return null;

  let pos = null;
  const last = tokens[tokens.length - 1];
  const bare = last.replace(/\.$/, '').toLowerCase();
  if (tokens.length > 1 && last.endsWith('.') && POS_ABBRS.has(bare)) {
    pos = tokens.pop();
  }
  const word = tokens.join(' ');
  let meaning = rest.replace(/^[，,、;；:：.\s]+/, '').trim();
  if (pos) meaning = meaning ? `${pos} ${meaning}` : pos;
  return { word, meaning };
}

/**
 * 单行解析。顺序：清洗 → 7 条规则 → 逗号特例 → 英文处理 → 全行兜底。
 */
export function splitLine(raw) {
  const line = cleanLine(raw);
  if (!line) return null;

  for (const rule of RULES) {
    const hit = rule(line);
    if (hit) {
      const pair = normalizePair(hit[0], hit[1]);
      if (pair.word) return pair;
    }
  }

  const comma = ruleComma(line);
  if (comma) {
    const pair = normalizePair(comma[0], comma[1]);
    if (pair.word) return pair;
  }

  const en = splitEnglish(line);
  if (en && en.word) return en;

  // 行内任意位置的英文段（如「苹果 apple」或含重音拉丁字母「résumé」）
  const m = line.match(/[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F'’\- ]*/);
  if (m) {
    const word = m[0].trim();
    const before = line.slice(0, m.index).trim();
    const after = line.slice(m.index + m[0].length).trim();
    const meaning = [before, after].filter(Boolean).join(' ');
    if (word) return normalizePair(word, meaning);
  }

  return { word: line, meaning: '' };
}

export function isHeaderLine(line) {
  const s = String(line == null ? '' : line).trim().toLowerCase();
  if (!s) return false;
  const hasWord = /(^|[\s,，;；:：\t|])(单词|word|词汇|英文|英文单词)(?=$|[\s,，;；:：\t|])/.test(s);
  const hasMeaning = /(释义|中文|meaning|翻译|音标)/.test(s);
  return hasWord && hasMeaning;
}

export function dedupeItems(items, existingWords = []) {
  const existing = new Set(
    (existingWords || []).map((w) => String(w.word || '').toLowerCase()).filter(Boolean),
  );
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const word = String(item.word || '').replace(/\s+/g, ' ').trim();
    if (!word) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue; // 同批重复直接丢弃
    seen.add(key);
    out.push({ ...item, word, dup: existing.has(key) });
  }
  return out;
}

function finish(items, existingWords, splitBySpace) {
  let list = items;
  if (splitBySpace) {
    list = items.flatMap((it) => String(it.word || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => ({ word: w, meaning: '' })));
  }
  const deduped = dedupeItems(list, existingWords);
  return {
    items: deduped,
    stats: {
      total: deduped.length,
      newCount: deduped.filter((it) => !it.dup).length,
      dupCount: deduped.filter((it) => it.dup).length,
    },
  };
}

/** 文本（粘贴 / TXT）：逐行解析 */
export function parseText(text, { existingWords = [], splitBySpace = false, skipHeader = true } = {}) {
  const lines = String(text == null ? '' : text).replace(/^\uFEFF/, '').split(/\r?\n/);
  let start = 0;
  if (skipHeader) {
    while (start < lines.length && !cleanLine(lines[start])) start += 1;
    if (start < lines.length && isHeaderLine(lines[start])) start += 1;
  }
  const items = [];
  for (let i = start; i < lines.length; i += 1) {
    const pair = splitLine(lines[i]);
    if (pair && pair.word) items.push({ word: pair.word, meaning: pair.meaning });
  }
  return finish(items, existingWords, splitBySpace);
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const s = String(text == null ? '' : text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else if (c !== '\r') {
      field += c;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c).trim()));
}

/** CSV：支持表头 word,meaning,phonetic,syllables；无表头按列序 */
export function parseCsv(text, { existingWords = [], splitBySpace = false } = {}) {
  const rows = parseCsvRows(text);
  if (!rows.length) return finish([], existingWords, splitBySpace);

  const first = rows[0].map((c) => String(c).trim().toLowerCase());
  const hasHeader = isHeaderLine(rows[0].join(','))
    || (first.some((c) => c === 'word' || c === '单词')
      && first.some((c) => c === 'meaning' || c === '释义' || c === '中文'));

  let cols = { word: 0, meaning: 1, phonetic: 2, syllables: 3, freq: -1, phrases: -1 };
  let body = rows;
  if (hasHeader) {
    const idx = (names, fallback) => {
      const hit = first.findIndex((c) => names.includes(c));
      return hit >= 0 ? hit : fallback;
    };
    cols = {
      word: idx(['word', '单词', '词汇'], 0),
      meaning: idx(['meaning', '释义', '中文', '翻译'], 1),
      phonetic: idx(['phonetic', '音标'], 2),
      syllables: idx(['syllables', '音节'], 3),
      freq: idx(['frq', 'freq', 'freqrank', 'bnc', 'rank', '考频', '词频'], -1),
      phrases: idx(['phrases', 'collocations', '搭配', '固定搭配', '短语', '词组'], -1),
    };
    body = rows.slice(1);
  }

  const items = [];
  for (const row of body) {
    if (row.length <= 1) {
      const pair = splitLine(row[0]);
      if (pair && pair.word) {
        items.push({ word: pair.word, meaning: pair.meaning });
      }
      continue;
    }
    const word = String(row[cols.word] || '').trim();
    if (!word) continue;
    const item = { word, meaning: String(row[cols.meaning] || '').trim() };
    const phonetic = String(row[cols.phonetic] || '').trim();
    const syllables = String(row[cols.syllables] || '').trim();
    if (phonetic) item.phonetic = phonetic;
    if (syllables) item.syllables = syllables;
    if (cols.freq >= 0) {
      const fv = Number(row[cols.freq]);
      if (Number.isFinite(fv) && fv > 0) item.freq = Math.round(fv);
    }
    if (cols.phrases >= 0) {
      const pv = String(row[cols.phrases] || '').trim();
      if (pv) item.phrases = pv;
    }
    items.push(item);
  }
  return finish(items, existingWords, splitBySpace);
}

/** JSON：支持 ["apple 苹果"]、[{word, meaning, ...}]、{words:[...]} */
export function parseJson(text, { existingWords = [], splitBySpace = false } = {}) {
  let data;
  try {
    data = JSON.parse(String(text == null ? '' : text).replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new Error('JSON 解析失败，请检查文件格式');
  }
  const arr = Array.isArray(data) ? data : (Array.isArray(data?.words) ? data.words : null);
  if (!arr) throw new Error('JSON 里没有找到词表（数组或 words 字段）');

  const items = [];
  for (const entry of arr) {
    if (typeof entry === 'string') {
      const pair = splitLine(entry);
      if (pair && pair.word) items.push({ word: pair.word, meaning: pair.meaning });
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;
    const word = String(entry.word ?? entry.term ?? '').trim();
    if (!word) continue;
    const item = {
      word,
      meaning: String(entry.meaning ?? entry.definition ?? '').trim(),
    };
    if (entry.phonetic) item.phonetic = String(entry.phonetic);
    if (entry.syllables) item.syllables = String(entry.syllables);
    if (entry.etymology) item.etymology = entry.etymology;
    const freqNum = Number(entry.freqRank ?? entry.frq ?? entry.freq ?? entry.bnc ?? entry.rank);
    if (Number.isFinite(freqNum) && freqNum > 0) item.freq = Math.round(freqNum);
    const rawPhrases = entry.phrases ?? entry.collocations ?? entry.搭配 ?? entry.固定搭配;
    if (rawPhrases) item.phrases = rawPhrases;
    items.push(item);
  }
  return finish(items, existingWords, splitBySpace);
}

export function parseFile(kind, text, opts = {}) {
  if (kind === 'json') return parseJson(text, opts);
  if (kind === 'csv') return parseCsv(text, opts);
  return parseText(text, opts);
}

/** 预览页「按空格拆词」：词组拆成单词，释义清空 */
export function splitItemsBySpace(items) {
  const out = [];
  const seen = new Set();
  for (const it of items) {
    for (const part of String(it.word || '').split(/\s+/)) {
      const key = part.toLowerCase();
      if (!part || seen.has(key)) continue;
      seen.add(key);
      out.push({ word: part, meaning: '', dup: it.dup });
    }
  }
  return out;
}
