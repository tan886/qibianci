import { speakText } from './tts/engine.js';
import { toast } from '../ui/dom.js';

/** 清洗词形：去掉括号注释，保留英文与带重音拉丁字母、数字、空格、撇号、连字符 */
export function cleanSpeechText(word) {
  return String(word || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^A-Za-z\u00C0-\u024F0-9'’\- ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 将考试用法型搭配清洗为适合 TTS 自然连读的英文短语：
 * - `be/become aware of` -> `be aware of`
 * - `prohibit sb. from doing sth.` -> `prohibit somebody from doing something`
 */
export function cleanCollocationSpeech(phrase) {
  let s = String(phrase || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .trim();
  if (!s) return '';
  // 斜杠双选项取前者（如 be/become -> be, talks/negotiations -> talks, sb./sth. -> sb.）
  s = s.replace(/([A-Za-z\u00C0-\u024F'’\-.]+)\s*\/\s*[A-Za-z\u00C0-\u024F'’\-.]+/g, '$1');
  s = s
    .replace(/\bsb\.'s\b/gi, "somebody's")
    .replace(/\bsb\./gi, 'somebody')
    .replace(/\bsth\./gi, 'something')
    .replace(/\.\.\.|…/g, ' ');
  return cleanSpeechText(s);
}

/**
 * 兼容旧调用：同步返回是否提交了朗读任务。
 * 内部按当前设置选择在线语音（自动缓存离线 MP3，断网未缓存自动回退系统 TTS）或手机本地语音；失败时内部 toast。
 */
export function speak(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  speakText(value)
    .then((res) => {
      if (!res?.ok) toast(res?.message || '发音失败');
    })
    .catch((err) => toast(err?.message || '发音失败'));
  return true;
}

export { speakText };
