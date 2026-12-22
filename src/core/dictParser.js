const WORD_ALIASES = ['word', '单词', '词汇', 'headword', 'term', '英文', '英文单词'];
const PHONETIC_ALIASES = ['phonetic', '音标', 'ipa', 'pronunciation'];
const MEANING_ALIASES = ['translation', '释义', '中文', 'meaning', 'definition', '定义', 'trans'];
const POS_ALIASES = ['pos', '词性', 'part of speech'];
const FREQ_ALIASES = ['frq', 'freq', 'freqrank', 'bnc', 'rank', '考频', '词频'];

function norm(value) {
  return String(value == null ? '' : value).replace(/^\uFEFF/, '').trim().toLowerCase();
}

function indexOfAlias(header, aliases) {
  for (const alias of aliases) {
    const idx = header.findIndex((cell) => norm(cell) === alias);
    if (idx >= 0) return idx;
  }
  return -1;
}

/**
 * 自动识别列名（大小写不敏感）。ECDICT 表头
 * word,phonetic,definition,translation,pos 会优先把 translation 当释义列。
 */
export function detectDictColumns(header) {
  const cells = (header || []).map(norm);
  const word = indexOfAlias(cells, WORD_ALIASES);
  const phonetic = indexOfAlias(cells, PHONETIC_ALIASES);
  const meaning = indexOfAlias(cells, MEANING_ALIASES);
  const pos = indexOfAlias(cells, POS_ALIASES);
  const freq = indexOfAlias(cells, FREQ_ALIASES);
  const fallbackMeaning = indexOfAlias(cells, ['definition', '定义']);
  const hasHeader = word >= 0 && (meaning >= 0 || phonetic >= 0);
  return {
    word,
    phonetic,
    meaning,
    pos,
    freq,
    fallbackMeaning: fallbackMeaning !== meaning ? fallbackMeaning : -1,
    hasHeader,
  };
}

export function mappingFromHeader(header) {
  return detectDictColumns(header);
}

/** 把 CSV/TSV 行按映射变成词典条目 */
export function dictEntryFromRow(row, mapping) {
  if (!row) return null;
  const word = String(row[mapping.word] ?? '').trim();
  if (!word) return null;
  const key = word.toLowerCase();
  const phonetic = mapping.phonetic >= 0 ? String(row[mapping.phonetic] ?? '').trim() : '';
  let meaning = mapping.meaning >= 0 ? String(row[mapping.meaning] ?? '').trim() : '';
  if (!meaning && mapping.fallbackMeaning >= 0) {
    meaning = String(row[mapping.fallbackMeaning] ?? '').trim();
  }
  meaning = meaning
    .replace(/\\n/g, '；')
    .replace(/\s*\n\s*/g, '；')
    .trim();
  const pos = mapping.pos >= 0 ? String(row[mapping.pos] ?? '').trim() : '';
  const freqRaw = mapping.freq >= 0 ? Number(row[mapping.freq]) : NaN;
  const freq = Number.isFinite(freqRaw) && freqRaw > 0 ? Math.round(freqRaw) : 0;
  if (!phonetic && !meaning) return null;
  const entry = { word: key, original: word };
  if (phonetic) entry.phonetic = phonetic;
  if (meaning) entry.meaning = meaning;
  if (pos) entry.pos = pos;
  if (freq > 0) entry.freq = freq;
  return entry;
}

/** JSON 词典：数组对象，字段名兼容 ECDICT / 常见中英列名 */
export function parseDictJson(text) {
  let data;
  try {
    data = JSON.parse(String(text == null ? '' : text).replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new Error('JSON 词典解析失败，请检查文件格式');
  }
  const arr = Array.isArray(data)
    ? data
    : (Array.isArray(data?.words) ? data.words : (Array.isArray(data?.dict) ? data.dict : null));
  if (!arr) throw new Error('JSON 里没有找到词典数组');
  const out = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const word = String(item.word ?? item.单词 ?? item.headword ?? item.term ?? '').trim();
    if (!word) continue;
    const phonetic = String(item.phonetic ?? item.音标 ?? item.ipa ?? '').trim();
    let meaning = String(
      item.translation ?? item.meaning ?? item.definition ?? item.释义 ?? item.中文 ?? '',
    ).trim();
    meaning = meaning.replace(/\\n/g, '；').replace(/\s*\n\s*/g, '；');
    const pos = String(item.pos ?? item.词性 ?? '').trim();
    const freqRaw = Number(item.frq ?? item.freq ?? item.freqRank ?? item.bnc ?? item.rank);
    const freq = Number.isFinite(freqRaw) && freqRaw > 0 ? Math.round(freqRaw) : 0;
    if (!phonetic && !meaning) continue;
    out.push({
      word: word.toLowerCase(),
      original: word,
      ...(phonetic ? { phonetic } : {}),
      ...(meaning ? { meaning } : {}),
      ...(pos ? { pos } : {}),
      ...(freq > 0 ? { freq } : {}),
    });
  }
  return out;
}

/** 流式 CSV 行解析器：支持引号、"" 转义、引号内换行 */
export function createDelimitedParser(delimiter = ',') {
  const delim = delimiter === '\\t' ? '\t' : delimiter;
  let field = '';
  let row = [];
  let inQuotes = false;
  let pendingCR = false;

  function endField() {
    row.push(field);
    field = '';
  }

  function endRow() {
    endField();
    const out = row;
    row = [];
    return out;
  }

  return {
    push(chunk) {
      const rows = [];
      const text = String(chunk || '');
      for (let i = 0; i < text.length; i += 1) {
        const c = text[i];
        if (pendingCR) {
          pendingCR = false;
          if (c === '\n') continue;
        }
        if (inQuotes) {
          if (c === '"') {
            if (text[i + 1] === '"') {
              field += '"';
              i += 1;
            } else {
              inQuotes = false;
            }
          } else {
            field += c;
          }
          continue;
        }
        if (c === '"') {
          inQuotes = true;
        } else if (c === delim) {
          endField();
        } else if (c === '\n') {
          rows.push(endRow());
        } else if (c === '\r') {
          pendingCR = true;
          rows.push(endRow());
        } else {
          field += c;
        }
      }
      return rows;
    },
    finish() {
      const rows = [];
      if (field.length || row.length) rows.push(endRow());
      return rows;
    },
  };
}

export function parseDelimitedText(text, delimiter = ',') {
  const parser = createDelimitedParser(delimiter);
  const rows = parser.push(text);
  rows.push(...parser.finish());
  return rows.filter((r) => r.some((cell) => String(cell).trim()));
}

/** TXT：优先制表符，其次逗号，否则整行按第一个空格拆 */
export function parseDictTxtLine(line) {
  const raw = String(line == null ? '' : line).replace(/^\uFEFF/, '').trim();
  if (!raw) return null;
  if (raw.includes('\t')) {
    const [word, phonetic, ...rest] = raw.split('\t');
    return dictEntryFromRow([word, phonetic, rest.join(' ')], { word: 0, phonetic: 1, meaning: 2, pos: -1 });
  }
  if (raw.includes(',')) {
    return dictEntryFromRow(raw.split(','), { word: 0, phonetic: 1, meaning: 2, pos: 3 });
  }
  const m = raw.match(/^([A-Za-z][A-Za-z'’\- ]*?)\s+(.*)$/);
  if (!m) return null;
  return dictEntryFromRow([m[1], '', m[2]], { word: 0, phonetic: -1, meaning: 2, pos: -1 });
}
