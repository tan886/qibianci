import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import JSZip from 'jszip';

const BASE = process.env.APP_URL || 'http://127.0.0.1:5173/';
const MP3 = Buffer.from('SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//OEwAAAAAAAAAAAAEluZm8AAAAPAAAAFwAAAugASkpKSlJSUlJaWlpaWmNjY2Nra2trc3Nzc3N7e3t7hISEhIyMjIyMlJSUlJycnJylpaWlpa2tra21tbW1vb29vb3GxsbGzs7OztbW1tbW3t7e3ufn5+fv7+/v7/f39/f/////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQCoAAAAAAAAALoZnU/cgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//MUxAAAAANIAAAAAExBTUUzLjEwMFVV//MUxAsAAANIAAAAAFVVVVVVVVVVVVVV//MUxBYAAANIAAAAAFVVVVVVVVVVVVVV//MUxCEAAANIAAAAAFVVVVVVVVVVVVVV//MUxCwAAANIAAAAAFVVVVVVVVVVVVVV//MUxDcAAANIAAAAAFVVVVVVVVVVVVVV//MUxEIAAANIAAAAAFVVVVVVVVVVVVVV//MUxE0AAANIAAAAAFVVVVVVVVVVVVVV//MUxFgAAANIAAAAAFVVVVVVVVVVVVVV//MUxGMAAANIAAAAAFVVVVVVVVVVVVVV//MUxG4AAANIAAAAAFVVVVVVVVVVVVVV//MUxHkAAANIAAAAAFVVVVVVVVVVVVVV//MUxIQAAANIAAAAAFVVVVVVVVVVVVVV//MUxI8AAANIAAAAAFVVVVVVVVVVVVVV//MUxJoAAANIAAAAAFVVVVVVVVVVVVVV//MUxKUAAANIAAAAAFVVVVVVVVVVVVVV//MUxLAAAANIAAAAAFVVVVVVVVVVVVVV//MUxLsAAANIAAAAAFVVVVVVVVVVVVVV//MUxMYAAANIAAAAAFVVVVVVVVVVVVVV//MUxNEAAANIAAAAAFVVVVVVVVVVVVVV//MUxNwAAANIAAAAAFVVVVVVVVVVVVVV//MUxOcAAANIAAAAAFVVVVVVVVVVVVVV//MUxPIAAANIAAAAAFVVVVVVVVVVVVVV', 'base64');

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
  console.log('SKIP: 没有找到 Chromium，跳过浏览器冒烟测试');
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
  acceptDownloads: true,
});
const page = await context.newPage();
const steps = [];
const consoleErrors = [];
let tokenCalls = 0;
let ttsCalls = 0;

