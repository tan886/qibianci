import { TRACK_SEP, blankProgress, PROGRESS_FLUSH_DELAY_MS, STUDY } from '../core/constants.js';
import { now } from '../core/clock.js';
import { getStats } from '../core/stats.js';
import { repairZeroNextReviews, calcNextReview } from '../core/scheduler.js';
import { shuffleWithinParts } from '../core/shuffle.js';
import { splitIntoParts } from '../core/split.js';
import { makeId } from '../core/ids.js';

const DB_NAME = 'qibianci';
const DB_VERSION = 3;

let dbPromise = null;

/** 轨道缓存：进度以内存为准，防抖落盘 */
const trackCache = new Map();
const dirtyTracks = new Set();
const flushTimers = new Map();
let hardBankQueue = Promise.resolve();

function clearFlushTimer(trackId) {
  const timer = flushTimers.get(trackId);
  if (timer) {
    clearTimeout(timer);
    flushTimers.delete(trackId);
  }
}

function resetCaches() {
  for (const timer of flushTimers.values()) clearTimeout(timer);
  flushTimers.clear();
  dirtyTracks.clear();
  trackCache.clear();
  hardBankQueue = Promise.resolve();
}

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('banks')) {
        db.createObjectStore('banks', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('tracks')) {
        db.createObjectStore('tracks', { keyPath: 'trackId' });
      }
      if (!db.objectStoreNames.contains('kv')) {
        db.createObjectStore('kv', { keyPath: 'key' });
      }
      // v2：语音缓存。升级只新增 store，绝不删除已有数据。
      if (!db.objectStoreNames.contains('tts')) {
        db.createObjectStore('tts', { keyPath: 'key' });
      }
      // v3：词典（音标 / 释义 / 词性），键为小写单词。
      if (!db.objectStoreNames.contains('dict')) {
        db.createObjectStore('dict', { keyPath: 'word' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

export async function closeDB() {
  if (!dbPromise) return;
  const db = await dbPromise;
  db.close();
  dbPromise = null;
}

export async function deleteDB() {
  resetCaches();
  await closeDB();
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

function get(store, key) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const request = tx.objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

function getAll(store) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const request = tx.objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  }));
}

function put(store, value) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('写入被中止'));
  }));
}

function remove(store, key) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('删除被中止'));
  }));
}

export function stripTrackId(trackId) {
  const s = String(trackId || '');
  const idx = s.indexOf(TRACK_SEP);
  return idx > 0 ? s.slice(0, idx) : s;
}

export function isShuffleTrackId(trackId) {
  return String(trackId || '').indexOf(TRACK_SEP) > 0;
}

export function shuffleTrackId(bankId) {
  return `${stripTrackId(bankId)}${TRACK_SEP}`;
}

/* ---------------- banks ---------------- */

function normalizeBank(bank) {
  if (!bank) return bank;
  const out = { ...bank, kind: bank.kind === 'sentence' ? 'sentence' : 'word' };
  if (bank.sortOrder != null && Number.isFinite(Number(bank.sortOrder))) {
    out.sortOrder = Number(bank.sortOrder);
  }
  return out;
}

function compareBanks(a, b) {
  const aHas = Number.isFinite(a?.sortOrder);
  const bHas = Number.isFinite(b?.sortOrder);
  if (aHas && bHas && a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  if (aHas !== bHas) return aHas ? -1 : 1;
  const dt = (a?.createdAt || 0) - (b?.createdAt || 0);
  if (dt !== 0) return dt;
  return String(a?.id || '').localeCompare(String(b?.id || ''));
}

export async function listBanks() {
  const banks = await getAll('banks');
  return banks.map(normalizeBank).sort(compareBanks);
}

/** 在同类型（单词库 / 句库）内将指定词库上移或下移一位 */
export async function moveBankOrder(bankId, direction) {
  const baseId = stripTrackId(bankId);
  const dir = direction === 'up' ? -1 : (direction === 'down' ? 1 : 0);
  const all = await listBanks();
  const target = all.find((b) => b.id === baseId);
  if (!target || !dir) return { moved: false, banks: [] };
  const kind = target.kind === 'sentence' ? 'sentence' : 'word';
  const sameKind = all.filter((b) => (b.kind === 'sentence' ? 'sentence' : 'word') === kind);
  const idx = sameKind.findIndex((b) => b.id === baseId);
  const swapIdx = idx + dir;
  if (idx < 0 || swapIdx < 0 || swapIdx >= sameKind.length) {
    return { moved: false, banks: sameKind };
  }
  const [movedItem] = sameKind.splice(idx, 1);
  sameKind.splice(swapIdx, 0, movedItem);
  const updated = sameKind.map((b, i) => ({ ...b, sortOrder: i }));
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('banks', 'readwrite');
    const store = tx.objectStore('banks');
    for (const item of updated) store.put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('调整词库顺序失败'));
  });
  return { moved: true, banks: updated };
}

/** 按指定 ID 顺序批量重排同类型词库 / 句库（单事务持久化，兼容未列出的库顺延在末尾） */
export async function reorderBanks(orderedIds = [], kind = 'word') {
  const targetKind = kind === 'sentence' ? 'sentence' : 'word';
  const all = await listBanks();
  const sameKind = all.filter((b) => (b.kind === 'sentence' ? 'sentence' : 'word') === targetKind);
  if (sameKind.length <= 1) return { changed: false, banks: sameKind };

  const byId = new Map(sameKind.map((b) => [b.id, b]));
  const seen = new Set();
  const ordered = [];
  for (const rawId of orderedIds || []) {
    const id = stripTrackId(rawId);
    if (seen.has(id)) continue;
    const found = byId.get(id);
    if (!found) continue;
    seen.add(id);
    ordered.push(found);
  }
  for (const b of sameKind) {
    if (!seen.has(b.id)) ordered.push(b);
  }

  const prevIds = sameKind.map((b) => b.id);
  const nextIds = ordered.map((b) => b.id);
  const orderChanged = prevIds.some((id, i) => id !== nextIds[i]);
  const updated = ordered.map((b, i) => ({ ...b, sortOrder: i }));
  if (!orderChanged && sameKind.every((b, i) => b.sortOrder === i)) {
    return { changed: false, banks: updated };
  }

  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('banks', 'readwrite');
    const store = tx.objectStore('banks');
    for (const item of updated) store.put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('调整词库顺序失败'));
  });
  return { changed: orderChanged, banks: updated };
}

export function getBank(bankId) {
  return get('banks', bankId).then(normalizeBank);
}

async function saveBank(bank) {
  return put('banks', bank);
}

/* ---------------- 轨道缓存与落盘 ---------------- */

/**
 * 读取轨道（内存为准）。
 * 顺带按补充规格 N.4 修复 stage 2~6 且 nextReviewAt===0 的异常数据并回写。
 */
export async function getTrack(trackId) {
  let track = trackCache.get(trackId);
  if (!track) {
    track = await get('tracks', trackId);
    if (!track) return undefined;
    trackCache.set(trackId, track);
  }
  if (!track.progress) track.progress = {};
  const repaired = repairZeroNextReviews(track.progress, now());
  if (repaired > 0) {
    clearFlushTimer(trackId);
    dirtyTracks.delete(trackId);
    track.updatedAt = now();
    await put('tracks', track);
  }
  return track;
}

/** 计划 / 单词表等结构性改动立即落盘 */
async function persistTrackNow(track) {
  trackCache.set(track.trackId, track);
  clearFlushTimer(track.trackId);
  dirtyTracks.delete(track.trackId);
  track.updatedAt = now();
  await put('tracks', track);
  return track;
}

async function dropTrack(trackId) {
  clearFlushTimer(trackId);
  dirtyTracks.delete(trackId);
  trackCache.delete(trackId);
  await remove('tracks', trackId);
}

