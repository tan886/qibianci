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
    await page.screenshot({ path: path.join(outDir, 'smoke-r4-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

const WORD_BANK = JSON.stringify([
  { word: 'apple', meaning: '苹果' },
  { word: 'banana', meaning: '香蕉' },
], null, 2);

const SENTENCES = `The cat is sleeping.
猫在睡觉。
How are you?
你好吗？
I love apples.
我喜欢苹果。
See you tomorrow.
明天见。`;

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('导入单词库，首页有单词/句子两个 Tab', async () => {
    await page.click('[data-action="import"]');
    await page.locator('#import-text').waitFor();
    await page.fill('#bank-name', '单词库A');
    await page.setInputFiles('#file-input', {
      name: 'words.json',
      mimeType: 'application/json',
      buffer: Buffer.from(WORD_BANK, 'utf8'),
    });
    await page.getByText('解析 2 词').waitFor();
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
    assert.equal(await page.locator('.home-tabs .home-tab').count(), 2);
    assert.match(await page.locator('.home-tab.active').textContent(), /单词/);
    assert.equal(await page.locator('[data-action="selftest"]').count(), 1);
  });

  await step('切到句子 Tab：只列句库，空态提示导入句库', async () => {
    await page.click('.home-tab[data-home-kind="sentence"]');
    await page.locator('.empty-title').waitFor();
    assert.match(await page.locator('.empty-title').textContent(), /还没有句库/);
    assert.match(await page.locator('.home-tab.active').textContent(), /句子/);
    await page.screenshot({ path: path.join(outDir, 'r4-sentence-empty.png'), fullPage: true });
  });

  await step('句子导入：类型默认句子，两行一组自动识别 4 句', async () => {
    await page.click('[data-action="import"]');
    await page.locator('#import-text').waitFor();
    assert.match(await page.locator('.kind-btn.active').textContent(), /句子/);
    assert.equal((await page.locator('#bank-name').inputValue()), '我的句库');
    await page.fill('#import-text', SENTENCES);
    await page.click('[data-action="parse"]');
    await page.locator('.pair-hint').waitFor();
    assert.match(await page.locator('.pair-hint').textContent(), /已按两行一组识别/);
    assert.match(await page.locator('#parse-stats').textContent(), /解析 4 句/);
    assert.equal(await page.locator('.preview .prow').count(), 4);
    await page.screenshot({ path: path.join(outDir, 'r4-sentence-import.png'), fullPage: true });
    await page.click('[data-action="import"]');
    await page.locator('[data-action="main"]').waitFor();
  });

  await step('句子首页：量词变句、隐藏自测、句表入口', async () => {
    assert.equal(await page.locator('.home-tab.active').textContent().then((t) => t.includes('句子')), true);
    assert.equal(await page.locator('[data-action="selftest"]').count(), 0);
    assert.match(await page.locator('.mc-sub').textContent(), /共 4 句/);
    assert.match(await page.locator('[data-action="wordlist"]').textContent(), /句表/);
    await page.screenshot({ path: path.join(outDir, 'r4-sentence-home.png'), fullPage: true });
  });

  await step('句子学习卡：中文提问、英文隐藏，展开后显示英文与发音', async () => {
    await page.click('[data-action="main"]');
    await page.locator('[data-confirm]').waitFor();
    assert.match(await page.locator('[data-hint]').textContent(), /个句/);
    await page.click('[data-confirm]');
    await page.locator('.cz-sentence.prompt').waitFor();
    assert.equal(await page.locator('.cz-phonetic').count(), 0);
    assert.equal(await page.locator('.cz-syllables').count(), 0);
    assert.equal(await page.locator('.st-spell').count(), 0);
    assert.match(await page.locator('.cz-sentence.prompt').textContent(), /猫在睡觉/);
    assert.ok(!(await page.locator('.cz').innerText()).includes('The cat is sleeping.'), '收起态不能出现英文');
    assert.match(await page.locator('.cz-reveal').textContent(), /查看英文答案/);
    await page.click('.cz-reveal');
    await page.locator('.cz-sentence.answer').waitFor();
    assert.match(await page.locator('.cz-sentence.answer').textContent(), /The cat is sleeping\./);
    assert.match(await page.locator('.cz-sentence.prompt').textContent(), /猫在睡觉/);
    assert.equal(await page.locator('.cz-sentence-tools .cz-speaker').count(), 1);
    await page.screenshot({ path: path.join(outDir, 'r4-sentence-card.png'), fullPage: true });
    await page.locator('.cz-sentence.answer').dispatchEvent('click');
    assert.equal(await page.locator('.cz-sentence.answer').count(), 0);
  });

  await step('学完 4 句，完成页量词为句，趋势按句子统计', async () => {
    for (let i = 0; i < 20; i += 1) {
      if (await page.locator('.finish-title').count()) break;
      await page.click('[data-rating="remember"]');
      await page.waitForTimeout(320);
    }
    await page.locator('.finish-title').waitFor({ timeout: 8000 });
    assert.match(await page.locator('.finish-title').textContent(), /4 句学完/);
    await page.click('[data-home]');
    await page.locator('.home-tab.active').waitFor();
    await page.locator('.trend-bubble').waitFor();
    const bubble = await page.locator('.trend-bubble').textContent();
    assert.match(bubble, /新学 4 句/);
    assert.match(bubble, /复习 4 次/);
  });

  await step('句表：句子/译文、无自测、+ 加句、行无音标', async () => {
    await page.click('[data-action="wordlist"]');
    await page.locator('.wl-row').first().waitFor();
    assert.match(await page.locator('.topbar-title').textContent(), /句表/);
    assert.equal(await page.locator('[data-selftest]').count(), 0);
    assert.match(await page.locator('[data-toggle="word"]').textContent(), /句子/);
    assert.match(await page.locator('[data-toggle="meaning"]').textContent(), /译文/);
    assert.equal(await page.locator('.wl-phonetic').count(), 0);
    assert.match(await page.locator('.wl-word').first().textContent(), /The cat is sleeping/);
    await page.click('[data-add-word]');
    await page.locator('#add-word').waitFor();
    assert.match(await page.locator('label[for="add-word"]').textContent(), /英文句子/);
    await page.fill('#add-word', 'Good morning.');
    await page.fill('#add-meaning', '早上好。');
    await page.click('.sheet-footer [data-save]');
    await page.getByText('已加入「Good morning.」').waitFor({ timeout: 5000 });
    await page.waitForFunction(() => document.querySelectorAll('.wl-row').length === 5);
    assert.equal(await page.locator('.home-tabs').count(), 0, '二级页面不应有底部 Tab');
    await page.screenshot({ path: path.join(outDir, 'r4-sentence-list.png'), fullPage: true });
  });

  await step('切回单词 Tab：恢复词库与词量词', async () => {
    await page.click('[data-action="back"]');
    await page.locator('[data-action="main"]').waitFor();
    await page.click('.home-tab[data-home-kind="word"]');
    await page.waitForTimeout(200);
    assert.match(await page.locator('.bank-name').textContent(), /单词库A/);
    assert.match(await page.locator('.home-tab.active').textContent(), /单词/);
    assert.match(await page.locator('.mc-sub').textContent(), /共 2 词/);
    assert.equal(await page.locator('[data-action="selftest"]').count(), 1);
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