async function mockBaidu(target) {
  await target.route('https://aip.baidubce.com/**', async (route) => {
    tokenCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ access_token: 'mock-token', expires_in: 2592000 }),
    });
  });
  await target.route('https://tsn.baidu.com/**', async (route) => {
    ttsCalls += 1;
    await route.fulfill({ status: 200, contentType: 'audio/mpeg', body: MP3 });
  });
}
await mockBaidu(page);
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
    await page.screenshot({ path: path.join(outDir, 'smoke-r2-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

const WORDS = JSON.stringify([
  { word: 'apple', meaning: '苹果' },
  { word: 'banana', meaning: '香蕉' },
  { word: 'cherry', meaning: '樱桃' },
  { word: 'dragon', meaning: '龙' },
], null, 2);

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('导入 4 个词', async () => {
    await page.click('[data-action="import"]');
    await page.locator('#import-text').waitFor();
    await page.fill('#bank-name', 'R2发音');
    await page.setInputFiles('#file-input', {
      name: 'words.json',
      mimeType: 'application/json',
      buffer: Buffer.from(WORDS, 'utf8'),
    });
    await page.getByText('解析 4 词').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('保存密钥并测试连接', async () => {
    await page.click('[data-action="settings"]');
    await page.locator('[data-baidu-key="apiKey"]').waitFor();
    await page.fill('[data-baidu-key="apiKey"]', 'test-ak');
    await page.fill('[data-baidu-key="secretKey"]', 'test-sk');
    await page.click('[data-baidu-test]');
    await page.getByText('连接成功').waitFor({ timeout: 5000 });
    assert.equal(tokenCalls, 1);
    await page.screenshot({ path: path.join(outDir, 'r2-tts-settings.png'), fullPage: true });
  });

  await step('批量下载当前词库发音并写入缓存', async () => {
    await page.click('[data-tts-download-current]');
    await page.getByText('下载当前词库发音').waitFor();
    await page.click('[data-start]');
    await page.locator('.tts-progress-text').waitFor();
    await page.waitForFunction(() => {
      const el = document.querySelector('.tts-progress-text');
      return el && el.textContent.includes('完成');
    }, null, { timeout: 20000 });
    assert.equal(ttsCalls, 4);
    assert.equal((await page.locator('[data-tts-count]').textContent()).trim(), '4');
    await page.screenshot({ path: path.join(outDir, 'r2-download-done.png'), fullPage: true });
  });

  await step('再次下载跳过已缓存，不重复消耗额度', async () => {
    await page.click('[data-tts-download-current]');
    await page.getByText('下载当前词库发音').waitFor();
    await page.click('[data-start]');
    await page.waitForFunction(() => {
      const el = document.querySelector('.tts-progress-text');
      return el && el.textContent.includes('完成');
    }, null, { timeout: 20000 });
    assert.equal(ttsCalls, 4);
  });

  await step('缓存命中时点喇叭不再请求百度', async () => {
    await page.click('[data-action="back"]');
    await page.locator('[data-action="wordlist"]').waitFor();
    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-word').first().waitFor();
    const before = ttsCalls;
    await page.locator('.wl-word').first().click();
    await page.waitForTimeout(800);
    assert.equal(ttsCalls, before);
  });

  let zipPath = '';
  await step('导出 zip 备份：包含音频、不包含密钥', async () => {
    await page.click('[data-action="back"]');
    await page.locator('[data-action="main"]').waitFor();
    await page.click('[data-action="settings"]');
    await page.locator('[data-export]').waitFor();
    await page.click('[data-export]');
    await page.locator('[data-include-tts]').waitFor();
    assert.equal(await page.locator('[data-include-tts]').isChecked(), true);
    assert.equal(await page.locator('[data-include-keys]').isChecked(), false);
    const scroll = page.locator('[data-size]');
    await scroll.waitFor();
    const downloadPromise = page.waitForEvent('download');
    await page.click('.sheet-footer [data-ok]');
    const download = await downloadPromise;
    zipPath = path.join(outDir, 'r2-backup.zip');
    await download.saveAs(zipPath);
    const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
    const backup = JSON.parse(await zip.file('backup.json').async('string'));
    assert.equal(backup.app, 'qibianci');
    assert.equal(backup.kv.some((row) => row.key === 'baiduKeys'), false);
    const index = JSON.parse(await zip.file('tts/index.json').async('string'));
    assert.equal(Object.keys(index).length, 4);
    const mp3s = Object.keys(zip.files).filter((n) => /^tts\/.+\.mp3$/.test(n));
    assert.equal(mp3s.length, 4);
  });

  await step('关闭包含缓存时导出纯 JSON', async () => {
    await page.click('[data-export]');
    await page.locator('[data-include-tts]').waitFor();
    await page.uncheck('[data-include-tts]');
    await page.getByText('纯 JSON').waitFor();
    const downloadPromise = page.waitForEvent('download');
    await page.click('.sheet-footer [data-ok]');
    const download = await downloadPromise;
    const jsonPath = path.join(outDir, 'r2-backup.json');
    await download.saveAs(jsonPath);
    const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    assert.equal(data.app, 'qibianci');
    assert.equal(data.kv.some((row) => row.key === 'baiduKeys'), false);
    assert.equal(data.banks.length, 1);
  });

  await step('新设备导入 zip：词库、音频恢复，播放不联网', async () => {
    const context2 = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      acceptDownloads: true,
    });
    const page2 = await context2.newPage();
    let ttsCalls2 = 0;
    await page2.route('https://tsn.baidu.com/**', async (route) => {
      ttsCalls2 += 1;
      await route.fulfill({ status: 200, contentType: 'audio/mpeg', body: MP3 });
    });
    await page2.goto(`${BASE}#/settings`, { waitUntil: 'networkidle' });
    await page2.locator('#backup-file').waitFor({ state: 'attached' });
    await page2.setInputFiles('#backup-file', zipPath);
    await page2.locator('.sheet-footer [data-ok]').waitFor();
    await page2.click('.sheet-footer [data-ok]');
    await page2.locator('.home-title').waitFor({ timeout: 20000 });
    assert.equal(await page2.locator('.bank-name').textContent(), 'R2发音');
    await page2.click('[data-action="wordlist"]');
    await page2.locator('.wl-row').first().waitFor();
    assert.equal(await page2.locator('.wl-row').count(), 4);
    await page2.locator('.wl-word').first().click();
    await page2.waitForTimeout(800);
    assert.equal(ttsCalls2, 0);
    await page2.evaluate(() => { location.hash = '#/settings'; });
    await page2.locator('[data-tts-count]').waitFor();
    assert.equal((await page2.locator('[data-tts-count]').textContent()).trim(), '4');
    await context2.close();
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
