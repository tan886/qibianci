import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const BASE = process.env.APP_URL || 'http://127.0.0.1:5173/';
const MP3_B64 = 'SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//OEwAAAAAAAAAAAAEluZm8AAAAPAAAAFwAAAugASkpKSlJSUlJaWlpaWmNjY2Nra2trc3Nzc3N7e3t7hISEhIyMjIyMlJSUlJycnJylpaWlpa2tra21tbW1vb29vb3GxsbGzs7OztbW1tbW3t7e3ufn5+fv7+/v7/f39/f/////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQCoAAAAAAAAALoZnU/cgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//MUxAAAAANIAAAAAExBTUUzLjEwMFVV//MUxAsAAANIAAAAAFVVVVVVVVVVVVVV//MUxBYAAANIAAAAAFVVVVVVVVVVVVVV//MUxCEAAANIAAAAAFVVVVVVVVVVVVVV//MUxCwAAANIAAAAAFVVVVVVVVVVVVVV//MUxDcAAANIAAAAAFVVVVVVVVVVVVVV//MUxEIAAANIAAAAAFVVVVVVVVVVVVVV//MUxE0AAANIAAAAAFVVVVVVVVVVVVVV//MUxFgAAANIAAAAAFVVVVVVVVVVVVVV//MUxGMAAANIAAAAAFVVVVVVVVVVVVVV//MUxG4AAANIAAAAAFVVVVVVVVVVVVVV//MUxHkAAANIAAAAAFVVVVVVVVVVVVVV//MUxIQAAANIAAAAAFVVVVVVVVVVVVVV//MUxI8AAANIAAAAAFVVVVVVVVVVVVVV//MUxJoAAANIAAAAAFVVVVVVVVVVVVVV//MUxKUAAANIAAAAAFVVVVVVVVVVVVVV//MUxLAAAANIAAAAAFVVVVVVVVVVVVVV//MUxLsAAANIAAAAAFVVVVVVVVVVVVVV//MUxMYAAANIAAAAAFVVVVVVVVVVVVVV//MUxNEAAANIAAAAAFVVVVVVVVVVVVVV//MUxNwAAANIAAAAAFVVVVVVVVVVVVVV//MUxOcAAANIAAAAAFVVVVVVVVVVVVVV//MUxPIAAANIAAAAAFVVVVVVVVVVVVVV';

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
  window.__plays = [];
  class FakeAudio {
    constructor(src) {
      this.src = src;
      this.onended = null;
      this.onerror = null;
    }
    play() {
      window.__plays.push(this.src);
      setTimeout(() => this.onended && this.onended(), 25);
      return Promise.resolve();
    }
    pause() {}
  }
  window.Audio = FakeAudio;
});
const page = await context.newPage();
const steps = [];
const consoleErrors = [];
let baiduAudioCalls = 0;
let tencentCalls = 0;

page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
page.on('pageerror', (err) => consoleErrors.push(err.message));

await page.route('https://aip.baidubce.com/**', (route) => route.fulfill({
  status: 200, contentType: 'application/json',
  body: JSON.stringify({ access_token: 'mock-token', expires_in: 2592000 }),
}));
await page.route('https://tsn.baidu.com/**', (route) => {
  baiduAudioCalls += 1;
  return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: Buffer.from(MP3_B64, 'base64') });
});
await page.route('https://tts.tencentcloudapi.com/**', (route) => {
  tencentCalls += 1;
  return route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ Response: { Audio: MP3_B64, SessionId: 's', RequestId: 'r' } }),
  });
});

