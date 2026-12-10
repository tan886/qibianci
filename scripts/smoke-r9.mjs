import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const BASE = process.env.APP_URL || 'http://127.0.0.1:5173/';
const MP3_B64 = 'SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//OEwAAAAAAAAAAAAEluZm8AAAAPAAAAFwAAAugASkpKSlJSUlJaWlpaWmNjY2Nra2trc3Nzc3N7e3t7hISEhIyMjIyMlJSUlJycnJylpaWlpa2tra21tbW1vb29vb3GxsbGzs7OztbW1tbW3t7e3ufn5+fv7+/v7/f39/f/////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQCoAAAAAAAAALoZnU/cgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//MUxAAAAANIAAAAAExBTUUzLjEwMFVV//MUxAsAAANIAAAAAFVVVVVVVVVVVVVV//MUxBYAAANIAAAAAFVVVVVVVVVVVVVV//MUxCEAAANIAAAAAFVVVVVVVVVVVVVV//MUxCwAAANIAAAAAFVVVVVVVVVVVVVV//MUxDcAAANIAAAAAFVVVVVVVVVVVVVV//MUxEIAAANIAAAAAFVVVVVVVVVVVVVV//MUxE0AAANIAAAAAFVVVVVVVVVVVVVV//MUxFgAAANIAAAAAFVVVVVVVVVVVVVV//MUxGMAAANIAAAAAFVVVVVVVVVVVVVV//MUxG4AAANIAAAAAFVVVVVVVVVVVVVV//MUxHkAAANIAAAAAFVVVVVVVVVVVVVV//MUxIQAAANIAAAAAFVVVVVVVVVVVVVV//MUxI8AAANIAAAAAFVVVVVVVVVVVVVV//MUxJoAAANIAAAAAFVVVVVVVVVVVVVV//MUxKUAAANIAAAAAFVVVVVVVVVVVVVV//MUxLAAAANIAAAAAFVVVVVVVVVVVVVV//MUxLsAAANIAAAAAFVVVVVVVVVVVVVV//MUxMYAAANIAAAAAFVVVVVVVVVVVVVV//MUxNEAAANIAAAAAFVVVVVVVVVVVVVV//MUxNwAAANIAAAAAFVVVVVVVVVVVVVV//MUxOcAAANIAAAAAFVVVVVVVVVVVVVV//MUxPIAAANIAAAAAFVVVVVVVVVVVVVV';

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
  console.log('SKIP: 没有找到 Chromium');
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
await context.addInitScript(() => {
  window.__plays = [];
  class FakeAudio {
    constructor(src) { this.src = src; this.onended = null; this.onerror = null; }
    play() {
      window.__plays.push(this.src);
      setTimeout(() => this.onended && this.onended(), 25);
      return Promise.resolve();
    }
    pause() {}
  }
  window.Audio = FakeAudio;
});
const page = await context.newPage();
const steps = [];
const consoleErrors = [];
let baiduCalls = 0;
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
page.on('pageerror', (err) => consoleErrors.push(err.message));
await page.route('https://aip.baidubce.com/**', (route) => route.fulfill({
  status: 200, contentType: 'application/json',
  body: JSON.stringify({ access_token: 'mock-token', expires_in: 2592000 }),
}));
await page.route('https://tsn.baidu.com/**', (route) => {
  baiduCalls += 1;
  return route.fulfill({ status: 200, contentType: 'audio/mpeg', body: Buffer.from(MP3_B64, 'base64') });
});

