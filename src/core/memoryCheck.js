export const MEMORY_CHECK_TIMEOUT_MS = 3000;
export const MEMORY_CHECK_MIN_SEC = 1;
export const MEMORY_CHECK_MAX_SEC = 30;
export const MEMORY_CHECK_PRESET_SECS = [2, 3, 5, 8];
export const HARD_CHECK_DEFAULT_SEC = 5;
export const HARD_CHECK_PRESET_SECS = [3, 5, 8, 10];
export const MEMORY_CHECK_MODES = ['en-cn', 'cn-en', 'mixed', 'audio'];
export const HARD_ELIMINATION_TARGET_PASSES = 2;
export const MIN_HARD_BATCH_SIZE = 20;
export const MAX_HARD_BATCH_SIZE = 200;
export const DEFAULT_HARD_BATCH_SIZE = 30;
export const HARD_BATCH_PRESETS = [25, 30, 50, 0];
export const MIN_REQUEUE_GAP = 6;

export const MEMORY_CHECK_MODE_META = {
  'en-cn': {
    label: '看英想中',
    short: '英 → 中',
    desc: '看英文单词，限时想起中文意思',
  },
  'cn-en': {
    label: '看中想英',
    short: '中 → 英',
    desc: '看中文释义，限时想起英文单词',
  },
  mixed: {
    label: '双向混合',
    short: '英 ⇄ 中',
    desc: '每词随机抽考「看英想中」或「看中想英」',
  },
  audio: {
    label: '听音辨词',
    short: '听音 → 词义',
    desc: '只听单词发音，限时想起英文拼写与中文意思',
  },
};

export function normalizeMemoryCheckMode(mode) {
  return MEMORY_CHECK_MODES.includes(mode) ? mode : 'en-cn';
}

export function normalizeMemoryCheckSec(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return 3;
  const rounded = Math.round(n * 2) / 2;
  return Math.min(MEMORY_CHECK_MAX_SEC, Math.max(MEMORY_CHECK_MIN_SEC, rounded));
}

export function memoryCheckSecToMs(sec) {
  return Math.round(normalizeMemoryCheckSec(sec) * 1000);
}

export function formatSecLabel(sec) {
  const s = normalizeMemoryCheckSec(sec);
  return Number.isInteger(s) ? String(s) : s.toFixed(1);
}

/** 归一化难词分组大小：0 表示全部一起测；其余强制落在 [20, 200]，防止组过小造成瞬时记忆误判 */
export function normalizeHardBatchSize(raw) {
  if (raw === 0 || raw === '0' || raw === 'all') return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_HARD_BATCH_SIZE;
  return Math.min(MAX_HARD_BATCH_SIZE, Math.max(MIN_HARD_BATCH_SIZE, Math.round(n)));
}

/**
 * 将难词数组切分为若干组：
 * - 当尾组不足 MIN_HARD_BATCH_SIZE (20) 时，与前一组自动合并；
 * - 若合并后 >= 40 词，再均分为两组，确保每组都 >= 20 词。
 */
export function splitHardWordsIntoBatches(words = [], batchSize = DEFAULT_HARD_BATCH_SIZE) {
  const list = Array.isArray(words) ? words : [];
  if (!list.length) return [];
  const size = normalizeHardBatchSize(batchSize);
  if (size === 0 || list.length <= size) return [list.slice()];

  const chunks = [];
  for (let i = 0; i < list.length; i += size) {
    chunks.push(list.slice(i, i + size));
  }
  if (chunks.length >= 2 && chunks[chunks.length - 1].length < MIN_HARD_BATCH_SIZE) {
    const tail = chunks.pop();
    const prev = chunks.pop();
    const combined = [...prev, ...tail];
    if (combined.length >= MIN_HARD_BATCH_SIZE * 2) {
      const half = Math.ceil(combined.length / 2);
      chunks.push(combined.slice(0, half), combined.slice(half));
    } else {
      chunks.push(combined);
    }
  }
  return chunks;
}

