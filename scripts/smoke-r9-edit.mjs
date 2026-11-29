import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const BASE = process.env.APP_URL || 'http://127.0.0.1:5173/';

function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const base = path.join(process.env.HOME || '/root', '.cache/puppeteer/chrome');
  if (!fs.existsSync(base)) return null;
  for (const dir of fs.readdirSync(base)) {
    const p = path.join(base, dir, 'chrome-linux64', 'chrome');
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const executablePath = findChrome();
if (!executablePath) {
  console.log('SKIP: 没有找到 Chromium');
  process.exit(0);
}

const outDir = path.join(process.cwd(), 'artifacts');
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
await context.addInitScript(() => {
  class FakeAudio {
    constructor(src) { this.src = src; this.onended = null; this.onerror = null; }
    play() { setTimeout(() => this.onended && this.onended(), 20); return Promise.resolve(); }
    pause() {}
  }
  window.Audio = FakeAudio;
});
const page = await context.newPage();
const steps = [];
const consoleErrors = [];
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
page.on('pageerror', (err) => consoleErrors.push(err.message));

async function step(name, fn) {
  try {
    await fn();
    steps.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (err) {
    steps.push({ name, ok: false, error: err.message });
    console.log(`FAIL ${name}: ${err.message}`);
    await page.screenshot({ path: path.join(outDir, 'smoke-r9-edit-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

async function goHome() {
  await page.evaluate(() => { location.hash = '#/home'; });
  await page.locator('.home-title').waitFor();
}

async function importBank(name, content, kind = 'word') {
  await page.evaluate(() => { location.hash = '#/import'; });
  await page.locator('#import-text').waitFor();
  await page.click(kind === 'sentence' ? '[data-bank-kind="sentence"]' : '[data-bank-kind="word"]');
  await page.fill('#bank-name', name);
  if (kind === 'word') {
    await page.setInputFiles('#file-input', {
      name: 'words.json', mimeType: 'application/json',
      buffer: Buffer.from(content, 'utf8'),
    });
    await page.getByText(/解析 \d+ 词/).waitFor();
  } else {
    await page.fill('#import-text', content);
    await page.click('[data-action="parse"]');
    await page.locator('.pair-hint').waitFor();
  }
  await page.click('[data-action="import"]');
  await page.locator('[data-action="main"]').waitFor();
}

async function openWordList() {
  await goHome();
  await page.click('[data-action="wordlist"]');
  await page.locator('.wl-row').first().waitFor();
}

async function createShuffleTrack(bankName) {
  void bankName;
  await goHome();
  await page.click('[data-action="main"]');
  if (await page.locator('[data-confirm]').count()) await page.click('[data-confirm]');
  await page.locator('.cz-word, .cz-sentence.prompt').first().waitFor();
  await goHome();
  await page.click('[data-track="rnd"]');
  await page.locator('[data-track="rnd"].active').waitFor({ timeout: 10000 });
  await page.click('[data-track="seq"]');
  await page.locator('[data-track="seq"].active').waitFor({ timeout: 10000 });
}

async function injectWordProgress(bankName, wordText, patch) {
  const result = await page.evaluate(async ({ bankName, wordText, patch }) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('qibianci');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const readAll = (store) => new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    const banks = await readAll('banks');
    const bank = banks.find((b) => b.name === bankName);
    if (!bank) throw new Error('bank not found');
    const tracks = await readAll('tracks');
    const seq = tracks.find((t) => t.trackId === bank.id);
    const rnd = tracks.find((t) => t.trackId === `${bank.id}@r`);
    const word = seq?.words.find((w) => w.word === wordText);
    if (!seq || !word) throw new Error('word not found');
    seq.progress[word.id] = { ...(seq.progress[word.id] || {}), ...patch };
    if (rnd) rnd.progress[word.id] = { ...(rnd.progress[word.id] || {}), ...patch };
    await new Promise((resolve, reject) => {
      const tx = db.transaction('tracks', 'readwrite');
      tx.objectStore('tracks').put(seq);
      if (rnd) tx.objectStore('tracks').put(rnd);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return { bankId: bank.id, wordId: word.id };
  }, { bankName, wordText, patch });
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => { location.hash = '#/home'; });
  await page.locator('.home-title').waitFor();
  return result;
}

async function readTracks(bankName) {
  return page.evaluate(async (bankName) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('qibianci');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const readAll = (store) => new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    const banks = await readAll('banks');
    const bank = banks.find((b) => b.name === bankName);
    db.close();
    if (!bank) return null;
    const tracks = await (async () => {
      const db2 = await new Promise((resolve, reject) => {
        const req = indexedDB.open('qibianci');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const rows = await new Promise((resolve, reject) => {
        const tx = db2.transaction('tracks', 'readonly');
        const req = tx.objectStore('tracks').getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      db2.close();
      return rows;
    })();
    const seq = tracks.find((t) => t.trackId === bank.id);
    const rnd = tracks.find((t) => t.trackId === `${bank.id}@r`);
    return {
      bankId: bank.id,
      seq: seq ? { words: seq.words, progress: seq.progress } : null,
      rnd: rnd ? { words: rnd.words, progress: rnd.progress } : null,
    };
  }, bankName);
}

const WORD_BANK = JSON.stringify([
  { word: 'apple', meaning: '苹果' },
  { word: 'banana', meaning: '香蕉' },
  { word: 'cherry', meaning: '樱桃' },
], null, 2);

const SENTENCE_BANK = `He brought me some candics.
他给我带了一些糖果。`;

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('导入单词库并建立顺序/乱序双轨', async () => {
    await importBank('R9编辑词库', WORD_BANK, 'word');
    await createShuffleTrack('R9编辑词库');
  });

  await step('写入 apple 学习进度（两条轨道）', async () => {
    const injected = await injectWordProgress('R9编辑词库', 'apple', {
      stage: 3, firstStudyAt: 100, nextReviewAt: 200, failCount: 1, fuzzyCount: 2,
    });
    assert.ok(injected.wordId);
  });

  await step('编辑单词：释义/音标/词性/备注同步双轨且进度保留', async () => {
    await openWordList();
    const row = page.locator('.wl-row').filter({ hasText: 'apple' });
    await row.locator('[data-edit]').click();
    await page.locator('#edit-word').waitFor();
    await page.fill('#edit-meaning', '苹果（编辑）');
    await page.fill('#edit-phonetic', '/ˈæpl/');
    await page.fill('#edit-pos', 'n.');
    await page.fill('#edit-note', '水果');
    await page.click('.sheet-footer [data-save]');
    await page.locator('.sheet-footer [data-save]').waitFor({ state: 'detached' }).catch(() => {});
    await page.locator('.wl-row').filter({ hasText: '苹果（编辑）' }).waitFor();
    await page.screenshot({ path: path.join(outDir, 'r9-word-edit.png'), fullPage: true });

    const tracks = await readTracks('R9编辑词库');
    for (const t of [tracks.seq, tracks.rnd]) {
      const word = t.words.find((w) => w.word === 'apple');
      assert.ok(word, '两条轨道都应保留 apple');
      assert.equal(word.meaning, '苹果（编辑）');
      assert.equal(word.phonetic, '/ˈæpl/');
      assert.equal(word.pos, 'n.');
      assert.equal(word.note, '水果');
      assert.equal(t.progress[word.id].stage, 3);
      assert.equal(t.progress[word.id].failCount, 1);
    }
  });

  await step('新增单词带音标/词性/备注并同步双轨', async () => {
    await page.click('[data-add-word]');
    await page.fill('#add-word', 'dragon');
    await page.fill('#add-meaning', '龙');
    await page.fill('#add-phonetic', '/ˈdræɡən/');
    await page.fill('#add-pos', 'n.');
    await page.fill('#add-note', '神话动物');
    await page.click('.sheet-footer [data-save]');
    await page.locator('.wl-row').filter({ hasText: 'dragon' }).waitFor();
    const tracks = await readTracks('R9编辑词库');
    for (const t of [tracks.seq, tracks.rnd]) {
      const word = t.words.find((w) => w.word === 'dragon');
      assert.ok(word, '两条轨道都应新增 dragon');
      assert.equal(word.phonetic, '/ˈdræɡən/');
      assert.equal(word.pos, 'n.');
      assert.equal(word.note, '神话动物');
    }
  });

  await step('删除 banana 二次确认，只删除该词与进度', async () => {
    const row = page.locator('.wl-row').filter({ hasText: 'banana' });
    await row.locator('[data-del]').click();
    await page.locator('[data-ok]').waitFor();
    await page.click('[data-ok]');
    await page.waitForFunction(() => !document.body.innerText.includes('banana'));
    const tracks = await readTracks('R9编辑词库');
    for (const t of [tracks.seq, tracks.rnd]) {
      assert.ok(!t.words.some((w) => w.word === 'banana'), '两条轨道都不应有 banana');
      const apple = t.words.find((w) => w.word === 'apple');
      assert.ok(apple, 'apple 应保留');
      assert.equal(t.progress[apple.id].stage, 3, 'apple 进度应保留');
    }
  });

  await step('导入句子并在编辑前完成一次解析', async () => {
    await goHome();
    await page.click('.home-tab[data-home-kind="sentence"]');
    await page.waitForTimeout(200);
    await importBank('R9编辑句库', SENTENCE_BANK, 'sentence');
    await createShuffleTrack('R9编辑句库');
    await page.click('[data-action="main"]');
    if (await page.locator('[data-confirm]').count()) await page.click('[data-confirm]');
    await page.locator('.cz-sentence.prompt').waitFor();
    await page.click('.cz-reveal');
    await page.locator('.cz-sentence.answer').waitFor();
    await page.locator('.cz-sentence.answer .cz-word-token', { hasText: /^candics$/ }).click();
    await page.getByText('中文释义', { exact: true }).waitFor({ timeout: 20000 });
    await page.click('.sheet-footer [data-close]');
    await page.evaluate(() => { location.hash = '#/home'; });
    await page.locator('.home-title').waitFor();
  });

  await step('编辑句子文本：ID、分份和复习进度保持不变', async () => {
    const injected = await injectWordProgress('R9编辑句库', 'He brought me some candics.', {
      stage: 4, firstStudyAt: 100, nextReviewAt: 999999, failCount: 2,
    });
    await openWordList();
    const row = page.locator('.wl-row').filter({ hasText: 'candics' });
    await row.locator('[data-edit]').click();
    await page.locator('#edit-word').waitFor();
    await page.fill('#edit-word', 'He brought me some candies.');
    await page.click('.sheet-footer [data-save]');
    await page.locator('.wl-row').filter({ hasText: 'candies' }).waitFor();
    await page.screenshot({ path: path.join(outDir, 'r9-sentence-edit.png'), fullPage: true });

    const tracks = await readTracks('R9编辑句库');
    for (const t of [tracks.seq, tracks.rnd]) {
      const sentence = t.words.find((w) => w.id === injected.wordId);
      assert.ok(sentence, '两条轨道都应保留原句子 ID');
      assert.equal(sentence.word, 'He brought me some candies.');
      assert.equal(t.progress[injected.wordId].stage, 4);
      assert.equal(t.progress[injected.wordId].nextReviewAt, 999999);
    }
  });

  await step('编辑后重新解析新句子：candies → candy 复数', async () => {
    await goHome();
    await page.click('[data-action="main"]');
    if (await page.locator('[data-confirm]').count()) await page.click('[data-confirm]');
    await page.locator('.cz-sentence.prompt').waitFor();
    await page.click('.cz-reveal');
    await page.locator('.cz-sentence.answer').waitFor();
    await page.locator('.cz-sentence.answer .cz-word-token', { hasText: /^candies$/ }).click();
    await page.getByText('中文释义', { exact: true }).waitFor({ timeout: 20000 });
    const text = await page.locator('.sentence-word-sheet').innerText();
    assert.ok(text.includes('原型 candy'), '编辑后应重新分析 candies 的原型');
    assert.ok(text.includes('复数'), 'candies 应识别为复数');
    await page.click('.sheet-footer [data-close]');
  });

  console.log(`\nRESULT: ${steps.filter((s) => s.ok).length}/${steps.length} passed`);
  if (consoleErrors.length) {
    console.log(`CONSOLE ERRORS (${consoleErrors.length}):`);
    consoleErrors.slice(0, 8).forEach((e) => console.log(`  - ${e}`));
  } else {
    console.log('CONSOLE ERRORS: none');
  }
} finally {
  await browser.close();
}
