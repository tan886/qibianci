import { speakText } from './baiduTts.js';
import { toast } from '../ui/dom.js';

/** 清洗词形：去掉括号注释，只留字母数字、空格、撇号、连字符 */
export function cleanSpeechText(word) {
  return String(word || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^A-Za-z0-9'’\- ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 兼容旧调用：同步返回是否提交了朗读任务。
 * 先查本地缓存 → 百度合成 → 系统 TTS；失败时内部 toast。
 */
export function speak(text, params = null) {
  const value = String(text || '').trim();
  if (!value) return false;
  speakText(value, { params })
    .then((res) => {
      if (!res?.ok) toast(res?.message || '发音失败');
    })
    .catch((err) => toast(err?.message || '发音失败'));
  return true;
}

export { speakText };
