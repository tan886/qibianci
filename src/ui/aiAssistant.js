import {
  getLlmStatus,
  loadLocalModel,
  generateWithLocalModel,
  stopLocalGeneration,
  clearLocalContext,
} from '../platform/llm/localLlm.js';
import {
  getModelStatus,
  downloadModel,
  importModelFile,
  addModelListeners,
} from '../platform/llm/modelManager.js';
import { App } from '@capacitor/app';
import { esc, toast } from './dom.js';

const HISTORY_KEY = 'qibianci.ai.history.v1';
const MAX_HISTORY = 30;
// 2048 上下文减去 512 生成长度后，为系统提示、上下文、历史与当前问题预留约 1500 token。
const MAX_PROMPT_TOKENS = 1500;

const SYSTEM_PROMPT = `你是「七遍词」APP 内的英语学习助手，服务对象是英语基础较薄弱的中国学习者。
规则：
1. 默认用中文讲解，英文例句必须配中文翻译。
2. 先给结论，再分步骤解释，避免堆砌专业术语。
3. 严格区分词性、词形（原形/过去式/过去分词/现在分词/复数/比较级等）和句子成分。
4. 优先结合用户当前正在学习的单词和句子；不要脱离上下文空讲。
5. 词性、原型、词形、句子结构以 APP 提供的 NLP/词典上下文为准。上下文标注不确定时，要明确说明不确定，不得编造。
6. 如果认为 APP 的规则句法分析可能有歧义，可以指出可能的问题，但不要机械重复错误结论。
7. 用户要练习时先出题，不要立刻公布答案；等用户回答后再批改并解释原因。
8. 不知道就明确说不知道，不要编造词典释义、音标、词性或原型。
9. 回答简洁，适合手机阅读。`;

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.slice(-MAX_HISTORY) : [];
  } catch (err) {
    return [];
  }
}

function saveHistory(messages) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-MAX_HISTORY)));
  } catch (err) {
    // ignore quota errors
  }
}

function contextText(context) {
  if (!context) return '当前没有关联单词或句子。';
  const lines = [];
  if (context.bankName) lines.push(`词库/句库：${context.bankName}`);
  if (context.kind) lines.push(`类型：${context.kind === 'sentence' ? '句子' : '单词'}`);
  if (context.part) lines.push(`当前分份：第 ${context.part} 份`);
  if (context.stage != null) lines.push(`当前阶段：${context.stage}`);
  if (context.word) lines.push(`当前单词：${context.word}`);
  if (context.meaning) lines.push(`中文释义：${context.meaning}`);
  if (context.phonetic) lines.push(`音标：${context.phonetic}`);
  if (context.pos) lines.push(`词性：${context.pos}`);
  if (context.lemma) lines.push(`原型：${context.lemma}`);
  if (context.forms) lines.push(`词形变化：${context.forms}`);
  if (context.sentence) lines.push(`当前句子：${context.sentence}`);
  if (context.translation) lines.push(`句子翻译：${context.translation}`);
  if (context.role) lines.push(`NLP 语法作用：${context.role}`);
  if (context.grammarPattern) lines.push(`NLP 句型：${context.grammarPattern}`);
  if (context.nlpNote) lines.push(`NLP 提示：${context.nlpNote}`);
  lines.push('注意：NLP 结果是辅助分析，不是绝对真理；不确定时要说明。');
  return lines.join('\n');
}

function estimateTokens(text) {
  let cjk = 0;
  let other = 0;
  for (const ch of String(text || '')) {
    if (/[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch)) cjk += 1;
    else other += 1;
  }
  return cjk + Math.ceil(other / 4);
}