function markTrackDirty(trackId) {
  dirtyTracks.add(trackId);
  clearFlushTimer(trackId);
  flushTimers.set(trackId, setTimeout(() => {
    flushTrack(trackId).catch((err) => {
      console.error('进度落盘失败', err);
    });
  }, PROGRESS_FLUSH_DELAY_MS));
}

/** 立即把某条轨道的待写进度落盘 */
export async function flushTrack(trackId) {
  clearFlushTimer(trackId);
  if (!dirtyTracks.has(trackId)) return;
  const track = trackCache.get(trackId);
  if (!track) {
    dirtyTracks.delete(trackId);
    return;
  }
  dirtyTracks.delete(trackId);
  track.updatedAt = now();
  await put('tracks', track);
}

/** 强制落盘全部待写进度（切轨 / 页面隐藏 / 退出 / 备份前） */
export async function flushAll() {
  const ids = Array.from(dirtyTracks);
  await Promise.all(ids.map((id) => flushTrack(id)));
}

/** 页面隐藏、退出或 Capacitor 切到后台时强制落盘；在浏览器入口调用一次即可 */
export function installFlushHooks(win = globalThis) {
  const doc = win?.document;
  if (doc?.addEventListener) {
    doc.addEventListener('visibilitychange', () => {
      if (doc.visibilityState === 'hidden') return flushAll();
      return undefined;
    });
  }
  if (win?.addEventListener) {
    win.addEventListener('pagehide', () => flushAll());
  }

  // Capacitor 原生壳会在 WebView 注入 window.Capacitor，无需提前引入插件包
  const capacitorApp = win?.Capacitor?.Plugins?.App;
  if (capacitorApp?.addListener) {
    try {
      const handle = capacitorApp.addListener('appStateChange', (state) => {
        if (!state?.isActive) return flushAll();
        return undefined;
      });
      if (handle?.catch) {
        handle.catch((err) => console.error('appStateChange 监听失败', err));
      }
    } catch (err) {
      console.error('appStateChange 监听失败', err);
    }
  }
}

function makeWord(entry, part = 0) {
  const word = {
    id: entry.id || makeId('w'),
    word: String(entry.word || '').trim(),
    meaning: String(entry.meaning || '').trim(),
    part: Number(part) || 0,
  };
  if (entry.phonetic) word.phonetic = String(entry.phonetic);
  if (entry.pos) word.pos = String(entry.pos);
  if (entry.note) word.note = String(entry.note);
  if (entry.syllables) word.syllables = String(entry.syllables);
  if (entry.etymology) word.etymology = entry.etymology;
  if (entry.example) word.example = String(entry.example);
  if (entry.exampleZh) word.exampleZh = String(entry.exampleZh);
  if (entry.confusables) word.confusables = entry.confusables;
  if (entry.phrases) word.phrases = entry.phrases;
  if (entry.synDiff) word.synDiff = entry.synDiff;
  if (entry.sourceBankName) word.sourceBankName = String(entry.sourceBankName);
  const freqNum = Number(entry.freq ?? entry.frq ?? entry.freqRank);
  if (Number.isFinite(freqNum) && freqNum > 0) word.freq = Math.round(freqNum);
  return word;
}

/**
 * 新建词库：一条顺序轨，plan 为空（首次「开始学习」时才分份）。
 * items 来自导入解析结果（含 dup 字段的会被忽略）。
 */
export async function createBankFromItems(name, items, meta = {}) {
  const ts = now();
  const bankId = meta.id || makeId('bank');
  const bankName = String(name || '').trim() || '未命名词库';
  const kind = meta.kind === 'sentence' ? 'sentence' : 'word';
  const existingSameKind = (await listBanks()).filter((b) => (b.kind === 'sentence' ? 'sentence' : 'word') === kind);
  const orderedValues = existingSameKind
    .map((b) => b.sortOrder)
    .filter((v) => Number.isFinite(v));
  const nextSortOrder = orderedValues.length
    ? Math.max(...orderedValues) + 1
    : existingSameKind.length;
  const bank = {
    id: bankId,
    name: bankName,
    createdAt: ts,
    sortOrder: Number.isFinite(Number(meta.sortOrder)) ? Number(meta.sortOrder) : nextSortOrder,
    trackMode: 'seq',
    kind,
    sourceBankId: meta.sourceBankId || null,
    isShuffleBank: !!meta.isShuffleBank,
    isUnifiedHardBank: !!meta.isUnifiedHardBank,
  };
  const track = {
    trackId: bankId,
    baseBankId: bankId,
    mode: 'seq',
    name: bankName,
    plan: null,
    words: (items || []).map((it) => makeWord(it, 0)),
    progress: {},
    createdAt: ts,
    updatedAt: ts,
  };
  await saveBank(bank);
  await persistTrackNow(track);
  return { bank, track };
}

export function getCurrentTrackId(bankId) {
  return getBank(bankId).then((bank) => (
    bank?.trackMode === 'rnd' ? shuffleTrackId(bankId) : bankId
  ));
}

export async function getCurrentTrack(bankId) {
  const trackId = await getCurrentTrackId(bankId);
  return getTrack(trackId);
}

export async function setTrackMode(bankId, mode) {
  const bank = await getBank(bankId);
  if (!bank) throw new Error('词库不存在');
  bank.trackMode = mode === 'rnd' ? 'rnd' : 'seq';
  await saveBank(bank);
  return bank.trackMode;
}

/* ---------------- 学习计划 / 分份 ---------------- */

function clampPartCount(partCount, total) {
  const n = Math.floor(Number(partCount) || 1);
  if (n < 1) return 1;
  return Math.min(n, Math.max(1, total));
}

