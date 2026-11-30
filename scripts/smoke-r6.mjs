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
  window.__vibrations = [];
  try {
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (pattern) => {
        window.__vibrations.push(pattern);
        return true;
      },
    });
  } catch (err) {
    // ignore
  }
});
const page = await context.newPage();
const steps = [];
const consoleErrors = [];
let baiduTokenCalls = 0;
let baiduAudioCalls = 0;
let tencentCalls = 0;
const tencentBodies = [];

page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
page.on('pageerror', (err) => consoleErrors.push(err.message));

await page.route('https://aip.baidubce.com/**', async (route) => {
  baiduTokenCalls += 1;
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ access_token: 'mock-token', expires_in: 2592000 }),
  });
});
await page.route('https://tsn.baidu.com/**', async (route) => {
  baiduAudioCalls += 1;
  await route.fulfill({ status: 200, contentType: 'audio/mpeg', body: Buffer.from(MP3_B64, 'base64') });
});
await page.route('https://tts.tencentcloudapi.com/**', async (route) => {
  tencentCalls += 1;
  try {
    tencentBodies.push(JSON.parse(route.request().postData() || '{}'));
  } catch (err) {
    tencentBodies.push({});
  }
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      Response: {
        Audio: MP3_B64,
        SessionId: 'test-session',
        RequestId: 'test-request',
      },
    }),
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
    await page.screenshot({ path: path.join(outDir, 'smoke-r6-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

async function goHome() {
  await page.evaluate(() => { location.hash = '#/home'; });
  await page.locator('[data-action="main"]').waitFor();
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

async function readTtsRows() {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('qibianci');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction('tts', 'readonly');
      const req = tx.objectStore('tts').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.map((r) => ({ key: r.key, meta: r.meta || {} }));
  });
}

const WORDS = JSON.stringify([
  { word: 'apple', meaning: '苹果' },
  { word: 'banana', meaning: '香蕉' },
], null, 2);

const SENTENCES = `The teacher is reading a book.
老师正在读一本书。
I like apples.
我喜欢苹果。
No translation here.`;

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('导入单词库并进入学习', async () => {
    await importBank('R6单词', WORDS, 'word');
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.cz-word').waitFor();
  });

  await step('评价按钮触发一次震动，连点不重复', async () => {
    await page.evaluate(() => { window.__vibrations = []; });
    await page.locator('[data-rating="remember"]').click();
    await page.locator('[data-rating="remember"]').click();
    await page.waitForTimeout(250);
    const count = await page.evaluate(() => window.__vibrations.length);
    assert.equal(count, 1, `应只震动 1 次，实际 ${count}`);
    await goHome();
  });

  await step('关闭按键震动后不再震动', async () => {
    await page.click('[data-action="settings"]');
    await page.locator('[data-setting="haptics"]').waitFor();
    await page.uncheck('[data-setting="haptics"]', { force: true });
    await goHome();
    await page.click('[data-action="main"]');
    await page.locator('.cz-word').waitFor();
    await page.evaluate(() => { window.__vibrations = []; });
    await page.locator('[data-rating="remember"]').click();
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.__vibrations.length), 0);
    await goHome();
    await page.click('[data-action="settings"]');
    await page.locator('[data-setting="haptics"]').check({ force: true });
    await goHome();
  });

  await step('腾讯云独立保存密钥并测试连接', async () => {
    await page.click('[data-action="settings"]');
    await page.locator('[data-tts-provider="tencent"]').click();
    await page.locator('[data-tts-panel="tencent"]').waitFor({ state: 'visible' });
    await page.fill('[data-tencent-key="appId"]', '1300000000');
    await page.fill('[data-tencent-key="secretId"]', 'tx-secret-id');
    await page.fill('[data-tencent-key="secretKey"]', 'tx-secret-key');
    await page.click('[data-tencent-test]');
    await page.getByText('腾讯云语音连接成功').waitFor({ timeout: 8000 });
    assert.equal(tencentCalls, 1);
    assert.equal(tencentBodies[0].Text, 'hello');
    assert.equal(tencentBodies[0].VoiceType, 101050);
    assert.equal(tencentBodies[0].PrimaryLanguage, 2);
    assert.equal(tencentBodies[0].Codec, 'mp3');
  });

  await step('腾讯云试听并缓存当前音色', async () => {
    await page.click('[data-tencent-audition]');
    await page.waitForTimeout(900);
    assert.equal(tencentCalls, 2);
    assert.equal((await page.locator('[data-tts-count]').textContent()).trim(), '1');
  });

  await step('切回百度：原密钥仍在，百度可测试和试听', async () => {
    await page.click('[data-tts-provider="baidu"]');
    await page.locator('[data-tts-panel="baidu"]').waitFor({ state: 'visible' });
    await page.fill('[data-baidu-key="apiKey"]', 'baidu-api-key');
    await page.fill('[data-baidu-key="secretKey"]', 'baidu-secret-key');
    await page.click('[data-baidu-test]');
    await page.getByText('百度语音连接成功').waitFor({ timeout: 8000 });
    assert.equal(baiduTokenCalls, 1);
    await page.click('[data-baidu-audition]');
    await page.waitForTimeout(900);
    assert.equal(baiduAudioCalls, 1);
    assert.equal((await page.locator('[data-tts-count]').textContent()).trim(), '2');
  });

  await step('切换服务后实际播放走当前服务，缓存分服务商', async () => {
    await goHome();
    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-row').first().waitFor();
    const beforeBaidu = baiduAudioCalls;
    await page.locator('.wl-word').nth(1).click();
    await page.waitForTimeout(700);
    assert.equal(baiduAudioCalls, beforeBaidu + 1, '百度模式下应请求百度音频');

    await page.click('[data-action="back"]');
    await page.locator('[data-action="settings"]').waitFor();
    await page.click('[data-action="settings"]');
    await page.locator('[data-tts-provider="tencent"]').click();
    await page.locator('[data-tts-panel="tencent"]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-tencent-key="secretId"]').inputValue(), 'tx-secret-id');
    await goHome();
    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-row').first().waitFor();
    const beforeTencent = tencentCalls;
    await page.locator('.wl-word').nth(1).click();
    await page.waitForTimeout(700);
    assert.equal(tencentCalls, beforeTencent + 1, '腾讯云模式下应请求腾讯云音频');

    const rows = await readTtsRows();
    assert.ok(rows.some((r) => r.meta.text === 'apple' && (r.meta.provider || 'baidu') === 'baidu'));
    assert.ok(rows.some((r) => r.meta.text === 'apple' && r.meta.provider === 'tencent'));
    await page.screenshot({ path: path.join(outDir, 'r6-tts-provider.png'), fullPage: true });
  });

  await step('导入句子库：中文在前，英文默认不可见', async () => {
    await goHome();
    await page.click('.home-tab[data-home-kind="sentence"]');
    await page.locator('.empty-title').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('#import-text').waitFor();
    await page.fill('#bank-name', 'R6句子');
    await page.fill('#import-text', SENTENCES);
    await page.click('[data-action="parse"]');
    await page.locator('.pair-hint').waitFor();
    assert.match(await page.locator('.pair-hint').textContent(), /已按两行一组识别/);
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.cz-sentence.prompt').waitFor();
    assert.match(await page.locator('.cz-sentence.prompt').textContent(), /老师正在读一本书/);
    const cardText = await page.locator('.cz').innerText();
    assert.ok(!cardText.includes('The teacher is reading a book.'), '收起态不能出现英文原句');
    assert.match(await page.locator('.cz-reveal').textContent(), /查看英文答案/);
  });

  await step('点击后显示英文和发音，中文仍在', async () => {
    await page.click('.cz-reveal');
    await page.locator('.cz-sentence.answer').waitFor();
    assert.match(await page.locator('.cz-sentence.answer').textContent(), /The teacher is reading a book\./);
    assert.match(await page.locator('.cz-sentence.prompt').textContent(), /老师正在读一本书/);
    assert.equal(await page.locator('.cz-speaker').count(), 1);
    await page.locator('.cz-sentence-answer').evaluate((el) => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    assert.equal(await page.locator('.cz-sentence.answer').count(), 0);
  });

  await step('缺少中文译文时不暴露英文，并提示补充', async () => {
    let found = false;
    for (let i = 0; i < 12; i += 1) {
      if (await page.locator('.cz-missing').count()) {
        found = true;
        break;
      }
      if (await page.locator('.finish-title').count()) break;
      await page.locator('[data-rating="remember"]').click();
      await page.waitForTimeout(320);
    }
    assert.ok(found, '应出现缺少译文提示');
    assert.match(await page.locator('.cz-missing').textContent(), /缺少中文翻译/);
    assert.equal(await page.locator('.cz-sentence.answer').count(), 0);
    assert.ok(!(await page.locator('.cz').innerText()).includes('No translation here.'));
    assert.equal(await page.locator('[data-rating="remember"]').count(), 1);
    await page.screenshot({ path: path.join(outDir, 'r6-sentence-missing.png'), fullPage: true });
  });

  await step('单词卡片保持原方向', async () => {
    await goHome();
    await page.click('.home-tab[data-home-kind="word"]');
    await page.waitForTimeout(200);
    await page.click('[data-action="main"]');
    await page.locator('.cz-word').waitFor();
    assert.match(await page.locator('.cz-word').textContent(), /apple|banana/);
    assert.match(await page.locator('.cz-reveal').textContent(), /轻点查看释义/);
  });

  await step('词典格式说明包含格式、示例、ECDICT 来源与许可证', async () => {
    await goHome();
    await page.click('[data-action="settings"]');
    await page.locator('[data-dict-help]').click();
    await page.locator('.sheet-title').filter({ hasText: '词典文件格式说明' }).waitFor();
    const text = await page.locator('.dict-help').innerText();
    for (const value of ['CSV', 'TSV', 'JSON', 'TXT', 'word,phonetic,translation,pos', 'MIT License', 'ecdict.csv']) {
      assert.ok(text.includes(value), `说明应包含 ${value}`);
    }
    const link = page.locator('.dict-help a').first();
    assert.match(await link.getAttribute('href'), /github\.com\/skywind3000\/ECDICT/);
    await page.screenshot({ path: path.join(outDir, 'r6-dict-help.png'), fullPage: true });
  });

  console.log(`\nRESULT: ${steps.filter((s) => s.ok).length}/${steps.length} passed`);
  console.log(`COUNTS: baiduToken=${baiduTokenCalls} baiduAudio=${baiduAudioCalls} tencent=${tencentCalls}`);
  if (consoleErrors.length) {
    console.log(`CONSOLE ERRORS (${consoleErrors.length}):`);
    consoleErrors.slice(0, 10).forEach((e) => console.log(`  - ${e}`));
  } else {
    console.log('CONSOLE ERRORS: none');
  }
} finally {
  await browser.close();
}