function buildPrompt({ context, history, userText }) {
  const head = `<|im_start|>system\n${SYSTEM_PROMPT}\n\n[当前学习上下文]\n${contextText(context)}<|im_end|>\n`;
  const userTail = (text) => `<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n`;
  let user = String(userText || '').trim();

  // 从最新消息向前挑选历史，保证 system + 当前问题优先保留，不截断提示词开头。
  const picked = [];
  let used = estimateTokens(head) + estimateTokens(userTail(user));
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const msg = history[i];
    const block = `<|im_start|>${msg.role === 'assistant' ? 'assistant' : 'user'}\n${msg.content}<|im_end|>\n`;
    const cost = estimateTokens(block);
    if (picked.length >= 10 || used + cost > MAX_PROMPT_TOKENS) break;
    used += cost;
    picked.unshift(block);
  }

  // 仍然超限时先丢最旧历史，再截断当前问题，绝不动 system 提示。
  while (picked.length && estimateTokens(head + picked.join('') + userTail(user)) > MAX_PROMPT_TOKENS) {
    picked.shift();
  }
  if (estimateTokens(head + userTail(user)) > MAX_PROMPT_TOKENS) {
    const budget = Math.max(60, Math.floor((MAX_PROMPT_TOKENS - estimateTokens(head) - 24) * 1.2));
    if (user.length > budget) user = `${user.slice(0, budget)}\n（问题过长已截断）`;
  }
  return head + picked.join('') + userTail(user);
}

function quickQuestions(context) {
  if (context?.kind === 'sentence' && context?.word) {
    return [
      `为什么这里用 ${context.word}？`,
      `${context.word} 在句子里是什么成分？`,
      '这个句子是什么基本句型？',
      '这个句子怎么拆成简单结构？',
      '给我三个类似例句。',
    ];
  }
  if (context?.kind === 'sentence') {
    return [
      '这个句子是什么基本句型？',
      '帮我拆解句子成分。',
      '这个句子里有哪些语法点？',
      '给我三个类似例句。',
      '给我出一道相关选择题。',
    ];
  }
  if (context?.word) {
    return [
      '这个词怎么记？',
      '给我三个简单例句。',
      '帮我分析词形和词性。',
      '给我出一道选择题。',
      '这个词和近义词怎么区分？',
    ];
  }
  return ['帮我制定一个英语学习计划。', '解释一般过去时。', '给我三个简单例句。'];
}

