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
    await page.screenshot({ path: path.join(outDir, 'smoke-r3-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

const WORDS = JSON.stringify(
  ['apple', 'banana', 'cherry', 'dragon', 'eagle'].map((w) => ({ word: w, meaning: '' })),
  null,
  2,
);
const DICT = [
  'word,phonetic,definition,translation,pos',
  'apple,/ˈæpl/,a round fruit,苹果,n',
  'banana,/bəˈnɑːnə/,a long fruit,香蕉,n',
  'cherry,/ˈtʃeri/,a small fruit,樱桃,n',
  'dragon,/ˈdræɡən/,a mythical animal,龙,n',
  'eagle,/ˈiːɡl/,a large bird,鹰,n',
  'forest,/ˈfɒrɪst/,a large area of trees,森林,n',
].join('\n');

async function goHome() {
  await page.evaluate(() => { location.hash = '#/home'; });
  await page.locator('[data-action="main"]').waitFor();
}

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('导入 5 个只有单词、没有释义的词条并建立计划', async () => {
    await page.click('[data-action="import"]');
    await page.locator('#import-text').waitFor();
    await page.fill('#bank-name', 'R3词典');
    await page.setInputFiles('#file-input', {
      name: 'words.json',
      mimeType: 'application/json',
      buffer: Buffer.from(WORDS, 'utf8'),
    });
    await page.getByText('解析 5 条').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.cz-word').waitFor();
    await goHome();
  });

  await step('导入 ECDICT 风格 CSV：自动识别列、解析 6 条写入 6 条', async () => {
    await page.click('[data-action="settings"]');
    await page.locator('[data-dict-import]').waitFor();
    await page.setInputFiles('#dict-file', {
      name: 'ecdict.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(DICT, 'utf8'),
    });
    await page.getByText('已自动识别').waitFor();
    assert.match(await page.locator('.dict-detect').textContent(), /translation/);
    await page.uncheck('[data-only-existing]');
    await page.click('.sheet-footer [data-start]');
    await page.waitForFunction(() => {
      const el = document.querySelector('.dict-progress');
      return el && el.textContent.includes('解析 6 条');
    }, null, { timeout: 15000 });
    assert.match(await page.locator('.dict-progress').textContent(), /写入 6 条.*匹配到你词库里的 5 个词/);
    await page.screenshot({ path: path.join(outDir, 'r3-dict-import.png'), fullPage: true });
    await page.click('.sheet-footer [data-start]');
  });

  await step('词表显示词典音标和释义（词本释义优先）', async () => {
    await goHome();
    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-row').first().waitFor();
    const first = page.locator('.wl-row').first();
    assert.equal((await first.locator('.wl-phonetic').textContent()).trim(), '/ˈæpl/');
    assert.match(await first.locator('.wl-meaning').textContent(), /苹果/);
    await page.screenshot({ path: path.join(outDir, 'r3-wordlist-dict.png'), fullPage: true });
    await page.click('[data-action="back"]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('计划设置里用词典补全，提示补全 5 个词', async () => {
    await page.click('[data-action="plan"]');
    await page.locator('[data-action="fill-dict"]').waitFor();
    await page.click('[data-action="fill-dict"]');
    await page.getByText('已用词典补全 5 个词').waitFor({ timeout: 5000 });
  });

  await step('学习卡显示词典音标，展开释义带词性', async () => {
    await page.locator('[data-action="main"]').waitFor();
    await page.click('[data-action="main"]');
    await page.locator('.cz-word').waitFor();
    assert.equal((await page.locator('.cz-phonetic').textContent()).trim(), '/ˈæpl/');
    await page.click('.cz-reveal');
    await page.locator('.cz-meaning-card').waitFor();
    assert.match(await page.locator('.cz-meaning').textContent(), /苹果/);
    await goHome();
  });

  await step('导入只有 dragon 的新词库，导入阶段用词典补全释义', async () => {
    await page.click('[data-action="import"]');
    await page.locator('#import-text').waitFor();
    await page.fill('#bank-name', 'R3加词');
    await page.fill('#import-text', 'dragon');
    await page.click('[data-action="parse"]');
    await page.getByText('解析 1 条').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.cz-word').waitFor();
    await goHome();
    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-row').first().waitFor();
    assert.equal((await page.locator('.wl-phonetic').first().textContent()).trim(), '/ˈdræɡən/');
    assert.match(await page.locator('.wl-meaning').first().textContent(), /龙/);
  });

  await step('手动 + 加词：自动补词典释义、进最少份、两轨同步', async () => {
    await page.click('[data-add-word]');
    await page.locator('#add-word').waitFor();
    await page.fill('#add-word', 'forest');
    await page.click('.sheet-footer [data-save]');
    await page.getByText('已加入「forest」').waitFor({ timeout: 5000 });
    await page.waitForFunction(() => document.querySelectorAll('.wl-row').length === 2);
    const rows = await page.locator('.wl-row').allTextContents();
    const forestRow = rows.find((t) => t.includes('forest'));
    assert.ok(forestRow, '词表应出现 forest');
    assert.match(forestRow, /森林/);
    assert.match(forestRow, /第1份/);
    await page.screenshot({ path: path.join(outDir, 'r3-manual-add.png'), fullPage: true });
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
