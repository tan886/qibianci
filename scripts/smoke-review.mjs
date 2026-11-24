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
    await page.screenshot({ path: path.join(outDir, 'smoke-review-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

async function addOffset(label) {
  await page.click('[data-action="settings"]');
  await page.locator('details.dev-card summary').click();
  await page.getByRole('button', { name: label, exact: true }).click();
  await page.waitForTimeout(300);
  await page.click('[data-action="back"]');
  await page.locator('[data-action="main"]').waitFor();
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

  await step('导入 10 词并完成第 1+2 遍', async () => {
    await page.click('[data-action="import"]');
    await page.fill('#bank-name', '阶段4测试');
    await page.fill('#import-text', WORDS);
    await page.click('[data-action="parse"]');
    await page.getByText('解析 10 词').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.cz-word').waitFor();
    for (let i = 0; i < 20; i += 1) {
      await page.click('[data-rating="remember"]');
      await page.waitForTimeout(360);
    }
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    await page.click('[data-home]');
    await page.locator('.chip').waitFor();
  });

  await step('时间偏移 +30 分钟 → 首页出现到期角标与待复习条', async () => {
    await addOffset('+30 分钟');
    await page.getByText('时间偏移中：+30 分钟').waitFor();
    await page.locator('.due-badge').waitFor();
    assert.equal((await page.locator('.due-badge').textContent()).trim(), '10');
    const bar = await page.locator('.due-bar').textContent();
    assert.match(bar, /1 份待复习|10 词/);
    await page.screenshot({ path: path.join(outDir, 'stage4-due.png'), fullPage: true });
  });

  await step('待复习列表 → 进入真实复习页并可回看', async () => {
    await page.click('[data-action="due"]');
    await page.locator('[data-review]').waitFor();
    const listText = await page.locator('.review-page').textContent();
    assert.match(listText, /份待复习/);
    await page.click('[data-review]');
    await page.locator('.cz-word').waitFor();

    // 先答一个词，制造一个可回看的“更早的词”
    await page.click('[data-rating="remember"]');
    await page.waitForTimeout(450);
    await page.click('.cz-prev');
    await page.locator('.cz-notches').waitFor();
    assert.equal(await page.locator('.cz-notch').count(), 7);
    assert.equal(await page.locator('.cz-back').textContent(), '回到当前词');
    await page.screenshot({ path: path.join(outDir, 'stage4-peek.png'), fullPage: true });
    await page.click('.cz-back');
    await page.locator('[data-rating="remember"]').waitFor();

    // 剩余 9 个词
    for (let i = 0; i < 9; i += 1) {
      await page.click('[data-rating="remember"]');
      await page.waitForTimeout(360);
    }
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    const title = await page.locator('.finish-title').textContent();
    assert.match(title, /今日打卡成功/);
    const stat = page.locator('.done-stat');
    assert.match(await stat.textContent(), /今日已学 10 个词\/句/);
    await page.screenshot({ path: path.join(outDir, 'stage4-done.png'), fullPage: true });
    await page.click('[data-home]');
  });

  await step('时间偏移 +12 小时 → 第二轮复习点 ✓ 已认识', async () => {
    await addOffset('+12 小时');
    await page.locator('.due-badge').waitFor();
    await page.click('[data-action="due"]');
    await page.locator('[data-review]').waitFor();
    await page.click('[data-review]');
    await page.locator('.cz-word').waitFor();
    await page.click('.st-known');
    await page.getByText('已归入我认识的词').waitFor();
    await page.goto(`${BASE}#/home`);
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('重置时间偏移 → 等待态与提前复习', async () => {
    await page.click('[data-action="settings"]');
    await page.locator('details.dev-card summary').click();
    await page.getByRole('button', { name: '重置', exact: true }).click();
    await page.waitForTimeout(300);
    await page.click('[data-action="back"]');
    await page.locator('[data-action="due"]').waitFor();
    const bar = await page.locator('.due-bar').textContent();
    assert.match(bar, /暂无到期复习/);
    await page.click('[data-action="due"]');
    await page.locator('.review-page').waitFor();
    const summary = await page.locator('.review-summary').textContent();
    assert.match(summary, /暂无到期/);
    await page.click('[data-review]');
    await page.locator('.cz-word').waitFor();
    await page.screenshot({ path: path.join(outDir, 'stage4-early.png'), fullPage: true });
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