async function loadDictFreqMapForWords(words = []) {
  const keys = [...new Set((words || []).map((w) => String(w?.word || '').trim().toLowerCase()).filter(Boolean))];
  if (!keys.length) return null;
  try {
    const db = await openDB();
    const map = new Map();
    await new Promise((resolve) => {
      const tx = db.transaction('dict', 'readonly');
      const store = tx.objectStore('dict');
      for (const k of keys) {
        const req = store.get(k);
        req.onsuccess = () => {
          const f = Number(req.result?.freq);
          if (Number.isFinite(f) && f > 0) map.set(k, Math.round(f));
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    return map.size ? map : null;
  } catch {
    return null;
  }
}

/**
 * 首次「开始学习」时建立学习计划：按模式分份、写回每词的 part。
 * mode: "freq-front"（高频集中前几份）| "freq-even"（均匀分配到每份）| "shuffle"（真随机洗牌）| "even"（原顺序轮询）| "sequential"（原顺序切块，不打乱）
 */
export async function createPlan(bankId, { partCount = 10, mode = 'even' } = {}) {
  const bank = await getBank(bankId);
  if (!bank) throw new Error('词库不存在');
  const track = await getTrack(bankId);
  if (!track) throw new Error('顺序轨数据不存在');
  if (track.plan) throw new Error('该词库已有学习计划');

  const total = track.words.length;
  if (!total) throw new Error('词库还没有单词');
  const parts = clampPartCount(partCount, total);
  const useFreq = mode === 'freq-front' || mode === 'freq-even';
  const dictFreqMap = useFreq ? await loadDictFreqMapForWords(track.words) : null;
  const buckets = splitIntoParts(track.words, parts, mode, Math.random, { dictFreqMap });

  // 写回 part；考频分份与随机洗牌模式真正重排词表顺序
  buckets.forEach((bucket, i) => {
    for (const w of bucket) w.part = i + 1;
  });
  if (mode === 'shuffle' || mode === 'freq-front' || mode === 'freq-even') {
    track.words = buckets.flat();
  }

  const plan = {
    bankId,
    bankName: bank.name,
    totalWords: total,
    partCount: buckets.length,
    currentPart: 1,
    partCompletedAt: 0,
    partCompletedPart: 0,
    lastStudyTime: 0,
    sourceBankId: null,
    isShuffleBank: false,
    splitMode: mode,
  };
  track.plan = plan;
  await persistTrackNow(track);
  return { plan, track };
}

export async function updatePlan(trackId, patch) {
  const track = await getTrack(trackId);
  if (!track?.plan) throw new Error('该词库还没有学习计划');
  track.plan = { ...track.plan, ...patch };
  await persistTrackNow(track);
  return track.plan;
}

/**
 * 重新分份：仅支持还没有任何词进入第 2 遍及以后的词库。
 * 已有学习进度的词库不重排，避免把已学的 part 改掉。
 */
export async function resplitPlan(trackId, { partCount = 10, mode = 'even' } = {}) {
  const track = await getTrack(trackId);
  if (!track?.plan) throw new Error('该词库还没有学习计划');
  const learned = Object.values(track.progress || {}).some((p) => p && Number(p.stage) >= 2);
  if (learned) throw new Error('已有学习进度，暂不支持重新分份');
  const total = track.words.length;
  if (!total) throw new Error('词库还没有单词');
  const parts = clampPartCount(partCount, total);
  const useFreq = mode === 'freq-front' || mode === 'freq-even';
  const dictFreqMap = useFreq ? await loadDictFreqMapForWords(track.words) : null;
  const buckets = splitIntoParts(track.words, parts, mode, Math.random, { dictFreqMap });
  buckets.forEach((bucket, i) => {
    for (const w of bucket) w.part = i + 1;
  });
  if (mode === 'shuffle' || mode === 'freq-front' || mode === 'freq-even') {
    track.words = buckets.flat();
  }
  track.plan = {
    ...track.plan,
    totalWords: total,
    partCount: buckets.length,
    currentPart: 1,
    splitMode: mode,
  };
  await persistTrackNow(track);
  return { plan: track.plan, track };
}

/* ---------------- 乱序轨 ---------------- */

/** 前置校验：原轨必须有学习计划和单词表。 */
async function requireBaseTrack(bankId) {
  const baseId = stripTrackId(bankId);
  const bank = await getBank(baseId);
  if (!bank) throw new Error('词库不存在');
  const base = await getTrack(baseId);
  if (!base || !base.plan || !base.words.length) {
    throw new Error('该词库还没有学习计划，请先开始学习');
  }
  return { bank, base, baseId };
}

/**
 * 创建乱序轨：单词表整体复制（part 沿用、份数沿用），stage 全为 0；
 * 「乱」只乱份内顺序，种子 = bankId@r#part，同一种子永远同一顺序。
 */
export async function createShuffleTrack(bankId) {
  const { base, baseId } = await requireBaseTrack(bankId);
  const rndId = shuffleTrackId(baseId);
  const existing = await getTrack(rndId);
  if (existing) return { created: false, track: existing };

  const copied = base.words.map((w) => makeWord({ ...w }, Number(w.part) || 1));
  const words = shuffleWithinParts(copied, rndId);
  const ts = now();
  const plan = {
    bankId: rndId,
    bankName: `乱序·${base.plan.bankName || base.name}`,
    totalWords: base.plan.totalWords || words.length,
    partCount: base.plan.partCount,
    currentPart: 1,
    partCompletedAt: 0,
    partCompletedPart: 0,
    lastStudyTime: 0,
    sourceBankId: baseId,
    isShuffleBank: true,
  };
  const track = {
    trackId: rndId,
    baseBankId: baseId,
    mode: 'rnd',
    name: plan.bankName,
    plan,
    words,
    progress: {},
    createdAt: ts,
    updatedAt: ts,
  };
  await persistTrackNow(track);
  return { created: true, track };
}

/** 切轨：先把待写进度强制落盘，rnd 不存在则先创建；seq 只改模式。 */
export async function switchTrack(bankId, mode) {
  const baseId = stripTrackId(bankId);
  await flushAll();
  if (mode === 'rnd') {
    const { track, created } = await createShuffleTrack(baseId);
    await setTrackMode(baseId, 'rnd');
    return {
      mode: 'rnd',
      created,
      trackId: track.trackId,
      count: track.words.length,
    };
  }
  await setTrackMode(baseId, 'seq');
  return { mode: 'seq', created: false, trackId: baseId, count: 0 };
}

/** 删除乱序轨及学习草稿（草稿随 track 一起删），模式改回 seq。 */
export async function removeShuffleTrack(bankId) {
  const baseId = stripTrackId(bankId);
  await flushAll();
  await clearStudyDraft(shuffleTrackId(baseId));
  await dropTrack(shuffleTrackId(baseId));
  await setTrackMode(baseId, 'seq');
}

/* ---------------- 进度 ---------------- */

export async function getProgressMap(trackId) {
  const track = await getTrack(trackId);
  return track?.progress || {};
}

export async function getProgressEntry(trackId, wordId) {
  const track = await getTrack(trackId);
  return track?.progress?.[wordId] || null;
}

/** 写入/合并一个词的进度；内存立即生效，300ms 防抖后落盘。 */
export async function saveProgressEntry(trackId, wordId, patch, part) {
  const track = await getTrack(trackId);
  if (!track) throw new Error('轨道不存在');
  const current = track.progress[wordId] || blankProgress(part || 0);
  const next = typeof patch === 'function' ? patch({ ...current }) : { ...current, ...patch };
  next.modifiedAt = now();
  track.progress[wordId] = next;
  markTrackDirty(trackId);
  if (current.marked && !next.marked) {
    const word = track.words.find((w) => w.id === wordId);
    if (word?.word) {
      getBank(stripTrackId(trackId))
        .then(async (bank) => {
          if (!isNormalWordBank(bank)) return;
          if (!(await isWordMarkedInAnyNormalBank(word.word))) {
            await removeWordFromUnifiedHardBankByText(word.word);
          }
        })
        .catch(() => {});
    }
  }
  return next;
}

/** 撤回上一个评分时精确还原或清除单条进度 */
export async function restoreProgressEntry(trackId, wordId, snapshot) {
  const track = await getTrack(trackId);
  if (!track) throw new Error('轨道不存在');
  if (!track.progress) track.progress = {};
  if (snapshot) {
    track.progress[wordId] = { ...snapshot };
  } else {
    delete track.progress[wordId];
  }
  markTrackDirty(trackId);
  return track.progress[wordId] || null;
}

export async function replaceProgressMap(trackId, progress) {
  const track = await getTrack(trackId);
  if (!track) throw new Error('轨道不存在');
  track.progress = progress;
  await persistTrackNow(track);
  return track;
}

/* ---------------- 学习提交 / 草稿 / 标记 ---------------- */

function draftKey(trackId) {
  return `studyDraft:${trackId}`;
}

/**
 * 学习页唯一写进度的函数（补充规格 A.4）。
 * 只处理 stage < 2 的词：stage 直接置 2，firstStudyAt 缺失或距上次超过 12 小时则重设，
 * nextReviewAt = firstStudyAt + 30 分钟。stage >= 2 的词不动。
 */
export async function commitStudiedWords(trackId, studiedIds, part) {
  const track = await getTrack(trackId);
  if (!track) throw new Error('轨道不存在');
  const ts = now();
  const ids = new Set(studiedIds || []);
  if (!ids.size) return 0;

  let committed = 0;
  for (const w of track.words) {
    if (!ids.has(w.id)) continue;
    const p = track.progress[w.id];
    if (p) {
      if (Number(p.stage) >= 2) continue;
      p.stage = 2;
      p.part = part || p.part || w.part;
      if (!p.firstStudyAt || ts - p.firstStudyAt > STUDY.FIRST_STUDY_RESET_MS) {
        p.firstStudyAt = ts;
      }
      p.nextReviewAt = calcNextReview(2, p.firstStudyAt || ts);
      p.modifiedAt = ts;
      committed += 1;
    } else {
      track.progress[w.id] = {
        ...blankProgress(part || w.part, ts),
        stage: 2,
        firstStudyAt: ts,
        nextReviewAt: ts + STUDY.REVIEW_DELAY_MS,
        modifiedAt: ts,
      };
      committed += 1;
    }
  }

  if (committed) await persistTrackNow(track);
  return committed;
}

export async function saveStudyDraft(trackId, draft) {
  await kvSet(draftKey(trackId), { ...draft, savedAt: now() });
}

export function getStudyDraft(trackId) {
  return kvGet(draftKey(trackId), null);
}

export const MEMORY_CHECK_DRAFT_KEY = 'memoryCheckDraft';

export async function saveMemoryCheckDraft(draft) {
  await kvSet(MEMORY_CHECK_DRAFT_KEY, { ...draft, savedAt: now() });
}

export function getMemoryCheckDraft() {
  return kvGet(MEMORY_CHECK_DRAFT_KEY, null);
}

export function clearMemoryCheckDraft() {
  return kvDelete(MEMORY_CHECK_DRAFT_KEY);
}

export function clearStudyDraft(trackId) {
  return kvDelete(draftKey(trackId));
}

/**
 * 手动切换难词本标记；无进度时新建 stage=0 的进度条目。
 * - 同步同词库的顺序轨 ↔ 乱序轨
 * - 若为普通单词库，同步更新记忆检测共用「总难词本」（不同单元之间绝不串词）
 */
export async function toggleMark(trackId, wordId, part) {
  const track = await getTrack(trackId);
  if (!track) throw new Error('轨道不存在');
  const ts = now();
  const word = track.words.find((w) => w.id === wordId);
  let p = track.progress[wordId];
  if (p) {
    p.marked = !p.marked;
    p.markedAt = p.marked ? ts : 0;
    p.modifiedAt = ts;
  } else {
    p = {
      ...blankProgress(part || word?.part || 0, ts),
      marked: true,
      markedAt: ts,
    };
    track.progress[wordId] = p;
  }
  await persistTrackNow(track);

  const baseId = stripTrackId(trackId);
  const siblingId = isShuffleTrackId(trackId) ? baseId : shuffleTrackId(baseId);
  const sibling = await getTrack(siblingId);
  if (sibling) {
    const sw = sibling.words.find((w) => w.id === wordId);
    if (sw) {
      if (!sibling.progress) sibling.progress = {};
      const sp = sibling.progress[wordId];
      if (sp) {
        sp.marked = p.marked;
        sp.markedAt = p.markedAt;
        sp.modifiedAt = ts;
      } else {
        sibling.progress[wordId] = {
          ...blankProgress(sw.part || part || 0, ts),
          marked: p.marked,
          markedAt: p.markedAt,
        };
      }
      await persistTrackNow(sibling);
    }
  }

  if (word?.word) {
    const bank = await getBank(baseId);
    if (isNormalWordBank(bank)) {
      if (p.marked) {
        await addWordToUnifiedHardBank({
          word: word.word,
          meaning: word.meaning || '',
          phonetic: word.phonetic || '',
          pos: word.pos || '',
          note: word.note || '',
          syllables: word.syllables || '',
          example: word.example || '',
          exampleZh: word.exampleZh || '',
          sourceBankName: bank.name,
        }, { resetWatchingToHard: true });
      } else if (!(await isWordMarkedInAnyNormalBank(word.word))) {
        await removeWordFromUnifiedHardBankByText(word.word);
      }
    }
  }
  return p;
}

/** 顶部 ✓ 已认识：known=true，consecutivePass 只 +1，不在这里推进 stage */
export async function setKnown(trackId, wordId, part) {
  const track = await getTrack(trackId);
  if (!track) throw new Error('轨道不存在');
  const ts = now();
  const word = track.words.find((w) => w.id === wordId);
  let p = track.progress[wordId];
  if (p) {
    p.known = true;
    p.knownAt = ts;
    p.consecutivePass = (Number(p.consecutivePass) || 0) + 1;
    p.modifiedAt = ts;
  } else {
    p = {
      ...blankProgress(part || word?.part || 0, ts),
      known: true,
      knownAt: ts,
      consecutivePass: 1,
    };
    track.progress[wordId] = p;
  }
  await persistTrackNow(track);
  return p;
}

export async function updateWordMeaning(trackId, wordId, meaning) {
  const track = await getTrack(trackId);
  if (!track) throw new Error('轨道不存在');
  const word = track.words.find((w) => w.id === wordId);
  if (!word) throw new Error('单词不存在');
  word.meaning = String(meaning || '').trim();
  await persistTrackNow(track);
  return word;
}

/**
 * 编辑单词/句子：保持 word.id、part、学习进度不变，同时同步顺序轨和乱序轨。
 * 只更新传入的字段，未传字段保持原值。
 */
export async function updateWordInBank(bankId, wordId, patch = {}) {
  const baseId = stripTrackId(bankId);
  const seq = await getTrack(baseId);
  if (!seq) throw new Error('词库不存在');
  const word = seq.words.find((w) => w.id === wordId);
  if (!word) throw new Error('词条不存在');

  let nextWord = word.word;
  if (patch.word != null) {
    nextWord = String(patch.word).replace(/\s+/g, ' ').trim();
    if (!nextWord) throw new Error('单词/句子不能为空');
    const key = nextWord.toLowerCase();
    if (seq.words.some((w) => w.id !== wordId && String(w.word || '').toLowerCase() === key)) {
      throw new Error('这个词已经在词库里了');
    }
  }

  const prevWordText = word.word;
  const apply = (target) => {
    if (patch.word != null) target.word = nextWord;
    if (patch.meaning != null) target.meaning = String(patch.meaning || '').trim();
    if (patch.phonetic != null) target.phonetic = String(patch.phonetic || '').trim();
    if (patch.pos != null) target.pos = String(patch.pos || '').trim();
    if (patch.note != null) target.note = String(patch.note || '').trim();
    if (patch.phrases !== undefined) target.phrases = patch.phrases;
  };

  apply(word);
  await persistTrackNow(seq);

  const rnd = await getTrack(shuffleTrackId(baseId));
  if (rnd) {
    const mirrored = rnd.words.find((w) => w.id === wordId);
    if (mirrored) {
      apply(mirrored);
      await persistTrackNow(rnd);
    }
  }
  if (patch.word != null && normalizeWordKey(prevWordText) !== normalizeWordKey(nextWord)) {
    await migrateWordMetadataKey(prevWordText, nextWord);
  }
  return word;
}

/** 删除单词/句子：同步两条轨道并删除对应进度；若从总难词本删除则同步取消各单元难词标记（不删原词与学习进度）并清理非毕业 hardWordMeta；若从普通单元删掉已标难词且其他单元不再标记，则清理总难词本孤儿词。 */
export async function deleteWordFromBank(bankId, wordId, { syncUnits = true, clearHardMeta = true } = {}) {
  const baseId = stripTrackId(bankId);
  const seq = await getTrack(baseId);
  if (!seq) throw new Error('词库不存在');
  const index = seq.words.findIndex((w) => w.id === wordId);
  if (index < 0) throw new Error('词条不存在');
  const removedWord = seq.words[index];
  const rnd = await getTrack(shuffleTrackId(baseId));
  const wasMarked = Boolean(seq.progress?.[wordId]?.marked || rnd?.progress?.[wordId]?.marked);
  seq.words.splice(index, 1);
  if (seq.progress) delete seq.progress[wordId];
  if (seq.plan) seq.plan.totalWords = seq.words.length;
  await persistTrackNow(seq);

  if (rnd) {
    const idx = rnd.words.findIndex((w) => w.id === wordId);
    if (idx >= 0) {
      rnd.words.splice(idx, 1);
      if (rnd.progress) delete rnd.progress[wordId];
      if (rnd.plan) rnd.plan.totalWords = rnd.words.length;
      await persistTrackNow(rnd);
    }
  }

  if (removedWord?.word) {
    const bank = await getBank(baseId);
    if (isUnifiedHardBank(bank)) {
      if (syncUnits) {
        await clearWordMarkedAcrossNormalBanks(removedWord.word);
      }
      if (clearHardMeta) {
        await clearNonGraduatedHardMeta(removedWord.word);
      }
    } else if (syncUnits && isNormalWordBank(bank) && wasMarked) {
      if (!(await isWordMarkedInAnyNormalBank(removedWord.word))) {
        await removeWordFromUnifiedHardBankByText(removedWord.word);
      }
    }
  }
  return { deletedId: wordId };
}

/**
 * 手动加词：加到当前词库，已分份时放进数据量最少的份（不重排已有 part），
 * 乱序轨存在时同步追加到末尾。同一词库内按小写单词去重。
 */
export async function addWordToBank(bankId, { word, meaning = '', phonetic = '', pos = '', note = '' } = {}) {
  const baseId = stripTrackId(bankId);
  const seq = await getTrack(baseId);
  if (!seq) throw new Error('词库不存在');
  const clean = String(word || '').replace(/\s+/g, ' ').trim();
  if (!clean) throw new Error('单词不能为空');
  const key = clean.toLowerCase();
  if (seq.words.some((w) => String(w.word || '').toLowerCase() === key)) {
    throw new Error('这个词已经在词库里了');
  }

  let part = 0;
  if (seq.plan) {
    const counts = new Map();
    for (let i = 1; i <= seq.plan.partCount; i += 1) counts.set(i, 0);
    for (const w of seq.words) {
      const p = Number(w.part) || 0;
      if (counts.has(p)) counts.set(p, counts.get(p) + 1);
    }
    let best = 1;
    for (const [p, count] of counts.entries()) {
      if (count < counts.get(best)) best = p;
    }
    part = best;
  }

  const created = makeWord({ word: clean, meaning, phonetic, pos, note }, part);
  seq.words.push(created);
  if (seq.plan) seq.plan.totalWords = seq.words.length;
  await persistTrackNow(seq);

  const rnd = await getTrack(shuffleTrackId(baseId));
  if (rnd) {
    rnd.words.push(makeWord({ ...created }, part));
    if (rnd.plan) rnd.plan.totalWords = rnd.words.length;
    await persistTrackNow(rnd);
  }
  return { word: created, part };
}

export const UNIFIED_HARD_BANK_KEY = 'unifiedHardBankId';
export const UNIFIED_HARD_BANK_NAME = '难词本';

const HARD_BANK_BACKFILL_FIELDS = [
  'meaning',
  'phonetic',
  'pos',
  'note',
  'syllables',
  'example',
  'exampleZh',
  'sourceBankName',
];

/** 判断词库是否为记忆强度检测共用「难词本」 */
export function isUnifiedHardBank(bank) {
  return Boolean(
    bank
    && (bank.kind || 'word') !== 'sentence'
    && (bank.isUnifiedHardBank || String(bank.name || '').trim() === UNIFIED_HARD_BANK_NAME),
  );
}

/** 判断词库是否为普通单词库（排除句库与统一总难词本） */
export function isNormalWordBank(bank) {
  return Boolean(bank && (bank.kind || 'word') !== 'sentence' && !isUnifiedHardBank(bank));
}

function normalizeWordKey(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** 仅在指定普通词库内标记/取消某个同名单词的难词状态（绝不向其他词库新增词条） */
export async function setWordMarkedInBank(bankId, wordText, marked) {
  const key = normalizeWordKey(wordText);
  if (!key) return { updated: false, prevMarked: false };
  const baseId = stripTrackId(bankId);
  const bank = await getBank(baseId);
  if (!isNormalWordBank(bank)) return { updated: false, prevMarked: false };

  const ts = now();
  let updated = false;
  let prevMarked = false;
  for (const tId of [baseId, shuffleTrackId(baseId)]) {
    const track = await getTrack(tId);
    if (!track) continue;
    let changed = false;
    if (!track.progress) track.progress = {};
    for (const w of track.words || []) {
      if (normalizeWordKey(w.word) !== key) continue;
      const existing = track.progress[w.id];
      if (tId === baseId) prevMarked = Boolean(existing?.marked);
      const nextFlag = Boolean(marked);
      if (existing) {
        if (Boolean(existing.marked) !== nextFlag) {
          existing.marked = nextFlag;
          existing.markedAt = nextFlag ? ts : 0;
          existing.modifiedAt = ts;
          changed = true;
        }
      } else if (nextFlag) {
        track.progress[w.id] = {
          ...blankProgress(w.part || 0, ts),
          marked: true,
          markedAt: ts,
        };
        changed = true;
      }
    }
    if (changed) {
      await persistTrackNow(track);
      updated = true;
    }
  }
  return { updated, prevMarked };
}

/** 检查所有普通单词库中是否仍有同名单词被标记为难词 */
export async function isWordMarkedInAnyNormalBank(wordText) {
  const key = normalizeWordKey(wordText);
  if (!key) return false;
  const banks = await listBanks();
  for (const bank of banks) {
    if (!isNormalWordBank(bank)) continue;
    for (const tId of [bank.id, shuffleTrackId(bank.id)]) {
      const track = await getTrack(tId);
      if (!track?.progress) continue;
      for (const w of track.words || []) {
        if (normalizeWordKey(w.word) === key && track.progress[w.id]?.marked) {
          return true;
        }
      }
    }
  }
  return false;
}

/** 将所有普通单词库中同名单词的难词标记清除（保留原词与七遍学习进度） */
export async function clearWordMarkedAcrossNormalBanks(wordText) {
  const key = normalizeWordKey(wordText);
  if (!key) return 0;
  const banks = await listBanks();
  let cleared = 0;
  for (const bank of banks) {
    if (!isNormalWordBank(bank)) continue;
    const res = await setWordMarkedInBank(bank.id, key, false);
    if (res.updated) cleared += 1;
  }
  return cleared;
}

const KV_HARD_META_KEY = 'hardWordMeta';
const KV_CONFUSABLE_PAIRS_KEY = 'confusablePairs';
const KV_WORD_COLLOCATIONS_KEY = 'wordCollocations';

/** 直接操作 kv['hardWordMeta']（避免与 hardMeta.js 循环依赖）：仅删除非 graduated 条目，保留毕业历史。 */
async function clearNonGraduatedHardMeta(wordText) {
  const key = normalizeWordKey(wordText);
  if (!key) return false;
  const raw = await kvGet(KV_HARD_META_KEY, null);
  if (!raw || typeof raw !== 'object' || !raw[key]) return false;
  if (raw[key].tier === 'graduated') return false;
  const next = { ...raw };
  delete next[key];
  await kvSet(KV_HARD_META_KEY, next);
  return true;
}

/** 清理全部非 graduated 的 hardWordMeta（删除整个总难词本时调用）。 */
async function clearAllNonGraduatedHardMeta() {
  const raw = await kvGet(KV_HARD_META_KEY, null);
  if (!raw || typeof raw !== 'object') return 0;
  let removed = 0;
  const next = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v && v.tier === 'graduated') next[k] = v;
    else removed += 1;
  }
  if (removed > 0) await kvSet(KV_HARD_META_KEY, next);
  return removed;
}

/** 重新标为难词加回总难词本时，若旧状态是 watching 或 graduated 则重置回 hard，避免跳过首次连对验证。 */
async function resetHardMetaToHardIfStale(wordText, { meaning = '', sourceBankName = '' } = {}) {
  const key = normalizeWordKey(wordText);
  if (!key) return false;
  const raw = await kvGet(KV_HARD_META_KEY, null);
  const existing = raw && typeof raw === 'object' ? raw[key] : null;
  if (!existing || (existing.tier !== 'watching' && existing.tier !== 'graduated')) return false;
  const next = {
    ...raw,
    [key]: {
      ...existing,
      word: String(wordText || existing.word || '').trim(),
      meaning: String(existing.meaning || meaning || '').trim(),
      sourceBankName: String(existing.sourceBankName || sourceBankName || '').trim(),
      tier: 'hard',
      watchStage: 0,
      enteredWatchAt: 0,
      nextCheckAt: 0,
      graduatedAt: 0,
      updatedAt: now(),
    },
  };
  await kvSet(KV_HARD_META_KEY, next);
  return true;
}

/** 改词拼写或重音词自愈时，将 hardWordMeta / wordCollocations / confusablePairs 的旧词形键迁移到新词形键。 */
async function migrateWordMetadataKey(oldWordText, newWordText) {
  const oldKey = normalizeWordKey(oldWordText);
  const newKey = normalizeWordKey(newWordText);
  if (!oldKey || !newKey || oldKey === newKey) return;

  const hardMeta = await kvGet(KV_HARD_META_KEY, null);
  if (hardMeta && typeof hardMeta === 'object' && hardMeta[oldKey]) {
    const nextHard = { ...hardMeta };
    if (!nextHard[newKey]) {
      nextHard[newKey] = { ...nextHard[oldKey], word: String(newWordText || '').trim() };
    }
    delete nextHard[oldKey];
    await kvSet(KV_HARD_META_KEY, nextHard);
  }

  const collocs = await kvGet(KV_WORD_COLLOCATIONS_KEY, null);
  if (collocs && typeof collocs === 'object' && collocs[oldKey]) {
    const nextCollocs = { ...collocs };
    if (!nextCollocs[newKey]) {
      nextCollocs[newKey] = nextCollocs[oldKey];
    }
    delete nextCollocs[oldKey];
    await kvSet(KV_WORD_COLLOCATIONS_KEY, nextCollocs);
  }

  const pairs = await kvGet(KV_CONFUSABLE_PAIRS_KEY, null);
  if (pairs && typeof pairs === 'object') {
    let changed = false;
    const nextPairs = {};
    for (const [k, list] of Object.entries(pairs)) {
      if (!Array.isArray(list)) continue;
      const targetKey = k === oldKey ? newKey : k;
      if (k === oldKey) changed = true;
      const mapped = [];
      for (const rawItem of list) {
        const item = rawItem === oldKey ? newKey : rawItem;
        if (rawItem === oldKey) changed = true;
        if (!item || item === targetKey) continue;
        if (!mapped.includes(item)) mapped.push(item);
      }
      if (nextPairs[targetKey]) {
        for (const item of mapped) {
          if (item !== targetKey && !nextPairs[targetKey].includes(item)) {
            nextPairs[targetKey].push(item);
          }
        }
      } else if (mapped.length) {
        nextPairs[targetKey] = mapped;
      }
    }
    if (changed) {
      await kvSet(KV_CONFUSABLE_PAIRS_KEY, nextPairs);
    }
  }
}

/** 从统一总难词本按词形移除单词（不反向清除其他单元，供单单元取消难词时调用） */
export async function removeWordFromUnifiedHardBankByText(wordText, { clearHardMeta = true } = {}) {
  const key = normalizeWordKey(wordText);
  if (!key) return false;
  const hard = await getUnifiedHardBank();
  if (!hard?.track?.words?.length) return false;
  const match = hard.track.words.find((w) => normalizeWordKey(w.word) === key);
  if (!match) return false;
  await deleteWordFromBank(hard.bank.id, match.id, { syncUnits: false, clearHardMeta });
  return true;
}

/** 幂等扫描所有普通单词库已标难词，补齐到记忆检测「总难词本」（已同步词 0 次写入） */
export async function syncUnitHardMarksToUnifiedBank() {
  const [banks, hardInfo] = await Promise.all([listBanks(), getUnifiedHardBank()]);
  const existingHardKeys = new Set(
    (hardInfo?.track?.words || []).map((w) => normalizeWordKey(w.word)).filter(Boolean),
  );
  const normalBanks = banks.filter(isNormalWordBank);
  const tracks = await Promise.all(normalBanks.map((bank) => getTrack(bank.id)));
  let added = 0;
  for (let i = 0; i < normalBanks.length; i += 1) {
    const bank = normalBanks[i];
    const track = tracks[i];
    if (!track?.progress) continue;
    for (const w of track.words || []) {
      if (!track.progress[w.id]?.marked) continue;
      const key = normalizeWordKey(w.word);
      if (!key || existingHardKeys.has(key)) continue;
      const res = await addWordToUnifiedHardBank({
        word: w.word,
        meaning: w.meaning || '',
        phonetic: w.phonetic || '',
        pos: w.pos || '',
        note: w.note || '',
        syllables: w.syllables || '',
        example: w.example || '',
        exampleZh: w.exampleZh || '',
        sourceBankName: bank.name,
      });
      existingHardKeys.add(key);
      if (res?.added) added += 1;
    }
  }
  return added;
}

function backfillWordFields(target, source) {
  let changed = false;
  for (const field of HARD_BANK_BACKFILL_FIELDS) {
    const cur = String(target[field] || '').trim();
    const next = String(source[field] || '').trim();
    if (!cur && next) {
      target[field] = next;
      changed = true;
    }
  }
  return changed;
}

/** 查找现有统一「难词本」；若不存在返回 null */
export async function getUnifiedHardBank() {
  const savedId = await kvGet(UNIFIED_HARD_BANK_KEY, '');
  if (savedId) {
    const [bank, track] = await Promise.all([getBank(savedId), getTrack(savedId)]);
    if (bank && track && (bank.kind || 'word') !== 'sentence') {
      if (!bank.isUnifiedHardBank) {
        bank.isUnifiedHardBank = true;
        await saveBank(bank);
      }
      return { bank, track };
    }
  }

  const banks = await listBanks();
  for (const candidate of banks) {
    if (!isUnifiedHardBank(candidate)) continue;
    const track = await getTrack(candidate.id);
    if (!track) continue;
    if (!candidate.isUnifiedHardBank) {
      candidate.isUnifiedHardBank = true;
      await saveBank(candidate);
    }
    await kvSet(UNIFIED_HARD_BANK_KEY, candidate.id);
    return { bank: candidate, track };
  }
  return null;
}

/** 确保统一「难词本」存在；首次使用时自动创建并记录 kv 指针 */
export async function ensureUnifiedHardBank() {
  const existing = await getUnifiedHardBank();
  if (existing) return existing;
  const created = await createBankFromItems(UNIFIED_HARD_BANK_NAME, [], {
    kind: 'word',
    isUnifiedHardBank: true,
  });
  await kvSet(UNIFIED_HARD_BANK_KEY, created.bank.id);
  return created;
}

async function addWordToUnifiedHardBankInner(entry = {}, { resetWatchingToHard = false } = {}) {
  const clean = String(entry.word || '').replace(/\s+/g, ' ').trim();
  if (!clean) throw new Error('单词不能为空');

  const { bank, track: seq } = await ensureUnifiedHardBank();
  if (resetWatchingToHard) {
    await resetHardMetaToHardIfStale(clean, entry);
  }
  const key = clean.toLowerCase();
  const existing = seq.words.find(
    (w) => String(w.word || '').replace(/\s+/g, ' ').trim().toLowerCase() === key,
  );

  if (existing) {
    const changed = backfillWordFields(existing, entry);
    if (changed) {
      await persistTrackNow(seq);
      const rnd = await getTrack(shuffleTrackId(bank.id));
      const mirrored = rnd?.words?.find((w) => w.id === existing.id);
      if (mirrored && backfillWordFields(mirrored, existing)) {
        await persistTrackNow(rnd);
      }
    }
    return {
      added: false,
      alreadyExists: true,
      bankId: bank.id,
      bankName: bank.name,
      word: existing,
    };
  }

  let part = 0;
  if (seq.plan) {
    const maxPart = Math.max(1, Number(seq.plan.partCount) || 1);
    const curPart = Math.max(1, Number(seq.plan.currentPart) || 1);
    part = curPart <= maxPart ? curPart : maxPart;
    seq.plan.totalWords = seq.words.length + 1;
    if (Number(seq.plan.currentPart) > maxPart) {
      seq.plan.currentPart = part;
    }
  }

  // 生成独立 word.id，避免与原单元轨道词条 ID 冲突
  const created = makeWord({ ...entry, id: undefined, word: clean }, part);
  seq.words.push(created);
  await persistTrackNow(seq);

  const rnd = await getTrack(shuffleTrackId(bank.id));
  if (rnd) {
    rnd.words.push(makeWord({ ...created }, part));
    if (rnd.plan) {
      const rndMaxPart = Math.max(1, Number(rnd.plan.partCount) || 1);
      rnd.plan.totalWords = rnd.words.length;
      if (Number(rnd.plan.currentPart) > rndMaxPart) {
        rnd.plan.currentPart = rndMaxPart;
      }
    }
    await persistTrackNow(rnd);
  }

  return {
    added: true,
    alreadyExists: false,
    bankId: bank.id,
    bankName: bank.name,
    word: created,
    part,
  };
}

/**
 * 串行写入统一「难词本」（所有单元的超时/不熟词共用一个词库）：
 * 按小写词形去重，已存在时非破坏补全缺失字段，若原难词本已学完则自动回退到当前可学份。
 */
export function addWordToUnifiedHardBank(entry = {}, opts = {}) {
  const run = hardBankQueue.then(() => addWordToUnifiedHardBankInner(entry, opts));
  hardBankQueue = run.catch(() => {});
  return run;
}

/**
 * 合并多个同类型词表/句表生成全新独立词表：
 * 原词表与原进度完全保留；合并后按小写去重并非破坏补全缺失字段。
 */
export async function mergeBanksToNewBank(sourceBankIds = [], newName = '') {
  const uniqueIds = [...new Set((sourceBankIds || []).map((id) => stripTrackId(id)).filter(Boolean))];
  if (uniqueIds.length < 2) {
    throw new Error('请至少选择 2 个词库进行合并');
  }
  const cleanName = String(newName || '').replace(/\s+/g, ' ').trim();
  if (!cleanName) {
    throw new Error('请输入新词库名称');
  }

  const banks = [];
  for (const id of uniqueIds) {
    const bank = await getBank(id);
    if (!bank) throw new Error('所选词库中有条目不存在');
    banks.push(bank);
  }

  const firstKind = banks[0].kind === 'sentence' ? 'sentence' : 'word';
  if (banks.some((b) => (b.kind === 'sentence' ? 'sentence' : 'word') !== firstKind)) {
    throw new Error('词库与句库类型不同，不能混在一起合并');
  }

  const mergedItems = [];
  const seen = new Map();
  let duplicateCount = 0;

  for (const bank of banks) {
    const track = await getTrack(bank.id);
    for (const raw of track?.words || []) {
      const cleanWord = String(raw?.word || '').replace(/\s+/g, ' ').trim();
      if (!cleanWord) continue;
      const key = cleanWord.toLowerCase();
      if (seen.has(key)) {
        duplicateCount += 1;
        backfillWordFields(seen.get(key), raw);
        continue;
      }
      const clone = { ...raw, word: cleanWord };
      delete clone.id;
      delete clone.part;
      if (!clone.sourceBankName) clone.sourceBankName = bank.name;
      mergedItems.push(clone);
      seen.set(key, clone);
    }
  }

  if (!mergedItems.length) {
    throw new Error('所选词库里没有有效词条');
  }

  const { bank, track } = await createBankFromItems(cleanName, mergedItems, { kind: firstKind });
  return {
    bank,
    track,
    totalWords: track.words.length,
    duplicateCount,
    sourceCount: banks.length,
  };
}

/** 按 id 批量补全单词表字段（词典补全用） */
export async function applyWordPatches(trackId, patches = {}) {
  const track = await getTrack(trackId);
  if (!track) throw new Error('轨道不存在');
  let changed = 0;
  for (const word of track.words) {
    const patch = patches[word.id];
    if (!patch) continue;
    let touched = false;
    if (patch.phonetic && !word.phonetic) {
      word.phonetic = String(patch.phonetic);
      touched = true;
    }
    if (patch.meaning && !word.meaning) {
      word.meaning = String(patch.meaning);
      touched = true;
    }
    if (touched) changed += 1;
  }
  if (changed) await persistTrackNow(track);
  return changed;
}

/** 批量清掉 known；不传 wordIds 时清该轨全部已认识 */
export async function clearKnown(trackId, wordIds = null) {
  const track = await getTrack(trackId);
  if (!track) throw new Error('轨道不存在');
  const ids = wordIds ? new Set(wordIds) : null;
  let changed = 0;
  for (const [id, p] of Object.entries(track.progress || {})) {
    if (!p?.known) continue;
    if (ids && !ids.has(id)) continue;
    p.known = false;
    p.knownAt = 0;
    p.modifiedAt = now();
    changed += 1;
  }
  if (changed) await persistTrackNow(track);
  return changed;
}

/** 难词本直接复习的评分日志；不改 stage，单独存在 kv */
export async function appendMarkedReviewLog(trackId, entries) {
  const key = `markedReviewLog:${trackId}`;
  const prev = await kvGet(key, []);
  const next = (Array.isArray(prev) ? prev : []).concat(entries).slice(-2000);
  await kvSet(key, next);
  return next.length;
}

export function getMarkedReviewLog(trackId) {
  return kvGet(`markedReviewLog:${trackId}`, []);
}

/* ---------------- 概览 ---------------- */

export async function getStatsForTrack(trackId) {
  const track = await getTrack(trackId);
  if (!track) return null;
  return getStats(track.words, track.progress, track.plan);
}

export async function getTrackOverview(bankId) {
  const baseId = stripTrackId(bankId);
  const bank = await getBank(baseId);
  const seq = await getTrack(baseId);
  const rnd = await getTrack(shuffleTrackId(baseId));
  return {
    bank,
    baseId,
    mode: bank?.trackMode === 'rnd' ? 'rnd' : 'seq',
    hasShuffle: !!rnd,
    seq: seq ? getStats(seq.words, seq.progress, seq.plan) : null,
    seqPlan: seq?.plan || null,
    rnd: rnd ? getStats(rnd.words, rnd.progress, rnd.plan) : null,
    rndPlan: rnd?.plan || null,
  };
}

/** 删除词库（两条轨一起删，并清理日志与总难词本孤儿词/非毕业状态） */
export async function deleteBank(bankId) {
  const baseId = stripTrackId(bankId);
  await flushAll();
  const bank = await getBank(baseId);
  const seq = await getTrack(baseId);
  const rnd = await getTrack(shuffleTrackId(baseId));
  const markedTexts = new Set();
  if (isNormalWordBank(bank)) {
    for (const tr of [seq, rnd]) {
      if (!tr?.progress) continue;
      for (const w of tr.words || []) {
        if (tr.progress[w.id]?.marked && w.word) markedTexts.add(w.word);
      }
    }
  }
  await clearStudyDraft(baseId);
  await clearStudyDraft(shuffleTrackId(baseId));
  await kvDelete(`markedReviewLog:${baseId}`);
  await kvDelete(`markedReviewLog:${shuffleTrackId(baseId)}`);
  await dropTrack(baseId);
  await dropTrack(shuffleTrackId(baseId));
  await remove('banks', baseId);
  if ((await kvGet(UNIFIED_HARD_BANK_KEY, '')) === baseId) {
    await kvSet(UNIFIED_HARD_BANK_KEY, '');
  }
  if (isUnifiedHardBank(bank)) {
    await clearAllNonGraduatedHardMeta();
  } else if (isNormalWordBank(bank) && markedTexts.size > 0) {
    for (const text of markedTexts) {
      if (!(await isWordMarkedInAnyNormalBank(text))) {
        await removeWordFromUnifiedHardBankByText(text);
      }
    }
  }
}

/**
 * 清空单个词库的全部学习记录（保留词库与词条本身）：
 * 同步清空顺序轨与乱序轨的 progress、studyDraft、markedReviewLog，
 * 若存在 plan 则重置为第 1 份未完成状态（同时解锁「重新分份」）；
 * 不影响其他词库与统一总难词本。
 */
export async function resetBankProgress(bankId) {
  const baseId = stripTrackId(bankId);
  await flushAll();
  let resetTracks = 0;
  for (const tId of [baseId, shuffleTrackId(baseId)]) {
    const track = await getTrack(tId);
    if (!track) continue;
    track.progress = {};
    if (track.plan) {
      track.plan = {
        ...track.plan,
        currentPart: 1,
        completed: false,
        completedAt: 0,
        partCompletedAt: 0,
        partCompletedPart: 0,
        lastStudyTime: 0,
        totalWords: track.words.length,
      };
    }
    await persistTrackNow(track);
    await clearStudyDraft(tId);
    await kvDelete(`markedReviewLog:${tId}`);
    resetTracks += 1;
  }
  return { bankId: baseId, resetTracks };
}

/* ---------------- 备份 ---------------- */

/** 导出全部词库、轨道、进度、设置、打卡等；不含学习草稿与语音缓存 */
export async function exportAll({ includeKeys = false } = {}) {
  await flushAll();
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['banks', 'tracks', 'kv'], 'readonly');
    const banksReq = tx.objectStore('banks').getAll();
    const tracksReq = tx.objectStore('tracks').getAll();
    const kvReq = tx.objectStore('kv').getAll();
    tx.oncomplete = () => resolve({
      version: 1,
      backupVersion: 2,
      app: 'qibianci',
      exportedAt: now(),
      banks: banksReq.result || [],
      tracks: tracksReq.result || [],
      kv: (kvReq.result || []).filter((row) => {
        const key = String(row?.key || '');
        if (key.startsWith('studyDraft:')) return false;
        if (key === MEMORY_CHECK_DRAFT_KEY) return false;
        if (key === 'baiduToken') return false;
        if (key === 'webdavConfig' || key === 'cloudBackupState') return false;
        if (!includeKeys && (key === 'baiduKeys' || key === 'tencentTtsKeys')) return false;
        return true;
      }),
    });
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('导出被中止'));
  });
}

