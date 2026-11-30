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
    await page.screenshot({ path: path.join(outDir, 'smoke-phase5-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

async function seedStage7() {
  await page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('qibianci');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('tracks', 'readwrite');
      const store = tx.objectStore('tracks');
      const req = store.getAll();
      req.onsuccess = () => {
        const track = req.result.find((t) => !String(t.trackId).includes('@r'));
        track.progress = track.progress || {};
        const ts = Date.now();
        for (const w of track.words.slice(0, 2)) {
          track.progress[w.id] = {
            ...(track.progress[w.id] || {}),
            stage: 7,
            firstStudyAt: ts - 8 * 86_400_000,
            nextReviewAt: 0,
            modifiedAt: ts,
          };
        }
        store.put(track);
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    });
  });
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

  await step('导入 10 词并完成学习', async () => {
    await page.click('[data-action="import"]');
    await page.fill('#bank-name', '阶段5测试');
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
      await page.waitForTimeout(340);
    }
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    await page.click('[data-home]');
    await page.locator('.chip').waitFor();
  });

  await step('词表：标记、筛选、搜索、显示开关', async () => {
    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-row').first().waitFor();
    assert.equal(await page.locator('.wl-row').count(), 10);
    await page.locator('[data-mark]').first().click();
    await page.waitForTimeout(300);
    assert.match(await page.locator('[data-mark]').first().textContent(), /已在难词本/);
    await page.click('[data-tab="marked"]');
    assert.equal(await page.locator('.wl-row').count(), 1);
    await page.click('[data-tab="all"]');
    await page.fill('#wl-search', 'apple');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.wl-row').count(), 1);
    await page.fill('#wl-search', '');
    await page.click('[data-toggle="meaning"]');
    assert.equal(await page.locator('.wl-meaning').count(), 0);
    await page.click('[data-toggle="meaning"]');
    await page.screenshot({ path: path.join(outDir, 'stage5-wordlist.png'), fullPage: true });
    await page.click('[data-action="back"]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('速刷：不熟触发再刷一次', async () => {
    await page.click('[data-action="quickbrush"]');
    await page.locator('.qb-word').waitFor();
    const before = await page.locator('.qb-count').textContent();
    await page.click('[data-unfamiliar]');
    await page.getByText('再刷一次').waitFor();
    await page.click('[data-next]');
    await page.waitForTimeout(200);
    assert.ok(await page.locator('.qb-word').textContent());
    assert.notEqual(before, await page.locator('.qb-count').textContent());
    await page.click('[data-action="back"]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('标记第二个词并进入难词本直接复习', async () => {
    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-row').first().waitFor();
    await page.locator('[data-mark]').nth(1).click();
    await page.waitForTimeout(300);
    await page.goto(`${BASE}#/review-list`);
    await page.locator('.review-page').waitFor();
    await page.click('[data-more]');
    await page.click('[data-hard]');
    await page.locator('.sheet').waitFor();
    await page.click('[data-start]');
    await page.locator('.cz-word').waitFor();
    await page.click('[data-rating="remember"]');
    await page.waitForTimeout(350);
    await page.click('[data-rating="unfamiliar"]');
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    assert.match(await page.locator('.finish-title').textContent(), /难词本复习完成/);
    const summary = await page.locator('.muted').textContent();
    assert.match(summary, /共 2 词 · 认识 1 · 不认识 1/);
    await page.locator('.sheet').waitFor({ timeout: 4000 });
    assert.match(await page.locator('.sheet-title').textContent(), /还有难词没攻克/);
    await page.click('[data-close]');
    await page.screenshot({ path: path.join(outDir, 'stage5-hard.png'), fullPage: true });
    await page.click('[data-home]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('自主复习：stage 7 的词可再巩固', async () => {
    await seedStage7();
    await page.reload();
    await page.locator('[data-action="main"]').waitFor();
    await page.goto(`${BASE}#/review-list`);
    await page.locator('.review-page').waitFor();
    await page.click('[data-more]');
    await page.click('[data-free]');
    await page.locator('[data-part]').first().waitFor();
    await page.locator('[data-part]').first().click();
    await page.locator('.cz-word').waitFor();
    for (let i = 0; i < 3; i += 1) {
      if (await page.locator('.finish-title').count()) break;
      await page.click('[data-rating="remember"]');
      await page.waitForTimeout(400);
    }
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    assert.match(await page.locator('.finish-title').textContent(), /本份已再巩固一遍/);
    await page.screenshot({ path: path.join(outDir, 'stage5-free.png'), fullPage: true });
    await page.click('[data-home]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('难词本生成独立词本并进入第 1 遍', async () => {
    await page.goto(`${BASE}#/review-list`);
    await page.locator('.review-page').waitFor();
    await page.click('[data-more]');
    await page.click('[data-hard]');
    await page.locator('.sheet').waitFor();
    await page.click('[data-generate]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.empty-title').waitFor({ timeout: 8000 });
    assert.match(await page.locator('.empty-title').textContent(), /难词本已生成/);
    await page.click('[data-study]');
    await page.locator('.cz-word').waitFor();
    await page.click('.cz-reveal');
    await page.locator('.cz-meaning-card').waitFor();
    await page.screenshot({ path: path.join(outDir, 'stage5-generated.png'), fullPage: true });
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
