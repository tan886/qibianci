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
    await page.screenshot({ path: path.join(outDir, 'smoke-r1-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

const WORDS = JSON.stringify(
  ['apple', 'banana', 'cherry', 'dragon', 'eagle', 'forest', 'garden', 'harbor'].map((w, i) => ({
    word: w,
    meaning: `释义${i + 1}`,
  })),
  null,
  2,
);

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('导入 8 个词并开始学习', async () => {
    await page.click('[data-action="import"]');
    await page.locator('#import-text').waitFor();
    await page.fill('#bank-name', 'R1测试');
    await page.setInputFiles('#file-input', {
      name: 'words.json',
      mimeType: 'application/json',
      buffer: Buffer.from(WORDS, 'utf8'),
    });
    await page.getByText('解析 8 条').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.cz-word').waitFor();
  });

  await step('第一遍首词也收起，释义原位替换且不推动单词', async () => {
    assert.equal(await page.locator('.cz-meaning-card').count(), 0);
    assert.equal(await page.locator('.cz-reveal').count(), 1);
    const wordBefore = await page.locator('.cz-word').boundingBox();
    const reveal = await page.locator('.cz-reveal').boundingBox();
    await page.click('.cz-reveal');
    await page.locator('.cz-meaning-card').waitFor();
    const wordAfter = await page.locator('.cz-word').boundingBox();
    const meaning = await page.locator('.cz-meaning-card').boundingBox();
    assert.ok(Math.abs(wordBefore.y - wordAfter.y) < 1, `单词纵向移动了 ${wordAfter.y - wordBefore.y}`);
    assert.ok(Math.abs(wordBefore.x - wordAfter.x) < 1, '单词横向移动了');
    assert.ok(Math.abs(reveal.y - meaning.y) < 1, `释义顶边应等于虚线框顶边：${reveal.y} vs ${meaning.y}`);
    assert.ok(Math.abs(reveal.width - meaning.width) < 1, '释义卡宽度应等于虚线框宽度');
    await page.click('.cz-meaning-card');
    await page.locator('.cz-reveal').waitFor();
    const wordBack = await page.locator('.cz-word').boundingBox();
    assert.ok(Math.abs(wordBefore.y - wordBack.y) < 1, '收回后单词位置变了');
  });

  await step('学完一份（第 1 遍 + 第 2 遍）', async () => {
    for (let i = 0; i < 40; i += 1) {
      if (await page.locator('.finish-title').count()) break;
      await page.click('[data-rating="remember"]');
      await page.waitForTimeout(320);
    }
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    assert.match(await page.locator('.finish-title').textContent(), /8 词学完/);
    await page.click('[data-home]');
    await page.locator('[data-action="main"]').waitFor();
  });

  const bubbleBefore = { text: '' };

  await step('趋势图默认选中今天，计数为新学 8 / 复习 8', async () => {
    await page.locator('.trend-bubble').waitFor();
    const text = await page.locator('.trend-bubble').textContent();
    assert.match(text, /今天/);
    assert.match(text, /新学 8 词/);
    assert.match(text, /复习 8 次/);
    assert.match(text, /共 16/);
    assert.equal(await page.locator('.trend-col').count(), 7);
    assert.equal(await page.locator('.trend-yaxis span').count(), 4);
    bubbleBefore.text = text;
  });

  await step('点击柱子切换气泡，点空白消失', async () => {
    await page.locator('.trend-col').first().click();
    assert.match(await page.locator('.trend-bubble').textContent(), /共 0/);
    await page.locator('.trend-col').first().click();
    assert.equal(await page.locator('.trend-bubble').count(), 0);
    await page.locator('.trend-title').click();
    assert.equal(await page.locator('.trend-bubble').count(), 0);
    await page.locator('.trend-col').last().click();
    await page.locator('.trend-bubble').waitFor();
  });

  await step('切换 30 天只显示选中柱的数值', async () => {
    await page.click('[data-trend="30"]');
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.trend-col').count(), 30);
    assert.equal(await page.locator('.trend-value').count(), 1);
    await page.locator('.trend-col').nth(10).click();
    await page.locator('.trend-bubble').waitFor();
    assert.equal(await page.locator('.trend-value').count(), 1);
  });

  await step('极速自测 5 题结算，且不增加复习计数', async () => {
    await page.click('[data-action="selftest"]');
    await page.locator('.st-stem').waitFor();
    assert.equal(await page.locator('.st-option').count(), 4);
    assert.match(await page.locator('.st-count').textContent(), /1\/5/);
    for (let i = 0; i < 5; i += 1) {
      await page.locator('.st-option').first().click();
      await page.waitForTimeout(1100);
    }
    await page.locator('.st-score').waitFor({ timeout: 5000 });
    assert.match(await page.locator('.st-score').textContent(), /\/ 5/);
    await page.screenshot({ path: path.join(outDir, 'r1-selftest.png'), fullPage: true });
    await page.click('[data-home]');
    await page.locator('[data-action="main"]').waitFor();
    await page.locator('.trend-col').last().click();
    await page.locator('.trend-bubble').waitFor();
    const text = await page.locator('.trend-bubble').textContent();
    assert.match(text, /复习 8 次/, '自测不应增加复习计数');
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