/**
 * 将答对 1/2 次或犹豫待重练的难词追加到队尾；
 * 若当前位置到队尾不足 minGap 张卡，自动从易混候选词/本组已测词中插入干扰垫词，
 * 避免“刚答对第一遍、几秒后马上再考一遍”的瞬时记忆误判。
 */
export function appendRequeuedItemWithSpacer(
  queue,
  currentIndex,
  requeuedItem,
  { minGap = MIN_REQUEUE_GAP, extraCandidates = [] } = {},
) {
  if (!Array.isArray(queue) || !requeuedItem) return { spacersAdded: 0 };
  const remainingAhead = Math.max(0, queue.length - 1 - Math.max(0, currentIndex));
  const needed = Math.max(0, minGap - remainingAhead);
  let spacersAdded = 0;

  if (needed > 0) {
    const blockedKeys = new Set([
      requeuedItem.key,
      ...queue.slice(Math.max(0, currentIndex + 1)).map((x) => x?.key).filter(Boolean),
    ]);
    const pool = [];
    const seenPoolKeys = new Set();

    const pushCandidate = (cand) => {
      if (!cand?.word?.word) return;
      const key = String(cand.key || cleanWordText(cand.word.word).toLowerCase()).trim();
      if (!key || blockedKeys.has(key) || seenPoolKeys.has(key)) return;
      seenPoolKeys.add(key);
      pool.push({ ...cand, key });
    };

    for (const c of extraCandidates || []) pushCandidate(c);
    const pastNonSpacers = [];
    const pastSpacers = [];
    for (let i = Math.max(0, currentIndex - 1); i >= 0; i -= 1) {
      const row = queue[i];
      if (!row?.word?.word) continue;
      if (row.isEchoSpacer) pastSpacers.push(row);
      else pastNonSpacers.push(row);
    }
    for (const row of pastNonSpacers) pushCandidate(row);
    for (const row of pastSpacers) pushCandidate(row);

    for (let i = 0; i < Math.min(needed, pool.length); i += 1) {
      const cand = pool[i];
      queue.push({
        ...cand,
        cardMode: cand.cardMode || requeuedItem.cardMode || 'en-cn',
        isConfusableCompanion: true,
        isEchoSpacer: true,
        pairedWith: requeuedItem.word?.word || '',
      });
      spacersAdded += 1;
    }
  }

  queue.push(requeuedItem);
  return { spacersAdded };
}

const MERGEABLE_FIELDS = [
  'meaning',
  'phonetic',
  'pos',
  'note',
  'syllables',
  'example',
  'exampleZh',
];

function cleanWordText(raw) {
  return String(raw || '').replace(/\s+/g, ' ').trim();
}

function fillMissingWordFields(target, source) {
  for (const field of MERGEABLE_FIELDS) {
    if (!String(target[field] || '').trim() && String(source[field] || '').trim()) {
      target[field] = String(source[field]).trim();
    }
  }
}

export const HARD_UNIT_OPTION_ID = '__unified_hard_bank__';

/** 过滤出可在记忆强度检测中选择测试的单词单元（排除句子库与统一难词本） */
export function filterSelectableUnitBanks(banks = [], hardBankId = '') {
  return (banks || []).filter((b) => (
    b
    && (b.kind || 'word') !== 'sentence'
    && b.id !== hardBankId
    && !b.isUnifiedHardBank
    && String(b.name || '').trim() !== '难词本'
  ));
}

/** 构造记忆检测可选列表：固定将「难词本」置顶排在第 1 位（首个 Lesson 之前） */
export function buildSelectableCheckEntries(hardInfo = null, unitEntries = []) {
  const hardEntry = {
    bank: hardInfo?.bank || {
      id: HARD_UNIT_OPTION_ID,
      name: '难词本',
      kind: 'word',
      isUnifiedHardBank: true,
    },
    words: Array.isArray(hardInfo?.track?.words) ? hardInfo.track.words : [],
    isHardEntry: true,
  };
  const normalEntries = (unitEntries || []).map((entry) => ({
    ...entry,
    isHardEntry: false,
  }));
  return [hardEntry, ...normalEntries];
}

