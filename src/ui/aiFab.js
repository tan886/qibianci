import { openAiAssistant } from './aiAssistant.js';

let currentFab = null;
let currentApp = null;

export function mountAiFab(app) {
  unmountAiFab();
  currentApp = app;
  const btn = document.createElement('button');
  btn.className = 'ai-fab';
  btn.type = 'button';
  btn.setAttribute('aria-label', '打开 AI 英语助手');
  btn.textContent = 'AI';
  btn.addEventListener('click', () => {
    openAiAssistant(currentApp, currentApp?.aiContext || null);
  });
  document.body.appendChild(btn);
  currentFab = btn;
}

export function unmountAiFab() {
  if (currentFab) {
    currentFab.remove();
    currentFab = null;
  }
  currentApp = null;
}

export function setAiContext(app, context) {
  if (app) app.aiContext = context;
}

export function setWordAiContext(app, word, {
  sentence = false,
  track = null,
  part = 0,
  stage = null,
  phase = '',
} = {}) {
  if (!app) return;
  const bankName = track?.plan?.bankName || track?.name || '';
  app.aiContext = {
    kind: sentence ? 'sentence' : 'word',
    bankName,
    part,
    stage,
    phase,
    word: sentence ? '' : (word?.word || ''),
    sentence: sentence ? (word?.word || '') : '',
    translation: sentence ? (word?.meaning || '') : '',
    meaning: sentence ? '' : (word?.meaning || ''),
    phonetic: sentence ? '' : (word?.phonetic || ''),
    pos: sentence ? '' : (word?.pos || ''),
    wordId: word?.id || '',
  };
}
