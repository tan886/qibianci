let synth = null;

function getSynth() {
  if (synth) return synth;
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  synth = window.speechSynthesis;
  return synth;
}

/** 发音前清洗词形：去掉括号注释，只留字母数字、空格、撇号、连字符 */
export function cleanSpeechText(word) {
  return String(word || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^A-Za-z0-9'’\- ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function speak(word) {
  const text = cleanSpeechText(word);
  if (!text) return false;
  const engine = getSynth();
  if (!engine) return false;
  try {
    engine.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.9;
    engine.speak(utterance);
    return true;
  } catch (err) {
    console.warn('发音失败', err);
    return false;
  }
}