/**
 * 导入备份：整库替换（调用方必须先让用户确认）。
 * 只做字段兜底，不校验/迁移业务算法；缺失的可选字段由读取方默认处理。
 */
export async function importAll(data) {
  if (!data || !Array.isArray(data.banks) || !Array.isArray(data.tracks) || !Array.isArray(data.kv)) {
    throw new Error('备份文件格式不正确');
  }
  const banks = data.banks
    .filter((b) => b && b.id)
    .map((b) => ({
      ...b,
      kind: b.kind === 'sentence' ? 'sentence' : 'word',
      trackMode: b.trackMode === 'rnd' ? 'rnd' : 'seq',
    }));
  const tracks = data.tracks
    .filter((t) => t && t.trackId)
    .map((t) => ({
      ...t,
      plan: t.plan || null,
      words: Array.isArray(t.words)
        ? t.words.map((w) => ({ ...w, part: Number(w.part) || 0 }))
        : [],
      progress: t.progress && typeof t.progress === 'object' ? t.progress : {},
    }));
  if (!banks.length) throw new Error('备份里没有词库');

  const db = await openDB();
  resetCaches();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['banks', 'tracks', 'kv'], 'readwrite');
    const bankStore = tx.objectStore('banks');
    const trackStore = tx.objectStore('tracks');
    const kvStore = tx.objectStore('kv');
    bankStore.clear();
    trackStore.clear();
    kvStore.clear();
    for (const bank of banks) bankStore.put(bank);
    for (const track of tracks) trackStore.put(track);
    for (const row of data.kv) {
      if (row && row.key) kvStore.put(row);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('导入被中止'));
  });
  resetCaches();
  return { banks: banks.length, tracks: tracks.length };
}

