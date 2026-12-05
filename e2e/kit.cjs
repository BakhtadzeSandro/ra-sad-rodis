// What the browser tests share: the built site on a local port, a Chrome to open it in, and the
// list of checks. Chrome is found automatically; set CHROME_PATH to use another one.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist/ra-sad-rodis/browser');
const PACK = path.join(ROOT, 'fixtures/demo-pack.docx');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

// the same security headers the real hosting sends, so a too-strict policy fails here first
const SITE_HEADERS = Object.fromEntries(
  require(path.join(ROOT, 'firebase.json'))
    .hosting.headers.find((h) => h.source === '**')
    .headers.filter((h) => h.key !== 'Strict-Transport-Security')
    .map((h) => [h.key, h.value]),
);

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  const found = candidates.find((p) => p && fs.existsSync(p));
  if (!found) throw new Error('Chrome not found — set CHROME_PATH');
  return found;
}

/** The built site, with every unknown address answered by index.html like the real hosting. */
function serve() {
  if (!fs.existsSync(path.join(DIST, 'index.html')))
    throw new Error('no build in dist/ — run "npm run build" first');
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(DIST, url);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory())
      file = path.join(DIST, 'index.html');
    res.writeHead(200, {
      ...SITE_HEADERS,
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({ base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }),
    ),
  );
}

/** A Chrome whose pages collect their console errors into `errors`. */
async function launch() {
  const browser = await puppeteer.launch({
    executablePath: chromePath(),
    headless: true,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
  const errors = [];
  const open = async (width, height) => {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    // the host's tab asks before it is closed or reloaded in the middle of a game
    page.on('dialog', (d) => void d.accept().catch(() => {}));
    return page;
  };
  return { browser, errors, open };
}

/** `check(name, pass, detail)` prints a line per check; `done()` prints the verdict and exits. */
function checks() {
  let failed = 0;
  const check = (name, pass, detail = '') => {
    if (!pass) failed++;
    console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  };
  const done = () => {
    console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
    process.exit(failed ? 1 : 0);
  };
  return { check, done };
}

const text = (page, sel) =>
  page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);

module.exports = { PACK, serve, launch, checks, text };
