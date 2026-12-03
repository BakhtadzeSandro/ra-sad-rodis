// A whole game in a real browser, in demo mode (no network: tabs sync through localStorage).
// Host uploads the demo pack, a player joins, every question is played to the end screen, and
// halfway through another "device" takes the game over with the host link.
//
//   npm run e2e            builds the app, then runs this
//   node e2e/game.cjs      runs against the existing build in dist/
//
// Chrome is found automatically; set CHROME_PATH to use another one.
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

const LABEL = {
  startTimer: 'წუთის დაწყება',
  reveal: 'პასუხის ჩვენება',
  revealNow: 'პასუხის ჩვენება ახლავე',
  next: 'შემდეგი კითხვა',
  nextPart: 'შემდეგი ნაწილი',
  finish: 'თამაშის დასრულება',
};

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

let failed = 0;
function check(name, pass, detail = '') {
  if (!pass) failed++;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}

(async () => {
  const site = await serve();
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
  const text = (page, sel) =>
    page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);
  /** The session exactly as stored — what any player's browser can read. */
  const stored = (page) =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('rsr:session:'));
      return JSON.parse(localStorage.getItem(key));
    });
  const press = async (page, label) => {
    await page.bringToFront();
    await page.waitForFunction(
      (l) => {
        const button = [...document.querySelectorAll('app-host-bar .actions .hb')].find(
          (b) => b.textContent.trim() === l && !b.disabled,
        );
        button?.click();
        return !!button;
      },
      { timeout: 15000 },
      label,
    );
  };
  const phase = (page, wanted) =>
    page.waitForFunction(
      (w) => {
        const key = Object.keys(localStorage).find((k) => k.startsWith('rsr:session:'));
        const s = JSON.parse(localStorage.getItem(key));
        return `${s.current?.n}:${s.current?.phase}` === w;
      },
      { timeout: 15000 },
      wanted,
    );

  // ── host: upload → lobby ──
  let host = await open(1440, 900);
  await host.goto(site.base + '/host?demo=1', { waitUntil: 'networkidle0' });
  // someone without a file of their own: the sample pack that comes with the site
  await host.click('.sample .textlink');
  await host.waitForSelector('article.row', { timeout: 15000 });
  check(
    'the sample pack loads with one click',
    (await text(host, '.progress-row .muted'))?.startsWith('12') && !(await host.$('.drop-error')),
  );
  await (await host.$('input[type=file]')).uploadFile(PACK);
  await host.waitForFunction(
    () => document.querySelector('.file-name')?.textContent.includes('demo-pack'),
    { timeout: 15000 },
  );
  await host.waitForSelector('article.row');
  await host.click('.create .btn-primary');
  await host.waitForSelector('app-lobby', { timeout: 15000 });
  const code = new URL(host.url()).pathname.split('/').pop();
  check('host reaches the lobby with a valid code', /^[2-9A-HJ-NP-Z]{6}$/.test(code));
  const before = await stored(host);
  check('nothing is published before the game starts', before.current === null);
  const total = before.total;
  check('the lobby offers a host link', !!(await host.$('.hostlink-copy')));
  const hostKey = await host.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('rsr:hostkey:'));
    return localStorage.getItem(key);
  });

  // ── player joins by link ──
  const player = await open(390, 844);
  await player.goto(`${site.base}/s/${code}?demo=1`, { waitUntil: 'networkidle0' });
  await player.waitForSelector('app-join-page');
  await player.type('#nm', 'ნინო');
  await player.keyboard.press('Enter');
  await player.waitForSelector('app-waiting', { timeout: 15000 });
  await host.bringToFront();
  await host.waitForFunction(() => document.querySelectorAll('.players li').length === 2);
  check('the host sees the player arrive', true);

  // ── question 1, with the timer ──
  await host.click('.start');
  await host.waitForSelector('app-game', { timeout: 15000 });
  await player.bringToFront();
  await player.waitForSelector('app-game', { timeout: 15000 });
  check('the player has no host controls', !(await player.$('app-host-bar')));
  await press(host, LABEL.startTimer);
  await phase(host, '1:timer');
  await new Promise((r) => setTimeout(r, 2200));
  const hostLeft = Number(await text(host, '.clock .digits'));
  await player.bringToFront();
  const playerLeft = Number(await text(player, '.timer-bar .digits'));
  check(
    'the timer runs in step on both screens',
    hostLeft < 60 && Math.abs(hostLeft - playerLeft) <= 1,
    `${hostLeft} / ${playerLeft}`,
  );
  await press(host, LABEL.revealNow);

  // ── every question to the end ──
  let notesForHost = 0;
  let leaks = 0;
  let blitz = null;
  for (let n = 1; n <= total; n++) {
    if (n > 1) {
      await phase(host, `${n}:question`);
      const s = await stored(host);
      // the answer, and the note meant for the reader only, must not be in what players can read
      if (s.current.answer !== null || 'readerNote' in s.current.question) leaks++;
      if (await player.$('.note')) leaks++;
      const parts = s.current.question.partCount;
      if (parts) {
        // a duplet / triplet: one part at a time, each on its own short clock, answers at the end
        blitz = { parts, seconds: [], shown: [s.current.question.parts.length] };
        for (let k = 1; k <= parts; k++) {
          await host.waitForFunction(
            () => {
              const start = document.querySelector(
                'app-host-bar .actions .hb.primary:not(:disabled)',
              );
              start?.click();
              return !!start;
            },
            { timeout: 15000 },
          );
          await phase(host, `${n}:timer`);
          blitz.seconds.push(Number(await text(host, '.clock .digits')));
          if (k === parts) break;
          await press(host, LABEL.nextPart);
          await phase(host, `${n}:question`);
          blitz.shown.push((await stored(host)).current.question.parts.length);
        }
        await press(host, LABEL.revealNow);
      } else await press(host, LABEL.reveal);
    }
    await phase(host, `${n}:answer`);
    await player.bringToFront();
    await player.waitForSelector('app-answer-panel', { timeout: 15000 });
    // by now the host's screen has long settled on this question, note included
    if (await host.$('app-host-bar .note')) notesForHost++;

    if (n === Math.ceil(total / 2)) {
      // ── the host's device "dies": another one takes over with the host link ──
      const rescue = await open(1280, 800);
      await rescue.goto(`${site.base}/s/${code}?demo=1#host=${hostKey}`, {
        waitUntil: 'networkidle0',
      });
      await rescue.waitForSelector('app-host-bar', { timeout: 15000 });
      check('the host link gives another device control', true);
      check('the key is removed from the address bar', !rescue.url().includes('#'));
      await host.bringToFront();
      await host.waitForFunction(() => !document.querySelector('app-host-bar'), { timeout: 15000 });
      check('the old device no longer has control', true);
      const stranger = await open(1280, 800);
      await stranger.goto(`${site.base}/s/${code}?demo=1#host=${'0'.repeat(32)}`, {
        waitUntil: 'networkidle0',
      });
      await stranger.waitForSelector('app-join-page', { timeout: 15000 });
      check('a wrong key gives no control', !(await stranger.$('app-host-bar')));
      await stranger.close();
      host = rescue;
    }
    if (n < total) await press(host, LABEL.next);
  }
  check('answers and reader notes never reached the players early', leaks === 0);
  check(
    'a triplet is played part by part',
    !!blitz && blitz.shown.join() === Array.from({ length: blitz.parts }, (_, i) => i + 1).join(),
    blitz ? `parts shown: ${blitz.shown.join(', ')}` : 'no triplet in the pack',
  );
  check(
    'each part gets its share of the minute',
    !!blitz &&
      blitz.seconds.every((s) => s <= Math.round(60 / blitz.parts) && s > 60 / blitz.parts - 4),
    blitz ? blitz.seconds.join(', ') : '',
  );
  check('the reader note is shown to the host', notesForHost > 0, `${notesForHost} question(s)`);

  await press(host, LABEL.finish);
  await host.waitForSelector('app-end', { timeout: 15000 });
  await player.bringToFront();
  await player.waitForSelector('app-end', { timeout: 15000 });
  check('both reach the end screen', true);

  // the wrong-key attempt above is refused on purpose and logs one error
  const unexpected = errors.filter((e) => !e.includes('wrong host key'));
  check(
    'no errors in the browser console',
    unexpected.length === 0,
    unexpected.join(' | ').slice(0, 300),
  );

  await browser.close();
  site.close();
  console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
