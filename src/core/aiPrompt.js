/**
 * 提示词与上下文管理（纯函数，便于单元测试）。
 *
 * 约束：
 * - 当前用户问题与系统提示词优先保留；
 * - 历史从新到旧挑选，超出预算先丢最旧历史；
 * - 任何压缩都要通过 compressed 告诉 UI，不能静默截断。
 */

export const SYSTEM_PROMPT_BASE = `你是「七遍词」APP 中的 AI 助手。用户主要用这个 APP 学英语，也会问其他正常问题。
回答风格：
1. 直接回答用户提出的问题，先给结论，再按需解释；不要无故拒绝正常的知识问题。
2. 不要因为话题敏感、存在争议或包含某些关键词就自动拒绝。涉及争议时，客观说明不同观点。
3. 不确定就明确说“不确定”，不要编造事实、来源或数据；不要频繁加免责声明，不要主动说教。
4. 用户问什么就围绕什么回答，不要强行把话题拉回英语学习；不要每次重复自我介绍，也不要在开头反复说“作为AI”。
5. 回答长度跟随用户要求：要求详细就充分解释，要求简短就简洁回答，要求举例就给具体例子，要求分析就做逻辑分析。
6. 默认用中文回答；英文例句配中文翻译。避免堆砌专业术语，必须使用时用一句话解释。

英语学习场景（仅当用户确实在问英语时适用）：
7. 解释单词时，按需给出词义、词性、音标和必要例句；用户要求逐词解释时再逐词分析。
8. 解释句子时，按需给出结构、成分、时态语态等分析；简单问题不要讲得过于复杂。
9. 用户要练习时先出题，等用户回答后再批改并解释原因。
10. 词性、词形、句子结构以 APP 提供的 NLP/词典上下文为准；不确定要说明，不得编造。`;

export const AI_MODES = [
  { id: 'beginner', label: '初学者', desc: '中文、逐步、少术语' },
  { id: 'detailed', label: '详细讲解', desc: '展开语法与结构' },
  { id: 'concise', label: '简洁回答', desc: '只给结论和要点' },
  { id: 'english', label: '英语交流', desc: '英文回答，必要时中文注释' },
];

export const MODE_PROMPTS = {
  beginner: `【回答模式：初学者】
- 用中文解释，句子短、步骤清楚。
- 一次只讲一个知识点，先讲最关键的，再补充细节。
- 专业术语出现时立刻用日常语言解释。
- 有当前单词/句子时优先用它举例；没有就正常回答，不要虚构学习内容。`,
  detailed: `【回答模式：详细讲解】
- 可以展开语法体系、句子成分、时态语态和非谓语。
- 先给整体结论，再分层拆解，最后给 1-2 个对比例句。
- 仍然使用中文讲解，英文例句配翻译。`,
  concise: `【回答模式：简洁】
- 直接给答案，最多 5 条要点。
- 除非用户追问，不展开背景知识。
- 不复述用户的问题。`,
  english: `【回答模式：英语交流】
- 主要用英文回答，难度控制在初级到中级。
- 关键语法点或用户可能不懂的词，用括号补充简短中文。
- 如果用户用中文提问，先用英文回答，再给一句中文总结。`,
};

export const SCENARIO_PROMPTS = {
  word: `【场景：单词助手】
围绕当前单词回答：含义、词性、音标、常见搭配、词根词缀、记忆方法、常见误用、例句及翻译。
不要一次塞入全部内容；用户没问的维度最多用一行带过。`,
  sentence: `【场景：句子助手】
围绕当前句子分析：主语、谓语、宾语、表语、定语、状语、补语、从句、时态、语态、非谓语、句子结构、翻译、逐个单词解释。
以用户当前句子为中心，不要生成无关长文。`,
  correction: `【场景：英语纠错】
用户会给你一个英文句子。请：
1. 先判断是否正确；
2. 正确则说明原因；
3. 错误则指出具体错误位置；
4. 给出修改后的句子；
5. 用初学者能懂的话解释语法；
6. 给一个更自然的表达。`,
  general: `【场景：通用英语学习】
围绕用户的问题回答，必要时结合当前学习上下文。`,
};

export function estimateTokens(text) {
  let cjk = 0;
  let other = 0;
  for (const ch of String(text || '')) {
    if (/[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch)) cjk += 1;
    else other += 1;
  }
  return cjk + Math.ceil(other / 2.5);
}

