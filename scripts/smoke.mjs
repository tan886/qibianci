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

const browser = await chromium.launch({
  executablePath,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage();
const steps = [];
const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(err.message));

async function step(name, fn) {
  try {
    await fn();
    steps.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (err) {
    steps.push({ name, ok: false, error: err.message });
    console.log(`FAIL ${name}: ${err.message}`);
    await page.screenshot({ path: path.join(outDir, 'smoke-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

const WORDS = `apple 苹果
banana 香蕉
orange 橙子
grape 葡萄
pear 梨
peach 桃子
lemon 柠檬
mango 芒果
give up 放弃
look forward to 期待`;

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('首页空态可进入导入页', async () => {
    await page.getByText('还没有选择词库').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('#import-text').waitFor();
  });

  await step('解析 10 行词表', async () => {
    await page.fill('#bank-name', '阶段3测试');
    await page.fill('#import-text', WORDS);
    await page.click('[data-action="parse"]');
    await page.getByText('解析 10 词').waitFor();
  });

  await step('导入为新词库并分 1 份进入学习页', async () => {
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.cz-word').waitFor();
  });

  await step('第一个词默认收起释义，三个按钮存在', async () => {
    assert.equal(await page.locator('.cz-meaning-card').count(), 0);
    assert.equal(await page.locator('[data-rating="remember"]').count(), 1);
    assert.equal(await page.locator('[data-rating="unfamiliar"]').count(), 1);
    assert.equal(await page.locator('[data-rating="fuzzy"]').count(), 1);
    await page.click('.cz-reveal');
    await page.locator('.cz-meaning-card').waitFor();
  });

  await step('10 词完成第 1+2 遍，进入完成页', async () => {
    for (let i = 0; i < 20; i += 1) {
      await page.click('[data-rating="remember"]');
      await page.waitForTimeout(380);
    }
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    const title = await page.locator('.finish-title').textContent();
    assert.match(title, /本份 10 词学完/);
    await page.screenshot({ path: path.join(outDir, 'stage3-finish.png'), fullPage: true });
  });

  await step('返回首页显示已学完（掌握度仍为 0，因为还没满七遍）', async () => {
    await page.click('[data-home]');
    await page.locator('.chip').waitFor();
    const chip = await page.locator('.chip').textContent();
    assert.match(chip, /已学完/);
    const pct = await page.locator('.mc-percent').textContent();
    assert.match(pct, /0%/);
    const foot = await page.locator('.mc-foot').textContent();
    assert.match(foot, /已掌握 0 词/);
  });

  await step('第二个词库：学习中退出后草稿恢复', async () => {
    await page.click('[data-action="import"]');
    await page.locator('#import-text').waitFor();
    await page.fill('#bank-name', '草稿测试');
    await page.fill('#import-text', 'cat 猫\ndog 狗');
    await page.click('[data-action="parse"]');
    await page.getByText('解析 2 词').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.cz-word').waitFor();

    // 2 词、每组 1 词：学 cat → 复习 cat → 进入 dog
    await page.click('[data-rating="remember"]');
    await page.waitForTimeout(500);
    await page.click('[data-rating="remember"]');
    await page.waitForTimeout(700);
    const nextWord = await page.locator('.cz-word').textContent();
    assert.equal(nextWord.trim(), 'dog');

    await page.goBack();
    await page.waitForTimeout(700);
    await page.locator('[data-action="main"]').waitFor();
    await page.click('[data-action="main"]');
    await page.locator('.cz-word').waitFor();
    const resumed = await page.locator('.cz-word').textContent();
    assert.equal(resumed.trim(), 'dog');
    const toast = await page.locator('#toast').textContent();
    assert.match(toast, /已恢复上次进度/);
    await page.screenshot({ path: path.join(outDir, 'stage3-draft.png'), fullPage: true });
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
