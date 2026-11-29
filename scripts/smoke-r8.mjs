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
    constructor(src) { this.src = src; this.onended = null; this.onerror = null; }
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
let baiduCalls = 0;

page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
page.on('pageerror', (err) => consoleErrors.push(err.message));

await page.route('https://aip.baidubce.com/**', (route) => route.fulfill({
  status: 200, contentType: 'application/json',
  body: JSON.stringify({ access_token: 'mock-token', expires_in: 2592000 }),
}));
await page.route('https://tsn.baidu.com/**', (route) => {
  baiduCalls += 1;
  return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: Buffer.from(MP3_B64, 'base64') });
});

async function step(name, fn) {
  try {
    await fn();
    steps.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (err) {
    steps.push({ name, ok: false, error: err.message });
    console.log(`FAIL ${name}: ${err.message}`);
    await page.screenshot({ path: path.join(outDir, 'smoke-r8-fail.png'), fullPage: true }).catch(() => {});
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

async function importDict() {
  await openSettings();
  const csv = [
    'word,phonetic,translation,pos',
    'buy,/baɪ/,买；购买,v.',
    'book,/bʊk/,书；书籍,n.',
    'run,/rʌn/,跑；奔跑,v.',
    'good,/ɡʊd/,好的；更好的,adj.',
    'well,/wel/,好地；很好地,adv.',
    'leaf,/liːf/,叶子,n.',
    'leave,/liːv/,离开；留下,v.',
    'several,/ˈsevrəl/,几个；若干,det.',
    'yesterday,/ˈjestədeɪ/,昨天,adv.',
    'she,/ʃiː/,她,pron.',
  ].join('\n');
  await page.setInputFiles('#dict-file', {
    name: 'r8-dict.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8'),
  });
  await page.getByText('已自动识别').waitFor();
  if (await page.locator('[data-only-existing]').isEnabled()) await page.uncheck('[data-only-existing]');
  await page.click('.sheet-footer [data-start]');
  await page.waitForFunction(() => {
    const el = document.querySelector('.dict-progress');
    return el && el.textContent.includes('解析 10 条');
  }, null, { timeout: 15000 });
  await page.click('.sheet-footer [data-start]');
  await backHome();
}

async function playCount() {
  return page.evaluate(() => window.__plays.length);
}

async function resetPlays() {
  await page.evaluate(() => { window.__plays = []; });
}

async function sheetText() {
  return page.locator('.sentence-word-sheet').innerText();
}

const SENTENCE = `She bought several books yesterday.
她昨天买了几本书。`;

const WORDS = JSON.stringify([
  { word: 'apple', meaning: '苹果' },
  { word: 'banana', meaning: '香蕉' },
], null, 2);

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('配置百度语音与离线词典', async () => {
    await page.click('[data-action="settings"]');
    await page.fill('[data-baidu-key="apiKey"]', 'baidu-api-key');
    await page.fill('[data-baidu-key="secretKey"]', 'baidu-secret-key');
    await page.click('[data-baidu-test]');
    await page.getByText('百度语音连接成功').waitFor({ timeout: 8000 });
    await backHome();
    await importDict();
  });

  await step('句子单词可点击且保留原句', async () => {
    await page.click('.home-tab[data-home-kind="sentence"]');
    await page.waitForTimeout(200);
    await importBank('R8句子解析', SENTENCE, 'sentence');
    await page.click('[data-action="main"]');
    if (await page.locator('[data-confirm]').count()) await page.click('[data-confirm]');
    await page.locator('.cz-sentence.prompt').waitFor();
    await page.click('.cz-reveal');
    await page.locator('.cz-sentence.answer').waitFor();
    assert.equal((await page.locator('.cz-sentence.answer').innerText()).trim(), 'She bought several books yesterday.');
    assert.equal(await page.locator('.cz-sentence.answer .cz-word-token').count(), 5);
    assert.equal(await page.locator('.cz-sentence.answer .cz-word-token').nth(1).textContent(), 'bought');
  });

  await step('点击 bought 显示原型、词形、语境和语法作用', async () => {
    await resetPlays();
    await page.getByRole('button', { name: 'bought', exact: true }).click();
    await page.locator('.sentence-word-sheet .sw-word').waitFor();
    await page.getByText('中文释义', { exact: true }).waitFor({ timeout: 15000 });
    await page.waitForFunction(() => window.__plays.length >= 1, null, { timeout: 8000 });
    const text = await sheetText();
    for (const value of ['buy', '动词', '买', 'buy → buys → bought → bought → buying', '谓语', '一般过去时', 'several books']) {
      assert.ok(text.includes(value), `解析应包含 ${value}`);
    }
    assert.equal(await playCount(), 1, '打开解析应自动播放一次');
    await page.screenshot({ path: path.join(outDir, 'r8-word-bought.png'), fullPage: true });
  });

  await step('点击 books 更新为 book 复数与宾语，手动可重复播放', async () => {
    await page.click('.sheet-footer [data-close]');
    await resetPlays();
    await page.getByRole('button', { name: 'books', exact: true }).click();
    await page.locator('.sentence-word-sheet .sw-word').waitFor();
    await page.getByText('中文释义', { exact: true }).waitFor({ timeout: 15000 });
    await page.waitForFunction(() => window.__plays.length >= 1, null, { timeout: 8000 });
    const text = await sheetText();
    for (const value of ['book', '名词', '书', 'book → books', '宾语', '复数']) {
      assert.ok(text.includes(value), `解析应包含 ${value}`);
    }
    await page.click('.sheet-footer [data-speak]');
    await page.waitForFunction(() => window.__plays.length >= 2, null, { timeout: 5000 });
    assert.equal(await playCount(), 2);
  });

  await step('关闭弹窗后句子仍展开，评价按钮未受影响', async () => {
    await page.click('.sheet-footer [data-close]');
    await page.locator('.cz-sentence.answer').waitFor();
    assert.equal(await page.locator('[data-rating="remember"]').count(), 1);
  });

  await step('完成单词学习，为复习自动播放准备数据', async () => {
    await goHome();
    await page.click('.home-tab[data-home-kind="word"]');
    await page.waitForTimeout(200);
    await importBank('R8复习单词', WORDS, 'word');
    await page.click('[data-action="main"]');
    if (await page.locator('[data-confirm]').count()) await page.click('[data-confirm]');
    await page.locator('.cz-word').waitFor();
    for (let i = 0; i < 12; i += 1) {
      if (await page.locator('.finish-title').count()) break;
      await page.locator('[data-rating="remember"]').click();
      await page.waitForTimeout(360);
    }
    await page.locator('.finish-title').waitFor({ timeout: 10000 });
    await page.click('[data-home]');
    await page.locator('.home-title').waitFor();
  });

  await step('提前复习自动播放', async () => {
    await resetPlays();
    await page.evaluate(() => { location.hash = '#/review-session?part=1&stage=2&early=1'; });
    await page.locator('.cz-word').waitFor();
    await page.waitForFunction(() => window.__plays.length >= 1, null, { timeout: 8000 });
    await page.waitForTimeout(400);
    assert.equal(await playCount(), 1);
  });

  await step('到期复习自动播放，切换下一词继续播放', async () => {
    await goHome();
    await openSettings();
    await page.locator('details.dev-card summary').click();
    await page.click('[data-offset="1800000"]');
    await backHome();
    await page.locator('.due-badge').waitFor();
    await page.click('[data-action="due"]');
    await page.locator('[data-review]').first().waitFor();
    await resetPlays();
    await page.click('[data-review]');
    await page.locator('.cz-word').waitFor();
    await page.waitForFunction(() => window.__plays.length >= 1, null, { timeout: 8000 });
    await page.waitForTimeout(300);
    assert.equal(await playCount(), 1);
    await page.locator('[data-rating="remember"]').click();
    await page.waitForFunction(() => window.__plays.length >= 2, null, { timeout: 8000 });
    assert.equal(await playCount(), 2);
  });

  await step('普通复习重新渲染与弹窗不重复播放', async () => {
    await page.locator('[data-act="info"]').click();
    await page.waitForTimeout(300);
    assert.equal(await playCount(), 2, '状态更新不应重复播放');
    await page.click('.cz-reveal');
    await page.locator('.cz-meaning-card').waitFor();
    assert.equal(await playCount(), 2, '卡片重新渲染不应重复播放');
    await page.locator('[data-act="edit"]').click();
    await page.locator('.sheet').waitFor();
    await page.waitForTimeout(300);
    assert.equal(await playCount(), 2, '打开弹窗不应重复播放');
    await page.click('.sheet-close');
  });

  await step('难词本复习自动播放', async () => {
    await goHome();
    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-row').first().waitFor();
    await page.locator('[data-mark]').first().click();
    await page.waitForTimeout(300);
    await page.click('[data-action="back"]');
    await page.locator('.home-title').waitFor();
    await resetPlays();
    await page.evaluate(() => { location.hash = '#/review-session?marked=1&sort=markedAt'; });
    await page.locator('.cz-word').waitFor();
    await page.waitForFunction(() => window.__plays.length >= 1, null, { timeout: 8000 });
    await page.waitForTimeout(300);
    assert.equal(await playCount(), 1);
  });

  await step('关闭自动发音后复习不自动播放，手动仍可用', async () => {
    await goHome();
    await openSettings();
    await page.uncheck('[data-setting="autoSpeakWord"]', { force: true });
    await page.waitForTimeout(250);
    await backHome();
    await resetPlays();
    await page.evaluate(() => { location.hash = '#/review-session?marked=1&sort=markedAt'; });
    await page.locator('.cz-word').waitFor();
    await page.waitForTimeout(900);
    assert.equal(await playCount(), 0);
    await page.click('.cz-speaker');
    await page.waitForFunction(() => window.__plays.length >= 1, null, { timeout: 5000 });
    assert.equal(await playCount(), 1);
  });

  await step('TTS 失败不影响复习卡片和评价流程', async () => {
    await goHome();
    await openSettings();
    await page.check('[data-setting="autoSpeakWord"]', { force: true });
    await page.waitForTimeout(200);
    await backHome();
    await page.unroute('https://tsn.baidu.com/**');
    await page.route('https://tsn.baidu.com/**', (route) => route.abort());
    await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('qibianci');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction('tts', 'readwrite');
        tx.objectStore('tts').clear();
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    });
    await resetPlays();
    await page.evaluate(() => { location.hash = '#/review-session?marked=1&sort=markedAt'; });
    await page.locator('.cz-word').waitFor();
    await page.waitForTimeout(900);
    assert.equal(await playCount(), 0, 'TTS 失败时不应有音频播放');
    await page.locator('[data-rating="remember"]').click();
    await page.waitForTimeout(600);
    assert.ok(await page.locator('.cz-word, .finish-title, .empty-title').count(), '评价后页面应继续推进');
  });

  console.log(`\nRESULT: ${steps.filter((s) => s.ok).length}/${steps.length} passed`);
  console.log(`COUNTS: baiduAudio=${baiduCalls}`);
  if (consoleErrors.length) {
    console.log(`CONSOLE ERRORS (${consoleErrors.length}):`);
    consoleErrors.slice(0, 10).forEach((e) => console.log(`  - ${e}`));
  } else {
    console.log('CONSOLE ERRORS: none');
  }
} finally {
  await browser.close();
}
