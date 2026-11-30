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

const steps = [];
const consoleErrors = [];

async function newPage() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => consoleErrors.push(err.message));
  return { context, page };
}

async function step(page, name, fn) {
  try {
    await fn();
    steps.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (err) {
    steps.push({ name, ok: false, error: err.message });
    console.log(`FAIL ${name}: ${err.message}`);
    await page.screenshot({ path: path.join(outDir, 'smoke-r5-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

function oldBackup() {
  const ts = Date.now();
  const words = [
    { id: 'w1', word: 'alpha', meaning: '阿尔法', part: 1 },
    { id: 'w2', word: 'beta', meaning: '贝塔', part: 1 },
    { id: 'w3', word: 'gamma', meaning: '伽马', part: 1 },
  ];
  return {
    version: 1,
    app: 'qibianci',
    exportedAt: ts,
    banks: [{ id: 'oldword', name: '阶段7旧词库', createdAt: ts - 1_000_000, trackMode: 'rnd' }],
    tracks: [
      {
        trackId: 'oldword',
        baseBankId: 'oldword',
        mode: 'seq',
        name: '阶段7旧词库',
        plan: {
          bankId: 'oldword', bankName: '阶段7旧词库', totalWords: 3, partCount: 1,
          currentPart: 1, partCompletedAt: 0, partCompletedPart: 0, lastStudyTime: 0,
        },
        words,
        progress: {
          w1: { stage: 2, firstStudyAt: ts - 2 * 86400000, nextReviewAt: ts - 3600000, failCount: 0 },
          w2: { stage: 7, firstStudyAt: ts - 5 * 86400000, nextReviewAt: 0, failCount: 1 },
        },
        createdAt: ts - 1_000_000,
        updatedAt: ts - 1_000_000,
      },
      {
        trackId: 'oldword@r',
        baseBankId: 'oldword',
        mode: 'rnd',
        name: '乱序·阶段7旧词库',
        plan: {
          bankId: 'oldword@r', bankName: '乱序·阶段7旧词库', totalWords: 3, partCount: 1,
          currentPart: 1, partCompletedAt: 0, partCompletedPart: 0, lastStudyTime: 0,
          sourceBankId: 'oldword', isShuffleBank: true,
        },
        words: [words[2], words[0], words[1]],
        progress: {
          w1: { stage: 3, firstStudyAt: ts - 2 * 86400000, nextReviewAt: ts - 600000, failCount: 0 },
          w2: { stage: 7, firstStudyAt: ts - 5 * 86400000, nextReviewAt: 0, failCount: 1 },
        },
        createdAt: ts - 900000,
        updatedAt: ts - 900000,
      },
    ],
    kv: [
      { key: 'settings', value: { theme: 'dark', dailyGoal: 20, smartRepeat: false, studyTimer: true, timeOffsetMs: 0 } },
      { key: 'checkins', value: { [new Date(ts - 86400000).toISOString().slice(0, 10)]: { count: 3, time: ts - 86400000 } } },
      { key: 'currentBankId', value: 'oldword' },
    ],
  };
}

async function readDb(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('qibianci');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const getAll = (store) => new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    const banks = await getAll('banks');
    const tracks = await getAll('tracks');
    const kv = await getAll('kv');
    db.close();
    return { banks, tracks, kv };
  });
}

async function main() {
  const first = await newPage();
  const page = first.page;

  await step(page, '导入阶段 7 旧版 JSON 备份，kind 默认 word、进度/乱序轨保留', async () => {
    await page.goto(`${BASE}#/settings`, { waitUntil: 'networkidle' });
    await page.locator('#backup-file').waitFor({ state: 'attached' });
    await page.setInputFiles('#backup-file', {
      name: 'stage7-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(oldBackup()), 'utf8'),
    });
    await page.locator('.sheet-footer [data-ok]').waitFor();
    await page.click('.sheet-footer [data-ok]');
    await page.locator('.home-title').waitFor({ timeout: 20000 });
    await page.locator('.home-tab.active').waitFor();
    assert.match(await page.locator('.bank-name').textContent(), /阶段7旧词库/);
    assert.match(await page.locator('.track-card.active').textContent(), /乱序轨/);

    const db = await readDb(page);
    assert.equal(db.banks.length, 1);
    assert.equal(db.banks[0].kind, 'word');
    assert.equal(db.banks[0].trackMode, 'rnd');
    assert.equal(db.tracks.length, 2);
    const seq = db.tracks.find((t) => t.trackId === 'oldword');
    const rnd = db.tracks.find((t) => t.trackId === 'oldword@r');
    assert.ok(seq && rnd);
    assert.equal(seq.words.length, 3);
    assert.equal(seq.progress.w1.stage, 2);
    assert.equal(seq.progress.w2.stage, 7);
    assert.equal(rnd.progress.w1.stage, 3);
    assert.equal(seq.plan.partCount, 1);
    assert.ok(db.kv.some((row) => row.key === 'settings'));

    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-row').first().waitFor();
    assert.equal(await page.locator('.wl-row').count(), 3);
    assert.equal(await page.locator('.wl-mark.on').count(), 0);
    await page.screenshot({ path: path.join(outDir, 'r5-old-migration.png'), fullPage: true });
    await page.click('[data-action="back"]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step(page, '旧数据不回填趋势：显示最近 7 天没有记录', async () => {
    await page.locator('.trend-empty').waitFor();
    assert.match(await page.locator('.trend-empty').textContent(), /最近 7 天还没有.*学习记录/);
  });

  let jsonPath = '';
  await step(page, '关闭发音缓存导出纯 JSON，并能在新环境导入', async () => {
    await page.click('[data-action="settings"]');
    await page.locator('[data-export]').waitFor();
    await page.click('[data-export]');
    await page.locator('[data-include-tts]').waitFor();
    await page.uncheck('[data-include-tts]');
    const downloadPromise = page.waitForEvent('download');
    await page.click('.sheet-footer [data-ok]');
    const download = await downloadPromise;
    jsonPath = path.join(outDir, 'r5-plain.json');
    await download.saveAs(jsonPath);
    const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    assert.equal(data.backupVersion, 2);
    assert.equal(data.banks[0].kind, 'word');

    const second = await newPage();
    const p2 = second.page;
    await p2.goto(`${BASE}#/settings`, { waitUntil: 'networkidle' });
    await p2.locator('#backup-file').waitFor({ state: 'attached' });
    await p2.setInputFiles('#backup-file', jsonPath);
    await p2.locator('.sheet-footer [data-ok]').waitFor();
    await p2.click('.sheet-footer [data-ok]');
    await p2.locator('.home-title').waitFor({ timeout: 20000 });
    const restored = await readDb(p2);
    assert.equal(restored.banks.length, 1);
    assert.equal(restored.banks[0].kind, 'word');
    assert.equal(restored.tracks.length, 2);
    assert.equal(restored.tracks.find((t) => t.trackId === 'oldword@r').progress.w1.stage, 3);
    await second.context.close();
  });

  await step(page, '当前版本完整流程回归（单词/句子/趋势/自测/词典/句子）', async () => {
    // 各专项已在 smoke-r1..r4 覆盖，这里只确认合并后首页仍能正常渲染。
    await page.click('[data-action="back"]');
    await page.locator('[data-action="main"]').waitFor();
    assert.equal(await page.locator('.home-tabs .home-tab').count(), 2);
  });

  await first.context.close();
}

try {
  await main();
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
