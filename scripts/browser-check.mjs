// 真瀏覽器冒煙測試：dist/ 套上 vercel.json 的標頭來服務。結束碼 0 通過、1 失敗、2 沒辦法跑。
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');

function cannotRun(why) {
  console.log(`NOT RUN: ${why}`);
  process.exit(2);
}

// Playwright 不是專案相依套件；用機器上全域裝好的。
function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    try {
      return require(join(execSync('npm root -g').toString().trim(), 'playwright'));
    } catch {
      return null;
    }
  }
}

const playwright = loadPlaywright();
if (!playwright) cannotRun('找不到 playwright（npm i -g playwright && playwright install chromium）');
if (!existsSync(join(dist, 'index.html'))) cannotRun('沒有 dist/，先 npm run build');

const headers = Object.fromEntries(
  JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')).headers[0].headers.map((h) => [h.key, h.value]),
);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};
const server = createServer((req, res) => {
  const path = normalize(new URL(req.url, 'http://x').pathname);
  const file = join(dist, path === '/' ? 'index.html' : path);
  if (!file.startsWith(dist) || !existsSync(file)) {
    res.writeHead(404, headers).end();
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

let browser;
const executablePath = process.env.PW_CHROMIUM
  ?? (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
try {
  // 沒有 UTF-8 locale 時，Chromium 會把中文下載檔名換成 "download"。
  browser = await playwright.chromium.launch({ executablePath, env: { ...process.env, LANG: 'C.UTF-8' } });
} catch (error) {
  server.close();
  cannotRun(`瀏覽器起不來：${error.message.split('\n')[0]}`);
}

const problems = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'BAD '} ${what}`);
  if (!ok) problems.push(what);
};

async function openPage(width = 390, height = 844, init) {
  const context = await browser.newContext({ viewport: { width, height }, acceptDownloads: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // 字型換成假的：不靠外網，CSP 照樣會檢查這兩個來源。
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({
    contentType: 'text/css',
    body: '@font-face{font-family:"Noto Serif TC";src:url(https://fonts.gstatic.com/stub.woff2)}',
  }));
  await context.route('https://fonts.gstatic.com/**', (route) => route.fulfill({
    contentType: 'font/woff2', body: '', headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP ${event.violatedDirective} ${event.blockedURI}`);
    });
    Math.random = () => 0.5; // 魚都在池心，點角落一定是撒飼料
  });
  if (init) await page.addInitScript(init);
  await page.goto(url, { waitUntil: 'networkidle' });
  return { context, page, errors };
}

const save = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('palm-pond-v1')));
const openPanel = (page) => page.getByRole('button', { name: '半畝塘' }).click();
const openBackup = async (page) => {
  await openPanel(page);
  await page.getByText('換機備份與還原').click();
};
const tapCorner = (page) => page.locator('canvas').click({ position: { x: 60, y: 420 } });

try {
  const newName = '阿福🐟👨‍👩‍👧';
  const a = await openPage();
  check(await a.page.locator('img.pp-bg').evaluate((img) => img.complete && img.naturalWidth > 0), '底圖載入');
  await tapCorner(a.page);
  check((await save(a.page)).fedDays.length === 1, '點水面餵食有記進存檔');

  await openPanel(a.page);
  await a.page.getByRole('button', { name: '小紅' }).click();
  await a.page.getByLabel('新名字').fill(newName);
  await a.page.getByRole('button', { name: '存', exact: true }).click();
  await a.page.reload({ waitUntil: 'networkidle' });
  const kept = await save(a.page);
  check(kept.fish[0].name === newName && kept.fedDays.length === 1, '重新整理後存檔還在');

  await openBackup(a.page);
  await a.page.getByRole('button', { name: '複製池塘紀錄' }).click();
  const code = await a.page.evaluate(() => navigator.clipboard.readText());
  const b = await openPage();
  await openBackup(b.page);
  await b.page.getByPlaceholder('貼上先前備份的紀錄文字').fill(code);
  await b.page.getByRole('button', { name: '匯入還原' }).click();
  const restored = await save(b.page);
  check(restored.fish[0].name === newName && restored.fedDays.length === 1, '備份碼匯出再匯入（含 emoji）');

  await b.page.getByRole('button', { name: '水聲關' }).click();
  const [download] = await Promise.all([
    b.page.waitForEvent('download'),
    b.page.getByRole('button', { name: '拍明信片' }).click(),
  ]);
  check(download.suggestedFilename().endsWith('.png'), `明信片下載 ${download.suggestedFilename()}`);
  check([...a.errors, ...b.errors].length === 0, `沒有 console 錯誤或 CSP 違規 ${[...a.errors, ...b.errors].join(' | ')}`);
  await a.context.close();
  await b.context.close();

  const blocked = await openPage(390, 844, () => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
  });
  await tapCorner(blocked.page);
  check(await blocked.page.locator('.pp-hint').count() === 0 && blocked.errors.length === 0, 'localStorage 被擋也能玩');
  await blocked.context.close();

  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1280, 800]]) {
    const v = await openPage(width, height);
    await openBackup(v.page);
    const outside = await v.page.evaluate(() => {
      const bad = ['.pp-title', '.pp-zoom-button', '.pp-status'].filter((selector) => {
        const box = document.querySelector(selector).getBoundingClientRect();
        return box.left < 0 || box.right > window.innerWidth;
      });
      const panel = document.querySelector('.pp-status');
      if (document.documentElement.scrollWidth > window.innerWidth) bad.push('document');
      if (panel.scrollWidth > panel.clientWidth) bad.push('.pp-status 內部');
      return bad;
    });
    check(outside.length === 0 && v.errors.length === 0, `寬 ${width} 沒有水平溢出 ${outside.join(' ')} ${v.errors.join(' | ')}`);
    await v.context.close();
  }

  // 拖出畫面外放開（桌機，畫面置中、兩側有空白）
  const d = await openPage(1280, 800);
  const transform = () => d.page.locator('.pp-zoom').evaluate((el) => el.style.transform);
  await d.page.getByRole('button', { name: '放大' }).click();
  await d.page.mouse.move(640, 500);
  await d.page.mouse.down();
  await d.page.mouse.move(600, 480, { steps: 4 });
  await d.page.mouse.move(100, 480, { steps: 4 });
  await d.page.mouse.up();
  const left = await transform();
  await d.page.mouse.move(700, 300, { steps: 4 });
  check(await transform() === left, '拖出畫面放開後不會黏著平移');
  await d.context.close();
} catch (error) {
  check(false, error.message);
} finally {
  await browser.close();
  server.close();
}
process.exit(problems.length ? 1 : 0);