export function contextText(context) {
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

export function scenarioFromContext(context) {
  if (context?.kind === 'sentence') return 'sentence';
  if (context?.word) return 'word';
  return 'general';
}

export function systemPrompt(mode = 'beginner', scenario = 'general') {
  const modeText = MODE_PROMPTS[mode] || MODE_PROMPTS.beginner;
  const scenarioText = SCENARIO_PROMPTS[scenario] || SCENARIO_PROMPTS.general;
  return `${SYSTEM_PROMPT_BASE}\n\n${modeText}\n\n${scenarioText}`;
}

function userTurn(text) {
  return `<|im_start|>user\n${text}<|im_end|>\n<|im_start|>assistant\n`;
}

function historyTurn(msg) {
  const role = msg.role === 'assistant' ? 'assistant' : 'user';
  return `<|im_start|>${role}\n${msg.content}<|im_end|>\n`;
}

/**
 * @returns {{prompt:string, usedTokens:number, budget:number, historyCount:number,
 *            compressed:boolean, truncatedUser:boolean, droppedHistory:number}}
 */
export function buildPrompt({
  mode = 'beginner',
  scenario = 'general',
  context = null,
  history = [],
  userText = '',
  contextSize = 2048,
  maxTokens = 512,
  maxPromptTokens = 1500,
} = {}) {
  // 只有用户确实关联了单词/句子时才注入学习上下文；
  // 否则不要生成“当前没有关联单词或句子”这类占位内容，避免干扰普通提问。
  const ctxText = context ? contextText(context) : '';
  const head = `<|im_start|>system\n${systemPrompt(mode, scenario)}${ctxText ? `\n\n[当前学习上下文]\n${ctxText}` : ''}<|im_end|>\n`;
  let user = String(userText || '').trim();
  const reserve = Math.max(64, maxTokens + 96);
  const budget = Math.max(256, Math.min(maxPromptTokens, contextSize - reserve));
  let used = estimateTokens(head) + estimateTokens(userTurn(user));
  const picked = [];
  let dropped = 0;

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const msg = history[i];
    if (!msg?.content) continue;
    const block = historyTurn(msg);
    const cost = estimateTokens(block);
    if (picked.length >= 10 || used + cost > budget) break;
    used += cost;
    picked.unshift(block);
  }

  let compressed = picked.length < history.filter((m) => m?.content).length;
  while (picked.length && estimateTokens(head + picked.join('') + userTurn(user)) > budget) {
    picked.shift();
    dropped += 1;
    compressed = true;
  }

  let truncatedUser = false;
  if (estimateTokens(head + userTurn(user)) > budget) {
    // 估算 token 与字符的比例，给用户问题留最后的空间。
    const available = Math.max(120, budget - estimateTokens(head) - 32);
    const allowedChars = Math.max(80, Math.floor(available * 1.6));
    if (user.length > allowedChars) {
      user = `${user.slice(0, allowedChars)}\n（问题过长已截断）`;
      truncatedUser = true;
      compressed = true;
    }
  }

  const prompt = head + picked.join('') + userTurn(user);
  return {
    prompt,
    usedTokens: estimateTokens(prompt),
    budget,
    historyCount: picked.length,
    compressed,
    truncatedUser,
    droppedHistory: dropped,
  };
}

export function quickQuestions(context, scenario = scenarioFromContext(context)) {
  if (scenario === 'sentence' && context?.word) {
    return [
      `为什么这里用 ${context.word}？`,
      `${context.word} 在句子里是什么成分？`,
      '这个句子是什么基本句型？',
      '这个句子怎么拆成简单结构？',
      '给我三个类似例句。',
    ];
  }
  if (scenario === 'sentence') {
    return [
      '这个句子是什么基本句型？',
      '帮我拆解句子成分。',
      '这个句子里有哪些语法点？',
      '给我三个类似例句。',
      '给我出一道相关选择题。',
    ];
  }
  if (scenario === 'word') {
    return [
      '这个词怎么记？',
      '给我三个简单例句。',
      '帮我分析词形和词性。',
      '给我出一道选择题。',
      '这个词和近义词怎么区分？',
    ];
  }
  if (scenario === 'correction') {
    return ['帮我检查这句话的语法。', '这句话有更自然的说法吗？', '解释一下这句话的时态。'];
  }
  return [
    '帮我制定一个英语学习计划。',
    '解释一般过去时。',
    '给我三个简单例句。',
    '怎样区分 since 和 for？',
  ];
}
