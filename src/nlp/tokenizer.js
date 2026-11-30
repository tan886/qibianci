const WORD_RE = /[A-Za-z]+(?:['’\-][A-Za-z]+)*/g;

/**
 * 句子分词：只用于界面渲染和词索引，保留原句所有空格、标点、大小写。
 * 返回的 token 带 start/end，供 NLP token 对齐使用。
 */
export function tokenizeSentence(text) {
  const source = String(text == null ? '' : text);
  const out = [];
  let last = 0;
  let wordIndex = 0;
  WORD_RE.lastIndex = 0;
  let match = WORD_RE.exec(source);
  while (match) {
    if (match.index > last) {
      out.push({ text: source.slice(last, match.index), isWord: false, start: last, end: match.index });
    }
    out.push({
      text: match[0],
      isWord: true,
      wordIndex,
      lower: match[0].toLowerCase().replace(/[’]/g, "'"),
      start: match.index,
      end: match.index + match[0].length,
    });
    wordIndex += 1;
    last = match.index + match[0].length;
    match = WORD_RE.exec(source);
  }
  if (last < source.length) {
    out.push({ text: source.slice(last), isWord: false, start: last, end: source.length });
  }
  return out;
}

export function tokensToHtmlSegments(sentence) {
  return tokenizeSentence(sentence);
}

export function wordsOf(tokens) {
  return (tokens || []).filter((t) => t.isWord);
}