/**
 * 合并多单元待测词汇队列。
 * @param {Array<{bank: Object, words: Array}>} unitEntries
 * @param {{shuffle?: boolean, dedupe?: boolean, rng?: Function}} [options]
 */
export function buildMemoryCheckQueue(
  unitEntries = [],
  { shuffle = false, dedupe = true, rng = Math.random } = {},
) {
  const queue = [];
  const byKey = new Map();

  for (const entry of unitEntries || []) {
    const bank = entry?.bank || {};
    const bankId = bank.id || '';
    const bankName = String(bank.name || '').trim() || '未命名单元';
    const words = Array.isArray(entry?.words) ? entry.words : [];

    for (const raw of words) {
      const clean = cleanWordText(raw?.word);
      if (!clean) continue;
      const key = clean.toLowerCase();

      if (dedupe && byKey.has(key)) {
        const existing = byKey.get(key);
        if (!existing.sourceBanks.includes(bankName)) {
          existing.sourceBanks.push(bankName);
        }
        if (bankId && !existing.sourceBankIds.includes(bankId)) {
          existing.sourceBankIds.push(bankId);
        }
        fillMissingWordFields(existing.word, raw);
        continue;
      }

      const item = {
        key,
        word: { ...raw, word: clean },
        bankId,
        bankName,
        sourceBanks: [bankName],
        sourceBankIds: bankId ? [bankId] : [],
      };
      queue.push(item);
      if (dedupe) byKey.set(key, item);
    }
  }

  if (!shuffle || queue.length <= 1) return queue;

  const out = queue.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * 按记忆检测模式为队列分配单卡方向（en-cn / cn-en / audio）。
 * 纯「看中想英」会自动跳过无中文释义的词条；「双向混合」遇到无释义词条回退为「看英想中」。
 */
export function prepareDirectionalQueue(
  queue = [],
  resolveDisplay = (item) => item?.word,
  { mode = 'en-cn', rng = Math.random } = {},
) {
  const m = normalizeMemoryCheckMode(mode);
  const items = [];
  let skippedNoMeaning = 0;

  for (const item of queue || []) {
    if (!item?.word?.word) continue;
    const display = (typeof resolveDisplay === 'function' ? resolveDisplay(item) : null) || item.word;
    const hasMeaning = Boolean(String(display?.meaning || item.word.meaning || '').trim());

    if (m === 'cn-en') {
      if (!hasMeaning) {
        skippedNoMeaning += 1;
        continue;
      }
      items.push({ ...item, cardMode: 'cn-en' });
    } else if (m === 'mixed') {
      const cardMode = hasMeaning && rng() < 0.5 ? 'cn-en' : 'en-cn';
      items.push({ ...item, cardMode });
    } else if (m === 'audio') {
      items.push({ ...item, cardMode: 'audio' });
    } else {
      items.push({ ...item, cardMode: 'en-cn' });
    }
  }

  return { items, skippedNoMeaning };
}

/** 汇总单次记忆强度检测结果 */
export function summarizeMemoryCheck(records = []) {
  const list = Array.isArray(records) ? records : [];
  let familiarCount = 0;
  let timeoutCount = 0;
  let unfamiliarCount = 0;
  let newlyAddedCount = 0;
  let alreadyInHardCount = 0;
  const hardRecords = [];

  for (const rec of list) {
    if (!rec) continue;
    if (rec.outcome === 'familiar') {
      familiarCount += 1;
      continue;
    }
    if (rec.outcome === 'timeout') timeoutCount += 1;
    else unfamiliarCount += 1;

    if (rec.addedToHard) newlyAddedCount += 1;
    if (rec.alreadyInHard) alreadyInHardCount += 1;
    hardRecords.push(rec);
  }

  const total = list.length;
  const hardTotal = hardRecords.length;
  const strengthPercent = total > 0 ? Math.round((familiarCount / total) * 100) : 0;

  return {
    total,
    familiarCount,
    timeoutCount,
    unfamiliarCount,
    hardTotal,
    newlyAddedCount,
    alreadyInHardCount,
    strengthPercent,
    hardRecords,
  };
}

/**
 * 难词本 / 观察区记忆检测状态转移：
 * - 兼容旧调用（未传 tier/speed/useTransition 时保持原 remove/requeue/keep 行为）
 * - 三层过渡模式（useTransition=true）：
 *   - hard 层：利落连对 2 次 → to-watching（隔天进入观察区）；勉强 → hesitate-requeue（不涨连对，排回队尾）；错/超时 → keep
 *   - watching 层：利落 1 次 → watch-pass（晋升下一关或毕业）；勉强 → watch-hesitate（顺延 12h）；错/超时 → demote（退回难词本）
 */
export function nextHardEliminationState({
  queue = [],
  index = 0,
  streakMap = new Map(),
  outcome = 'familiar',
  tier = 'hard',
  speed = 'crisp',
  useTransition = false,
} = {}) {
  const item = queue[index];
  if (!item) {
    return { action: 'keep', nextStreak: 0, requeuedItem: null };
  }

  // 观察区词：同场 1 次利落过关即可晋级下一关（隔天 -> 第3天 -> 第7天 -> 毕业）
  if (tier === 'watching') {
    if (outcome === 'familiar') {
      if (speed === 'hesitate') {
        return { action: 'watch-hesitate', nextStreak: 0, requeuedItem: null };
      }
      return { action: 'watch-pass', nextStreak: 0, requeuedItem: null };
    }
    return { action: 'demote', nextStreak: 0, requeuedItem: null };
  }

  const prevStreak = streakMap.get(item.key) || 0;
  if (outcome === 'familiar') {
    if (speed === 'hesitate') {
      return {
        action: 'hesitate-requeue',
        nextStreak: prevStreak,
        requeuedItem: { ...item, passCount: prevStreak, hesitated: true },
      };
    }
    const nextStreak = prevStreak + 1;
    if (nextStreak >= HARD_ELIMINATION_TARGET_PASSES) {
      return {
        action: useTransition ? 'to-watching' : 'remove',
        nextStreak,
        requeuedItem: null,
      };
    }
    return {
      action: 'requeue',
      nextStreak,
      requeuedItem: { ...item, passCount: nextStreak },
    };
  }
  return { action: 'keep', nextStreak: 0, requeuedItem: null };
}

/** 汇总难词本检测与二次剔除结果（按词条去重，已剔除优先于历史过关记录） */
export function summarizeHardElimination(records = []) {
  const list = Array.isArray(records) ? records : [];
  const removedByKey = new Map();
  const keptByKey = new Map();

  for (const rec of list) {
    if (!rec?.item?.key) continue;
    const key = rec.item.key;
    if (rec.eliminated) {
      keptByKey.delete(key);
      removedByKey.set(key, rec);
    } else if (!removedByKey.has(key)) {
      keptByKey.set(key, rec);
    }
  }

  const removedRecords = Array.from(removedByKey.values());
  const keptRecords = Array.from(keptByKey.values());
  const uniqueTotal = removedRecords.length + keptRecords.length;
  const strengthPercent = uniqueTotal > 0 ? Math.round((removedRecords.length / uniqueTotal) * 100) : 0;

  return {
    totalAttempts: list.length,
    uniqueTotal,
    removedCount: removedRecords.length,
    keptCount: keptRecords.length,
    removedRecords,
    keptRecords,
    strengthPercent,
  };
}