async function step(name, fn) {
  try {
    await fn();
    steps.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (err) {
    steps.push({ name, ok: false, error: err.message });
    console.log(`FAIL ${name}: ${err.message}`);
    await page.screenshot({ path: path.join(outDir, 'smoke-r7-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

async function goHome() {
  await page.evaluate(() => { location.hash = '#/home'; });
  await page.locator('.home-title').waitFor();
}

async function openSettings() {
  await page.click('[data-action="settings"]');
  await page.locator('[data-setting="autoSpeakWord"]').waitFor();
}

async function backHome() {
  await page.click('[data-action="back"]');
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

async function startStudy() {
  await page.click('[data-action="main"]');
  if (await page.locator('[data-confirm]').count()) await page.click('[data-confirm]');
  await page.locator('.cz-word').waitFor();
}

async function playCount() {
  return page.evaluate(() => window.__plays.length);
}

async function readTodayTrendBubble() {
  await page.locator('.trend-bubble').waitFor();
  return page.locator('.trend-bubble').textContent();
}

async function readR6BanksAndCounters() {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('qibianci');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const read = (store, method) => new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store)[method]();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const banks = await read('banks', 'getAll');
    const counters = await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readonly');
      const req = tx.objectStore('kv').get('dailyCounters');
      req.onsuccess = () => resolve(req.result?.value || {});
      req.onerror = () => reject(req.error);
    });
    db.close();
    return { banks: banks.map((b) => ({ id: b.id, name: b.name, kind: b.kind || 'word' })), counters };
  });
}

async function injectShuffleCounter(bankId, day, cell) {
  await page.evaluate(async ({ bankId, day, cell }) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('qibianci');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction('kv', 'readwrite');
    const store = tx.objectStore('kv');
    const total = await new Promise((resolve, reject) => {
      const req = store.get('dailyCounters');
      req.onsuccess = () => resolve(req.result?.value || {});
      req.onerror = () => reject(req.error);
    });
    total[`${bankId}@r`] = { [day]: cell };
    store.put({ key: 'dailyCounters', value: total });
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, { bankId, day, cell });
}

const WORDS = JSON.stringify([
  { word: 'apple', meaning: '苹果' },
  { word: 'banana', meaning: '香蕉' },
  { word: 'cherry', meaning: '樱桃' },
  { word: 'dragon', meaning: '龙' },
], null, 2);
const MORE_WORDS = JSON.stringify([
  { word: 'eagle', meaning: '鹰' },
  { word: 'forest', meaning: '森林' },
], null, 2);
const SENTENCES = `The cat is sleeping.
猫在睡觉。
I like apples.
我喜欢苹果。`;

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('配置百度语音并关闭/保持单词自动发音默认开启', async () => {
    await page.click('[data-action="settings"]');
    await page.fill('[data-baidu-key="apiKey"]', 'baidu-api-key');
    await page.fill('[data-baidu-key="secretKey"]', 'baidu-secret-key');
    await page.click('[data-baidu-test]');
    await page.getByText('百度语音连接成功').waitFor({ timeout: 8000 });
    assert.equal(await page.locator('[data-setting="autoSpeakWord"]').isChecked(), true);
    await backHome();
  });

  await step('进入单词学习自动播放一次', async () => {
    await importBank('R7自动单词', WORDS, 'word');
    await startStudy();
    await page.waitForFunction(() => window.__plays.length >= 1, null, { timeout: 8000 });
    await page.waitForTimeout(500);
    assert.equal(await playCount(), 1, '首词应只自动播放一次');
  });

  await step('手动点击语音可再次播放', async () => {
    await page.click('.cz-speaker');
    await page.waitForFunction(() => window.__plays.length >= 2, null, { timeout: 5000 });
    assert.equal(await playCount(), 2);
  });

  await step('离开再进入同一卡片不重复自动播放', async () => {
    await goHome();
    await page.evaluate(() => { location.hash = '#/study'; });
    await page.locator('.cz-word').waitFor();
    await page.waitForTimeout(700);
    assert.equal(await playCount(), 2, '重新挂载同一卡片不应重复播放');
  });

  await step('切换到下一个单词自动播放一次', async () => {
    await page.locator('[data-rating="remember"]').click();
    await page.waitForFunction(() => window.__plays.length >= 3, null, { timeout: 8000 });
    await page.waitForTimeout(400);
    assert.equal(await playCount(), 3);
  });

  await step('关闭设置后不再自动播放，手动播放仍可用', async () => {
    await goHome();
    await openSettings();
    await page.uncheck('[data-setting="autoSpeakWord"]', { force: true });
    await page.waitForTimeout(250);
    const persisted = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('qibianci');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const value = await new Promise((resolve, reject) => {
        const tx = db.transaction('kv', 'readonly');
        const req = tx.objectStore('kv').get('settings');
        req.onsuccess = () => resolve(req.result?.value || {});
        req.onerror = () => reject(req.error);
      });
      db.close();
      return value;
    });
    assert.equal(persisted.autoSpeakWord, false, '关闭设置应持久化到 kv.settings');
    await backHome();
    await page.click('[data-action="main"]');
    await page.locator('.cz-word').waitFor();
    await page.locator('[data-rating="remember"]').click();
    await page.locator('.cz-word').waitFor();
    await page.waitForTimeout(700);
    assert.equal(await playCount(), 3, '关闭后不应自动播放');
    await page.click('.cz-speaker');
    await page.waitForFunction(() => window.__plays.length >= 4, null, { timeout: 5000 });
    assert.equal(await playCount(), 4, '手动播放仍应可用');
  });

  await step('句子模式保持手动播放', async () => {
    await goHome();
    await openSettings();
    await page.check('[data-setting="autoSpeakWord"]', { force: true });
    await page.waitForTimeout(250);
    await backHome();
    await page.click('.home-tab[data-home-kind="sentence"]');
    await page.waitForTimeout(250);
    await importBank('R7自动句子', SENTENCES, 'sentence');
    await page.click('[data-action="main"]');
    if (await page.locator('[data-confirm]').count()) await page.click('[data-confirm]');
    await page.locator('.cz-sentence.prompt').waitFor();
    await page.waitForTimeout(900);
    assert.equal(await playCount(), 4, '句子模式不应自动播放');
    await page.locator('[data-rating="remember"]').click();
    await page.waitForTimeout(400);
  });

  await step('腾讯云语音也能自动播放', async () => {
    await goHome();
    await openSettings();
    await page.click('[data-tts-provider="tencent"]');
    await page.fill('[data-tencent-key="appId"]', '1300000000');
    await page.fill('[data-tencent-key="secretId"]', 'tx-secret-id');
    await page.fill('[data-tencent-key="secretKey"]', 'tx-secret-key');
    const before = tencentCalls;
    await page.click('[data-tencent-test]');
    await page.getByText('腾讯云语音连接成功').waitFor({ timeout: 8000 });
    assert.ok(tencentCalls > before);
    await backHome();
    await page.click('.home-tab[data-home-kind="word"]');
    await page.waitForTimeout(250);
    await importBank('R7腾讯自动', MORE_WORDS, 'word');
    await startStudy();
    await page.waitForFunction(() => window.__plays.length >= 5, null, { timeout: 8000 });
    await page.waitForTimeout(400);
    assert.equal(await playCount(), 5);
    assert.ok(tencentCalls >= 2, '自动播放应走腾讯云');
  });

  await step('趋势页单词/句子两个独立视图', async () => {
    await goHome();
    await page.click('[data-trend-kind="word"]');
    const text = await page.locator('#trend-card').textContent();
    assert.ok(text.includes('单词'));
    assert.ok(text.includes('句子'));
    const wordBubble = await readTodayTrendBubble();
    assert.match(wordBubble, /新学 [1-9]\d* 词/);
    await page.click('[data-trend-kind="sentence"]');
    const sentenceBubble = await readTodayTrendBubble();
    assert.match(sentenceBubble, /新学 [1-9]\d* 句/);
    await page.click('[data-trend-kind="word"]');
    assert.match(await readTodayTrendBubble(), /新学 [1-9]\d* 词/);
    await page.screenshot({ path: path.join(outDir, 'r7-trend-kinds.png'), fullPage: true });
  });

  await step('正序与逆序计数合并，原始计数不清空', async () => {
    const before = await readTodayTrendBubble();
    const beforeNew = Number((before.match(/新学 (\d+) 词/) || [])[1] || 0);
    const { banks } = await readR6BanksAndCounters();
    const wordBank = banks.find((b) => b.name === 'R7自动单词');
    assert.ok(wordBank, '应找到单词词库');
    const today = new Date();
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await injectShuffleCounter(wordBank.id, day, { new: 2, review: 3 });
    await page.reload();
    await page.locator('.home-title').waitFor();
    const after = await readTodayTrendBubble();
    const afterNew = Number((after.match(/新学 (\d+) 词/) || [])[1] || 0);
    assert.equal(afterNew, beforeNew + 2, '逆序计数应合并到单词趋势');
    assert.match(after, /复习 (\d+) 次/);
    const saved = await readR6BanksAndCounters();
    assert.ok(saved.counters[`${wordBank.id}@r`], '原始逆序计数应保留');
    assert.ok(saved.counters[wordBank.id], '原始正序计数应保留');
    await goHome();
  });

  console.log(`\nRESULT: ${steps.filter((s) => s.ok).length}/${steps.length} passed`);
  console.log(`COUNTS: baiduAudio=${baiduAudioCalls} tencent=${tencentCalls}`);
  if (consoleErrors.length) {
    console.log(`CONSOLE ERRORS (${consoleErrors.length}):`);
    consoleErrors.slice(0, 10).forEach((e) => console.log(`  - ${e}`));
  } else {
    console.log('CONSOLE ERRORS: none');
  }
} finally {
  await browser.close();
}