async function step(name, fn) {
  try {
    await fn();
    steps.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (err) {
    steps.push({ name, ok: false, error: err.message });
    console.log(`FAIL ${name}: ${err.message}`);
    await page.screenshot({ path: path.join(outDir, 'smoke-r9-fail.png'), fullPage: true }).catch(() => {});
    throw err;
  }
}

async function goHome() {
  await page.evaluate(() => { location.hash = '#/home'; });
  await page.locator('.home-title').waitFor();
}

async function backHome() {
  await page.click('[data-action="back"]');
  await page.locator('.home-title').waitFor();
}

async function importBank(name, content, kind = 'word') {
  await page.evaluate(() => { location.hash = '#/import'; });
  await page.locator('#import-text').waitFor();
  await page.click(kind === 'sentence' ? '[data-bank-kind="sentence"]' : '[data-bank-kind="word"]');
  await page.fill('#bank-name', name);
  if (kind === 'word') {
    await page.setInputFiles('#file-input', {
      name: 'words.json', mimeType: 'application/json',
      buffer: Buffer.from(content, 'utf8'),
    });
    await page.getByText(/解析 \d+ 词/).waitFor();
  } else {
    await page.fill('#import-text', content);
    await page.click('[data-action="parse"]');
    await page.locator('.pair-hint').waitFor();
  }
  await page.click('[data-action="import"]');
  await page.locator('[data-action="main"]').waitFor();
}

const DICT_ROWS = [
  'father,/ˈfɑːðə/,父亲,n.',
  'fathom,/ˈfæðəm/,英寻；理解,n./v.',
  'tell,/tel/,告诉；讲述,v.',
  'make,/meɪk/,制作；使得,v.',
  'friend,/frend/,朋友,n.',
  'carefully,/ˈkeəfəli/,小心地；仔细地,adv.',
  'teacher,/ˈtiːtʃə/,教师,n.',
  'worker,/ˈwɜːkə/,工人,n.',
  'tall,/tɔːl/,高的,adj.',
  'fast,/fɑːst/,快的；快地,adj./adv.',
  'good,/ɡʊd/,好的,adj.',
  'well,/wel/,好地；很好地,adv.',
  'buy,/baɪ/,买；购买,v.',
  'book,/bʊk/,书；书籍,n.',
  'child,/tʃaɪld/,孩子,n.',
  'study,/ˈstʌdi/,学习,v.',
  'bring,/brɪŋ/,带来,v.',
  'candy,/ˈkændi/,糖果,n.',
  'read,/riːd/,阅读,v.',
  'write,/raɪt/,写,v.',
  'see,/siː/,看见,v.',
  'saw,/sɔː/,锯子,n.',
  'find,/faɪnd/,找到,v.',
  'found,/faʊnd/,建立,v.',
];
const DICT = ['word,phonetic,translation,pos', ...DICT_ROWS].join('\n');

async function importDict() {
  await page.click('[data-action="settings"]');
  await page.locator('[data-dict-import]').waitFor();
  await page.setInputFiles('#dict-file', {
    name: 'r9-dict.csv', mimeType: 'text/csv', buffer: Buffer.from(DICT, 'utf8'),
  });
  await page.getByText('已自动识别').waitFor();
  if (await page.locator('[data-only-existing]').isEnabled()) await page.uncheck('[data-only-existing]');
  await page.click('.sheet-footer [data-start]');
  await page.waitForFunction(() => {
    const el = document.querySelector('.dict-progress');
    return el && /解析 \d+ 条/.test(el.textContent) && /写入 \d+ 条/.test(el.textContent);
  }, null, { timeout: 20000 });
  await page.click('.sheet-footer [data-start]');
  await backHome();
}

async function playCount() {
  return page.evaluate(() => window.__plays.length);
}

async function resetPlays() {
  await page.evaluate(() => { window.__plays = []; });
}

async function sheetText() {
  return page.locator('.sentence-word-sheet').innerText();
}

async function closeSheet() {
  await page.click('.sheet-footer [data-close]');
  await page.locator('.sheet-backdrop').waitFor({ state: 'detached' }).catch(() => {});
}

async function clickWord(word) {
  await page.locator('.cz-sentence.answer .cz-word-token', { hasText: new RegExp(`^${word}$`) }).click();
  await page.locator('.sentence-word-sheet .sw-word').waitFor();
  await page.getByText('中文释义', { exact: true }).waitFor({ timeout: 20000 });
}

const SENTENCE = `His father told him to make friends carefully.
他的父亲告诉他要小心地交朋友。`;

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });

  await step('配置百度语音与离线词典', async () => {
    await page.click('[data-action="settings"]');
    await page.fill('[data-baidu-key="apiKey"]', 'baidu-api-key');
    await page.fill('[data-baidu-key="secretKey"]', 'baidu-secret-key');
    await page.click('[data-baidu-test]');
    await page.getByText('百度语音连接成功').waitFor({ timeout: 8000 });
    await backHome();
    await importDict();
  });

  await step('导入句子并进入学习卡', async () => {
    await page.click('.home-tab[data-home-kind="sentence"]');
    await page.waitForTimeout(200);
    await importBank('R9 NLP句子', SENTENCE, 'sentence');
    await page.click('[data-action="main"]');
    if (await page.locator('[data-confirm]').count()) await page.click('[data-confirm]');
    await page.locator('.cz-sentence.prompt').waitFor();
    await page.click('.cz-reveal');
    await page.locator('.cz-sentence.answer').waitFor();
    assert.equal((await page.locator('.cz-sentence.answer').innerText()).trim(), 'His father told him to make friends carefully.');
  });

  await step('father：名词、原型 father、主语中心词，不误配 Fathom', async () => {
    await resetPlays();
    await clickWord('father');
    await page.waitForFunction(() => window.__plays.length >= 1, null, { timeout: 8000 });
    const text = await sheetText();
    for (const value of ['father', '原型 father', '名词', '单数', '父亲', 'father → fathers', '主语中心词', 'His father', '物主限定词', '一般过去时']) {
      assert.ok(text.includes(value), `father 解析应包含 ${value}`);
    }
    assert.ok(!text.includes('Fathom'), 'father 不应匹配 Fathom');
    assert.ok(!text.split('\n').map((s) => s.trim()).includes('原型 fath'), 'father 不应出现错误原型 fath');
    assert.ok(!text.includes('比较级'), 'father 不应被判为比较级');
    assert.equal(await playCount(), 1, '打开 father 应自动播放一次');
    await page.screenshot({ path: path.join(outDir, 'r9-father.png'), fullPage: true });
  });

  await step('told：tell 过去式、谓语、一般过去时、宾补结构', async () => {
    await closeSheet();
    await clickWord('told');
    const text = await sheetText();
    for (const value of ['原型 tell', '动词', '过去式', '谓语', '一般过去时', '间接宾语：him', '宾语补足语：to make friends carefully']) {
      assert.ok(text.includes(value), `told 解析应包含 ${value}`);
    }
  });

  await step('him / make / carefully 的语境作用', async () => {
    await closeSheet();
    await clickWord('him');
    let text = await sheetText();
    assert.ok(text.includes('间接宾语'), 'him 应是间接宾语');
    assert.ok(text.includes('他'), 'him 应有代词中文说明');

    await closeSheet();
    await clickWord('make');
    text = await sheetText();
    assert.ok(text.includes('原型 make'), 'make 应显示原型');
    assert.ok(text.includes('不定式中心动词'), 'make 应是不定式中心动词');
    assert.ok(text.includes('原形'), 'make 应是原形');

    await closeSheet();
    await clickWord('carefully');
    text = await sheetText();
    assert.ok(text.includes('状语'), 'carefully 应是状语');
  });

  await step('整句分析：主谓宾补结构与各成分', async () => {
    await closeSheet();
    await page.click('.cz-grammar-btn');
    await page.locator('.sentence-grammar-sheet').waitFor();
    await page.locator('.sg-pattern').waitFor();
    const text = await page.locator('.sentence-grammar-sheet').innerText();
    for (const value of ['主谓宾补结构', 'His father', 'told', 'him', 'to make friends carefully', '一般过去时']) {
      assert.ok(text.includes(value), `整句分析应包含 ${value}`);
    }
    await page.screenshot({ path: path.join(outDir, 'r9-grammar.png'), fullPage: true });
    await page.click('.sheet-footer [data-close]');
  });

  await step('断网后仍能逐词解析与整句分析', async () => {
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.continue();
      return route.abort();
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(() => { location.hash = '#/home'; });
    await page.locator('.home-title').waitFor();
    await page.click('[data-action="main"]');
    if (await page.locator('[data-confirm]').count()) await page.click('[data-confirm]');
    await page.locator('.cz-sentence.prompt').waitFor();
    await page.click('.cz-reveal');
    await page.locator('.cz-sentence.answer').waitFor();
    await page.locator('.cz-sentence.answer .cz-word-token', { hasText: /^father$/ }).click();
    await page.getByText('中文释义', { exact: true }).waitFor({ timeout: 20000 });
    const text = await sheetText();
    assert.ok(text.includes('父亲'), '断网后 father 仍应显示词典释义');
    assert.ok(text.includes('主语中心词'), '断网后仍应完成语法分析');
    await page.click('.sheet-footer [data-close]');
    await page.click('.cz-grammar-btn');
    await page.locator('.sg-pattern').waitFor();
    assert.ok((await page.locator('.sentence-grammar-sheet').innerText()).includes('主谓宾补结构'));
  });

  console.log(`\nRESULT: ${steps.filter((s) => s.ok).length}/${steps.length} passed`);
  console.log(`COUNTS: baiduAudio=${baiduCalls}`);
  if (consoleErrors.length) {
    console.log(`CONSOLE ERRORS (${consoleErrors.length}):`);
    consoleErrors.slice(0, 8).forEach((e) => console.log(`  - ${e}`));
  } else {
    console.log('CONSOLE ERRORS: none');
  }
} finally {
  await browser.close();
}
