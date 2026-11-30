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
  acceptDownloads: true,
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
    await page.screenshot({ path: path.join(outDir, 'smoke-phase6-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

async function openSettings() {
  await page.click('[data-action="settings"]');
  await page.locator('.settings-page').waitFor();
}

async function backHome() {
  await page.click('[data-action="back"]');
  await page.locator('[data-action="main"]').waitFor();
}

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('导入 2 词并在设置里把每日目标改为 1', async () => {
    await page.click('[data-action="import"]');
    await page.fill('#bank-name', '阶段6测试');
    await page.fill('#import-text', 'cat 猫\ndog 狗');
    await page.click('[data-action="parse"]');
    await page.getByText('解析 2 词').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
    await openSettings();
    await page.locator('[data-setting="dailyGoal"]').fill('1');
    await page.locator('[data-setting="dailyGoal"]').dispatchEvent('change');
    await page.waitForTimeout(250);
    await backHome();
  });

  await step('学完 2 词：完成页出现连续打卡 1 天', async () => {
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    await page.click('[data-confirm]');
    await page.locator('.cz-word').waitFor();
    for (let i = 0; i < 4; i += 1) {
      if (await page.locator('.finish-title').count()) break;
      await page.click('[data-rating="remember"]');
      await page.waitForTimeout(360);
    }
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    const today = await page.locator('.finish-today').textContent();
    assert.match(today, /连续打卡 1 天/);
    assert.match(today, /今日已学 2 个词\/句/);
    await page.screenshot({ path: path.join(outDir, 'stage6-checkin.png'), fullPage: true });
    await page.click('[data-home]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('首页出现学习趋势，可切 7/30 天', async () => {
    await page.locator('.trend-card').waitFor();
    assert.ok(await page.locator('.trend-bar').count() > 0);
    if (!(await page.locator('.trend-bubble').count())) {
      await page.locator('.trend-col').last().click();
    }
    await page.locator('.trend-bubble').waitFor();
    assert.match(await page.locator('.trend-bubble').textContent(), /新学 2/);
    await page.click('[data-trend="30"]');
    await page.locator('.trend-chart-area.dense').waitFor();
    await page.screenshot({ path: path.join(outDir, 'stage6-trend.png'), fullPage: true });
    await page.click('[data-trend="7"]');
    await page.locator('.trend-chart-area').first().waitFor();
  });

  await step('+30 分钟复习 2 词：完成页连续打卡', async () => {
    await openSettings();
    await page.locator('details.dev-card summary').click();
    await page.getByRole('button', { name: '+30 分钟', exact: true }).click();
    await page.waitForTimeout(300);
    await backHome();
    await page.locator('.due-badge').waitFor();
    await page.click('[data-action="due"]');
    await page.locator('[data-review]').waitFor();
    await page.click('[data-review]');
    await page.locator('.cz-word').waitFor();
    for (let i = 0; i < 3; i += 1) {
      if (await page.locator('.finish-title').count()) break;
      await page.click('[data-rating="remember"]');
      await page.waitForTimeout(360);
    }
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    const streak = await page.locator('.done-streak').textContent();
    assert.match(streak, /连续打卡 1 天/);
    await page.click('[data-home]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('设置：复习提醒开关在浏览器给出提示', async () => {
    await openSettings();
    const reminderRow = page.locator('.setting-row').filter({ has: page.locator('[data-setting="reminder"]') });
    await reminderRow.locator('.switch-track').click();
    await page.getByText('APK 内会在每天 20:00 提醒').waitFor();
    await reminderRow.locator('.switch-track').click();
    await page.waitForTimeout(200);
    await backHome();
  });

  await step('导出备份 → 导入备份 round trip', async () => {
    await openSettings();
    await page.click('[data-export]');
    await page.locator('[data-include-tts]').waitFor();
    await page.uncheck('[data-include-tts]');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('.sheet-footer [data-ok]'),
    ]);
    const filePath = await download.path();
    const json = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    assert.equal(json.app, 'qibianci');
    assert.equal(json.banks.length, 1);
    assert.equal(json.tracks.length, 1);
    assert.ok(json.kv.some((row) => row.key === 'checkins'));
    console.log(`  backup: ${json.banks[0].name}, tracks=${json.tracks.length}, kv=${json.kv.length}`);

    await page.click('[data-import]');
    await page.setInputFiles('#backup-file', filePath);
    await page.locator('[data-ok]').waitFor();
    await page.click('[data-ok]');
    await page.locator('[data-action="main"]').waitFor({ timeout: 8000 });
    const bank = await page.locator('.bank-name').textContent();
    assert.match(bank, /阶段6测试/);
    await page.screenshot({ path: path.join(outDir, 'stage6-backup.png'), fullPage: true });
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