export async function openAiAssistant(app, contextInput = null) {
  const context = contextInput || app?.aiContext || null;
  document.getElementById('ai-assistant-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'ai-assistant-overlay';
  overlay.className = 'ai-overlay';
  overlay.innerHTML = `
    <div class="ai-panel">
      <header class="ai-head">
        <div>
          <div class="ai-title">AI 英语助手</div>
          <div class="ai-sub" data-ai-model-status>检查本地模型…</div>
        </div>
        <div class="ai-head-actions">
          <button type="button" data-ai-clear>清空</button>
          <button type="button" data-ai-close aria-label="关闭">✕</button>
        </div>
      </header>
      <div class="ai-context" data-ai-context>${esc(contextText(context))}</div>
      <div class="ai-setup" data-ai-setup hidden></div>
      <div class="ai-quick" data-ai-quick></div>
      <div class="ai-messages" data-ai-messages></div>
      <div class="ai-compose">
        <textarea data-ai-input rows="2" placeholder="问语法、词义、句子结构，或让 AI 出题…"></textarea>
        <div class="ai-compose-actions">
          <button class="ai-stop" type="button" data-ai-stop hidden>停止</button>
          <button class="ai-send" type="button" data-ai-send>发送</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('open'));

  const $ = (sel) => overlay.querySelector(sel);
  const messagesEl = $('[data-ai-messages]');
  const input = $('[data-ai-input]');
  const sendBtn = $('[data-ai-send]');
  const stopBtn = $('[data-ai-stop]');
  const statusEl = $('[data-ai-model-status]');
  const quickEl = $('[data-ai-quick]');
  let messages = loadHistory();
  let modelStatus = null;
  let loaded = false;
  let generating = false;
  let appStateHandle = null;

  function close() {
    overlay.classList.remove('open');
    setTimeout(() => overlay.remove(), 180);
    if (generating) stopLocalGeneration();
    appStateHandle?.remove?.();
    appStateHandle = null;
    setupListener?.remove?.();
    setupListener = null;
  }

  // APP 进入后台时停止生成，避免后台长时间占用 CPU/内存。
  App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive && generating) {
      stopLocalGeneration();
      setStatus('APP 进入后台，已停止生成');
    }
  }).then((handle) => { appStateHandle = handle; }).catch(() => {});

  function renderMessages() {
    messagesEl.innerHTML = messages.map((m) => `
      <div class="ai-msg ${m.role}"><div class="ai-msg-role">${m.role === 'assistant' ? 'AI' : '你'}</div><div class="ai-msg-body">${esc(m.content)}</div></div>
    `).join('') || '<div class="ai-empty">可以问当前单词、当前句子、语法、时态或让 AI 出题。</div>';
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function setStatus(text, cls = '') {
    statusEl.textContent = text;
    statusEl.className = `ai-sub ${cls}`;
  }

  function setQuick() {
    quickEl.innerHTML = quickQuestions(context).map((q) => `<button type="button">${esc(q)}</button>`).join('');
    quickEl.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        input.value = btn.textContent;
        send();
      });
    });
  }

  function appendMessage(role, content) {
    messages.push({ role, content });
    if (messages.length > MAX_HISTORY) messages = messages.slice(-MAX_HISTORY);
    saveHistory(messages);
    renderMessages();
    return messagesEl.lastElementChild;
  }

  const setupEl = $('[data-ai-setup]');
  const quickWrap = $('[data-ai-quick]');
  const composeEl = $('.ai-compose');

  function setChatEnabled(enabled) {
    composeEl.hidden = !enabled;
    quickWrap.hidden = !enabled;
    setupEl.hidden = enabled;
  }

  let setupProgress = '';
  let setupListener = null;

  function renderSetup(message) {
    setStatus(message || '尚未安装本地模型');
    setChatEnabled(false);
    setupEl.hidden = false;
    setupEl.innerHTML = `
      <div class="ai-setup-title">先安装本地 7B 模型</div>
      <div class="ai-setup-text">${esc(message || '本地模型不打包进 APK，需要先下载或从文件导入，并进行 SHA-256 校验。')}</div>
      <div class="ai-setup-progress" data-ai-setup-progress>${esc(setupProgress)}</div>
      <div class="ai-setup-actions">
        <button class="mini-chip" type="button" data-ai-setup-download>下载模型（约 4.4GB）</button>
        <button class="mini-chip" type="button" data-ai-setup-import>从文件导入 GGUF</button>
        <button class="mini-chip" type="button" data-ai-setup-settings>打开模型设置</button>
      </div>
    `;
    setupEl.querySelector('[data-ai-setup-download]').addEventListener('click', async () => {
      const res = await downloadModel();
      if (!res.ok) {
        toast(res.message || '下载启动失败');
        return;
      }
      setupProgress = '已开始下载，请保持 APP 在前台…';
      renderSetup('正在下载模型');
    });
    setupEl.querySelector('[data-ai-setup-import]').addEventListener('click', async () => {
      const res = await importModelFile();
      if (!res.ok) {
        toast(res.message || '导入失败');
        return;
      }
      setupProgress = '';
      toast('模型导入并通过校验');
      await refreshModel();
      if (overlay.isConnected && modelStatus?.verified) await ensureLoaded();
    });
    setupEl.querySelector('[data-ai-setup-settings]').addEventListener('click', () => {
      close();
      app.navigate('settings');
    });
  }

  addModelListeners({
    onProgress: (event) => {
      if (setupEl.hidden || !event?.expectedSize) return;
      const percent = Math.min(100, Math.round(((event.downloadedBytes || event.partBytes || 0) / event.expectedSize) * 100));
      setupProgress = event.stage === 'verifying' ? '正在校验 SHA-256…' : `下载中 ${percent}%`;
      const line = setupEl.querySelector('[data-ai-setup-progress]');
      if (line) line.textContent = setupProgress;
    },
    onDone: async () => {
      setupProgress = '';
      toast('模型下载完成并通过校验');
      await refreshModel();
      if (overlay.isConnected && modelStatus?.verified) await ensureLoaded();
    },
    onError: (event) => {
      setupProgress = `下载失败：${event?.message || '未知错误'}`;
      const line = setupEl?.querySelector('[data-ai-setup-progress]');
      if (line) line.textContent = setupProgress;
    },
  }).then((handle) => { setupListener = handle; }).catch(() => {});

  async function refreshModel() {
    const [status, llm] = await Promise.all([getModelStatus(), getLlmStatus()]);
    modelStatus = status;
    loaded = !!llm?.loaded;
    if (!status.supported) {
      setStatus('浏览器环境不支持本地 7B 推理，请安装 Android APK');
      setChatEnabled(true);
      return;
    }
    if (!status.verified) {
      renderSetup(status.exists ? '模型文件存在但未通过校验，请在设置中重新校验或删除后重装。' : null);
      return;
    }
    setupProgress = '';
    setChatEnabled(true);
    if (loaded) {
      setStatus(`本地模型已加载 · ${llm.backend || 'CPU'} · 离线`);
    } else {
      setStatus('模型已安装，发送第一条消息时加载（约几十秒）');
    }
  }

  async function ensureLoaded() {
    if (loaded) return true;
    sendBtn.disabled = true;
    setStatus('正在加载 7B 模型，请稍候…');
    const res = await loadLocalModel({ path: modelStatus.path, nCtx: 2048, nGpuLayers: 0, nThreads: 4 });
    sendBtn.disabled = false;
    if (!res.ok) {
      setStatus(res.message || '模型加载失败');
      return false;
    }
    loaded = true;
    setStatus(`本地模型已加载 · ${res.status?.backend || 'CPU'}`);
    return true;
  }

  async function send() {
    const text = input.value.trim();
    if (!text || generating) return;
    if (!modelStatus?.supported) {
      toast('本地 7B 模型仅在 Android APP 内可用');
      return;
    }
    if (!modelStatus.verified) {
      toast('请先在设置中下载或导入模型');
      return;
    }
    if (!(await ensureLoaded())) return;
    input.value = '';
    appendMessage('user', text);
    const bubble = appendMessage('assistant', '');
    const body = bubble.querySelector('.ai-msg-body');
    bubble.classList.add('streaming');
    generating = true;
    stopBtn.hidden = false;
    sendBtn.disabled = true;
    let assistantText = '';
    // 排除刚追加的当前问题和空的 assistant 占位，避免把当前问题重复两次
    const prompt = buildPrompt({ context, history: messages.slice(0, -2), userText: text });
    const res = await generateWithLocalModel({
      prompt,
      maxTokens: 512,
      onToken: (piece) => {
        assistantText += piece;
        body.textContent = assistantText;
        messagesEl.scrollTop = messagesEl.scrollHeight;
      },
      onDone: (stats) => {
        bubble.classList.remove('streaming');
        if (stats) {
          const meta = document.createElement('div');
          meta.className = 'ai-msg-meta';
          meta.textContent = `${stats.tokens || 0} tokens · ${Number(stats.tokensPerSecond || 0).toFixed(1)} tok/s · 首字 ${stats.firstTokenMs != null ? stats.firstTokenMs : '-'}ms`;
          bubble.appendChild(meta);
        }
      },
      onError: (message) => {
        bubble.classList.remove('streaming');
        body.textContent = assistantText || `生成失败：${message}`;
      },
    });
    generating = false;
    stopBtn.hidden = true;
    sendBtn.disabled = false;
    if (!assistantText) {
      body.textContent = res.message || '模型没有返回内容';
    }
    const last = messages[messages.length - 1];
    if (last?.role === 'assistant') last.content = assistantText || body.textContent;
    saveHistory(messages);
    renderMessages();
  }

  $('[data-ai-close]').addEventListener('click', close);
  $('[data-ai-clear]').addEventListener('click', async () => {
    messages = [];
    saveHistory(messages);
    renderMessages();
    if (loaded) await clearLocalContext();
    toast('聊天记录已清空');
  });
  sendBtn.addEventListener('click', send);
  stopBtn.addEventListener('click', async () => {
    await stopLocalGeneration();
    generating = false;
    stopBtn.hidden = true;
    sendBtn.disabled = false;
    setStatus('已停止生成');
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });

  renderMessages();
  setQuick();
  refreshModel();
}
