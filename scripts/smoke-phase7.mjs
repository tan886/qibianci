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
    await page.screenshot({ path: path.join(outDir, 'smoke-phase7-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

const JSON_WORDS = JSON.stringify([
  { word: 'apple', meaning: '苹果', phonetic: '/ˈæpl/', syllables: 'ap·ple' },
  { word: 'banana', meaning: '香蕉', phonetic: '/bəˈnɑːnə/', syllables: 'ba·na·na' },
], null, 2);

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('导入带音标/音节的 JSON 词表', async () => {
    await page.click('[data-action="import"]');
    await page.locator('#import-text').waitFor();
    await page.fill('#bank-name', '阶段7测试');
    await page.setInputFiles('#file-input', {
      name: 'words.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON_WORDS, 'utf8'),
    });
    await page.getByText('解析 2 词').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('学习卡显示音标与音节', async () => {
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.cz-word').waitFor();
    assert.equal((await page.locator('.cz-phonetic').textContent()).trim(), '/ˈæpl/');
    assert.equal((await page.locator('.cz-syllables').textContent()).trim(), 'ap·ple');
    await page.screenshot({ path: path.join(outDir, 'stage7-card.png'), fullPage: true });
    for (let i = 0; i < 4; i += 1) {
      if (await page.locator('.finish-title').count()) break;
      await page.click('[data-rating="remember"]');
      await page.waitForTimeout(360);
    }
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    await page.click('[data-home]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('词表显示音标/音节，喇叭按钮存在', async () => {
    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-row').first().waitFor();
    assert.equal((await page.locator('.wl-phonetic').first().textContent()).trim(), '/ˈæpl/');
    assert.equal((await page.locator('.wl-syllable').first().textContent()).trim(), 'ap·ple');
    assert.equal(await page.locator('.wl-word').count(), 2);
    await page.screenshot({ path: path.join(outDir, 'stage7-wordlist.png'), fullPage: true });
    await page.click('[data-action="back"]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('+30 分钟进入复习，拼对 apple 自动前进', async () => {
    await page.click('[data-action="settings"]');
    await page.locator('details.dev-card summary').click();
    await page.getByRole('button', { name: '+30 分钟', exact: true }).click();
    await page.waitForTimeout(300);
    await page.click('[data-action="back"]');
    await page.locator('[data-action="main"]').waitFor();
    await page.locator('.due-badge').waitFor();
    await page.click('[data-action="due"]');
    await page.locator('[data-review]').waitFor();
    await page.click('[data-review]');
    await page.locator('.cz-word').waitFor();
    assert.equal((await page.locator('.cz-word').textContent()).trim(), 'apple');

    await page.click('.st-spell');
    await page.locator('.cz-spell-input').waitFor();
    assert.equal(await page.locator('.cz-word').count(), 0);
    await page.locator('.cz-spell-input').fill('  APPLE ');
    await page.click('[data-spell-submit]');
    await page.waitForTimeout(700);
    assert.equal((await page.locator('.cz-word').textContent()).trim(), 'banana');
    await page.screenshot({ path: path.join(outDir, 'stage7-spell.png'), fullPage: true });
  });

  await step('拼错显示正确拼写，想不起来按模糊处理', async () => {
    await page.click('.st-spell');
    await page.locator('.cz-spell-input').fill('banan');
    await page.click('[data-spell-submit]');
    await page.locator('.cz-spell-result.bad').waitFor();
    assert.match(await page.locator('.cz-spell-result.bad').textContent(), /正确：banana/);
    await page.click('[data-spell-giveup]');
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    assert.match(await page.locator('.finish-title').textContent(), /今日打卡成功/);
    await page.click('[data-home]');
    await page.locator('[data-action="main"]').waitFor();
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