/* ---------------- kv（设置 / 打卡等，阶段 6 使用） ---------------- */

export async function kvGet(key, fallback = null) {
  const row = await get('kv', key);
  return row ? row.value : fallback;
}

export function kvSet(key, value) {
  return put('kv', { key, value });
}

export function kvDelete(key) {
  return remove('kv', key);
}

/* ---------------- 重音拉丁字母截断自愈（0.19.23） ---------------- */

/**
 * 检测旧版 importer 仅识别 [A-Za-z] 导致的截断坏词：
 * 例如 { word: 'r', phonetic: 'a:(r)', meaning: 'ésumé n. 摘要；个人简历' }
 * 返回 { word: 'résumé', meaning: 'n. 摘要；个人简历', clearPhonetic: true } 或 null。
 */
export function detectBrokenAccentedWord(wordObj) {
  if (!wordObj || typeof wordObj !== 'object') return null;
  const w = String(wordObj.word || '').trim();
  const m = String(wordObj.meaning || '').trim();
  if (!w || !m || w.length > 12) return null;
  if (!/^[A-Za-z][A-Za-z'’-]*$/.test(w)) return null;

  const hit = m.match(/^([\u00C0-\u024F][A-Za-z\u00C0-\u024F'’-]*)(?:\s+|(?=[a-z]{1,4}\.)|(?=[\u4e00-\u9fa5]))(.*)$/);
  if (!hit) return null;
  const rest = hit[2].trim();
  if (!/[\u4e00-\u9fa5]/.test(rest)) return null;

  return {
    word: `${w}${hit[1]}`,
    meaning: rest,
    clearPhonetic: w.length <= 2,
  };
}

/**
 * 启动时无损扫描并修复所有单词库中的截断重音词（同步顺序轨与乱序轨，保留 ID 与进度）。
 */
export async function repairBrokenAccentedWords({ lookupDict } = {}) {
  const banks = await listBanks();
  const wordBanks = banks.filter((b) => (b.kind || 'word') !== 'sentence');
  let repairedCount = 0;
  const repairedWords = [];

  for (const bank of wordBanks) {
    const trackIds = [bank.id, shuffleTrackId(bank.id)];
    for (const tid of trackIds) {
      const track = await getTrack(tid);
      if (!track?.words?.length) continue;
      let changed = false;
      for (const word of track.words) {
        const fix = detectBrokenAccentedWord(word);
        if (!fix) continue;
        const prevWord = word.word;
        word.word = fix.word;
        word.meaning = fix.meaning;
        if (fix.clearPhonetic) {
          word.phonetic = '';
          if (typeof lookupDict === 'function') {
            const entry = await lookupDict(fix.word).catch(() => null);
            if (entry?.phonetic) word.phonetic = entry.phonetic;
          }
        }
        changed = true;
        if (tid === bank.id) {
          await migrateWordMetadataKey(prevWord, fix.word);
          repairedCount += 1;
          repairedWords.push(fix.word);
        }
      }
      if (changed) {
        await persistTrackNow(track);
      }
    }
  }

  return { repairedCount, repairedWords };
}
