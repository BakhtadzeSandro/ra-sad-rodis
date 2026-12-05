// The session chat in a real browser, in demo mode: a host on a wide screen (the chat sits beside
// the game) and two players on smaller ones (the chat covers the screen). Messages, the unread
// count, the word filter, talking a question over, the host's tools, the lock for games where
// teams compete, the off switch, a takeover — and the layout at every common screen size.
//
//   node e2e/chat.cjs      runs against the existing build in dist/
const { serve, launch, checks, text } = require('./kit.cjs');

const LABEL = {
  startTimer: 'წუთის დაწყება',
  reveal: 'პასუხის ჩვენება',
  revealNow: 'პასუხის ჩვენება ახლავე',
  next: 'შემდეგი კითხვა',
  chatOff: 'ჩატის გამორთვა',
  chatOn: 'ჩატის ჩართვა',
  lockOn: 'ჩატის დაკეტვა კითხვის დროს',
};
const SIZES = [
  [320, 568],
  [360, 640],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1920, 1080],
];

const { check, done } = checks();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const site = await serve();
  const { browser, errors, open } = await launch();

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
  /** An item of the host's "more" menu. */
  const menu = async (page, label) => {
    await page.bringToFront();
    await page.click('app-host-bar .hb.icon');
    await page.waitForFunction(
      (l) => {
        const item = [...document.querySelectorAll('app-host-bar .menu .item')].find(
          (b) => b.textContent.trim() === l && !b.disabled,
        );
        item?.click();
        return !!item;
      },
      { timeout: 8000 },
      label,
    );
  };
  const empty = async (page, selector) => {
    await page.focus(selector);
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
  };
  const showChat = async (page) => {
    await page.bringToFront();
    if (!(await page.$('app-chat .panel'))) await page.click('app-chat .launcher');
    await page.waitForSelector('app-chat .panel');
  };
  const hideChat = async (page) => {
    await page.bringToFront();
    if (await page.$('app-chat .panel')) await page.click('app-chat header .x');
    await page.waitForSelector('app-chat .launcher');
  };
  const say = async (page, message) => {
    await showChat(page);
    await page.waitForSelector('app-chat .composer .input', { timeout: 8000 });
    await page.type('app-chat .composer .input', message);
    // one message every two seconds: the button waits for the previous one
    await page.waitForSelector('app-chat .send:not(:disabled)', { timeout: 8000 });
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      () => document.querySelector('app-chat .composer .input')?.value === '',
      { timeout: 8000 },
    );
  };
  /** The messages on a screen, as "name|text" ("|text" for one's own and for follow-ups). */
  const lines = (page) =>
    page.$$eval('app-chat .list li', (items) =>
      items.map(
        (li) =>
          `${li.querySelector('.name')?.textContent.trim() ?? ''}|${li.querySelector('.bubble').textContent.trim()}`,
      ),
    );
  const sees = (page, part, timeout = 8000) =>
    page
      .waitForFunction(
        (p) =>
          [...document.querySelectorAll('app-chat .bubble')].some((b) => b.textContent.includes(p)),
        { timeout },
        part,
      )
      .then(
        () => true,
        () => false,
      );
  const gone = (page, part, timeout = 8000) =>
    page
      .waitForFunction(
        (p) =>
          ![...document.querySelectorAll('app-chat .bubble')].some((b) =>
            b.textContent.includes(p),
          ),
        { timeout },
        part,
      )
      .then(
        () => true,
        () => false,
      );
  const has = (page, selector, timeout = 8000) =>
    page.waitForSelector(selector, { timeout }).then(
      () => true,
      () => false,
    );
  /** The host's "…" beside the message with this text, then one of its two actions. */
  const moderate = async (page, part, action) => {
    await page.bringToFront();
    await page.evaluate((p) => {
      const li = [...document.querySelectorAll('app-chat .list li')].find((item) =>
        item.querySelector('.bubble').textContent.includes(p),
      );
      li.querySelector('.act').click();
    }, part);
    await page.waitForSelector('app-chat .acts');
    await page.click(
      action === 'delete' ? 'app-chat .acts .danger' : 'app-chat .acts button:last-child',
    );
  };
  /** What is wrong with the chat's layout on this screen, at this size. */
  const layout = (page) =>
    page.evaluate(() => {
      const out = [];
      const vw = document.documentElement.clientWidth;
      const vh = innerHeight;
      const box = (selector) => document.querySelector(selector)?.getBoundingClientRect();
      const within = (r, name) => {
        if (r && (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1))
          out.push(`${name} is partly off the screen`);
      };
      if (document.documentElement.scrollWidth > vw + 1) out.push('the page scrolls sideways');
      const launcher = box('app-chat .launcher');
      const panel = box('app-chat .panel');
      const stage = box('.stage');
      const dock = box('.dock');
      within(launcher, 'the chat button');
      within(panel, 'the panel');
      within(box('app-chat header .x'), 'the close button');
      within(box('app-chat footer'), 'the writing box');
      if (launcher && (launcher.width < 44 || launcher.height < 44))
        out.push('the chat button is too small to tap');
      if (launcher && dock && dock.height && launcher.bottom > dock.top + 1)
        out.push("the chat button covers the host's controls");
      if (panel) {
        const inner = document.querySelector('app-chat .in').getBoundingClientRect();
        for (const e of document.querySelectorAll('app-chat .in *')) {
          const r = e.getBoundingClientRect();
          if (r.width && (r.left < inner.left - 1 || r.right > inner.right + 1)) {
            out.push(`"${e.className || e.tagName}" sticks out of the panel`);
            break;
          }
        }
        if (innerWidth >= 1280) {
          // beside the game: the game keeps its room and nothing lies under the panel
          if (stage.right > panel.left + 1) out.push('the game runs under the panel');
          if (stage.width < 999) out.push(`the game is squeezed to ${Math.round(stage.width)}px`);
          if (panel.width < 279) out.push('the panel is too narrow');
        } else {
          // over the game: the whole screen, and the game behind cannot be reached
          if (panel.left > 1 || panel.top > 1 || panel.right < vw - 1 || panel.bottom < vh - 1)
            out.push('the panel does not cover the screen');
          if (!document.querySelector('.stage').hasAttribute('inert'))
            out.push('the game behind the panel can still be used');
        }
      }
      return out;
    });
  /** The chat's layout on this page at every size, closed and open. */
  const everySize = async (page, name) => {
    await page.bringToFront();
    const before = page.viewport();
    const found = [];
    for (const [width, height] of SIZES) {
      await page.setViewport({ width, height });
      for (const state of ['closed', 'open']) {
        if (state === 'open') await showChat(page);
        else await hideChat(page);
        await wait(250);
        for (const problem of await layout(page))
          found.push(`${width}×${height} ${state}: ${problem}`);
      }
    }
    await hideChat(page);
    await page.setViewport(before);
    check(
      `${name}: the chat fits at ${SIZES.length} screen sizes`,
      !found.length,
      found.join('; '),
    );
  };

  // ── host: sample pack → lobby ──
  let host = await open(1440, 900);
  await host.goto(site.base + '/host?demo=1', { waitUntil: 'networkidle0' });
  await host.click('.sample .textlink');
  await host.waitForSelector('article.row', { timeout: 15000 });
  await host.click('.create .btn-primary');
  await host.waitForSelector('app-lobby', { timeout: 15000 });
  const code = new URL(host.url()).pathname.split('/').pop();
  const hostKey = await host.evaluate(() =>
    localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('rsr:hostkey:'))),
  );
  check('the host has a chat in the lobby', await has(host, 'app-chat .launcher'));

  // ── players ──
  const join = async (name, width, height) => {
    const page = await open(width, height);
    await page.goto(`${site.base}/s/${code}?demo=1`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('app-join-page');
    const early = !!(await page.$('app-chat .launcher, app-chat .panel'));
    // the last name used in this browser is offered again: write over it
    await empty(page, '#nm');
    await page.type('#nm', name);
    await page.keyboard.press('Enter');
    await page.waitForSelector('app-waiting', { timeout: 15000 });
    return { page, early };
  };
  const { page: nino, early } = await join('ნინო', 390, 844);
  check('someone who has not joined yet sees no chat', !early);
  check('a player has the chat once in', await has(nino, 'app-chat .launcher'));

  await showChat(nino);
  check('an empty chat says so', !!(await text(nino, 'app-chat .empty')));
  check('on a phone the chat takes the whole screen', !(await layout(nino)).length);
  await say(nino, 'გამარჯობა ყველას!');
  check('your own message appears', (await lines(nino)).includes('|გამარჯობა ყველას!'));

  await host.bringToFront();
  check(
    'the host is told about a new message',
    (await has(host, 'app-chat .launcher .badge')) &&
      (await text(host, 'app-chat .launcher .badge')) === '1',
  );
  await showChat(host);
  check(
    'the host reads it, with the name of who wrote it',
    (await sees(host, 'გამარჯობა ყველას!')) &&
      (await lines(host)).includes('ნინო|გამარჯობა ყველას!'),
  );
  check('on a wide screen the chat sits beside the game', !(await layout(host)).length);
  await hideChat(host);
  check('what was read is not counted again', !(await host.$('app-chat .launcher .badge')));

  await say(host, 'მოგესალმებით, მალე ვიწყებთ');
  await nino.bringToFront();
  check(
    "the host's message is marked as the host's",
    (await sees(nino, 'მალე ვიწყებთ')) && !!(await nino.$('app-chat .list li .host')),
  );

  const { page: gio } = await join('გიო', 1024, 768);
  await showChat(gio);
  check('someone who joins later sees what was written', await sees(gio, 'გამარჯობა ყველას!'));

  // ── the word filter ──
  await say(gio, 'ეს რა ყლეობაა, blyat');
  await nino.bringToFront();
  check('swear words are starred out', await sees(nino, 'ეს რა *******, *****'));
  const kept = await nino.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.includes(':m:'))
      .map((k) => localStorage.getItem(k))
      .join(' '),
  );
  check('…and are not stored either', !/ყლე|blyat/.test(kept) && kept.includes('*******'));

  // ── limits ──
  await nino.type('app-chat .composer .input', 'ა'.repeat(230));
  check(
    'a message stops at 200 characters',
    (await nino.$eval('app-chat .composer .input', (e) => e.value.length)) === 200 &&
      (await text(nino, 'app-chat .count')) === '200 / 200',
  );
  await empty(nino, 'app-chat .composer .input');
  await say(nino, 'ერთი');
  await nino.type('app-chat .composer .input', 'ორი');
  check('the next message waits two seconds', !!(await nino.$('app-chat .send:disabled')));
  await nino.waitForSelector('app-chat .send:not(:disabled)', { timeout: 8000 });
  await nino.keyboard.press('Enter');
  check('…and then goes', await sees(gio, 'ორი'));
  await everySize(host, 'lobby');
  await everySize(nino, 'waiting room');

  // ── the lobby's second switch: shut during questions, for games where teams compete ──
  await host.bringToFront();
  const lockSwitch = '[aria-labelledby="chl"]';
  const lockIs = (value) =>
    host
      .waitForFunction(
        (sel, v) => document.querySelector(sel)?.getAttribute('aria-checked') === v,
        { timeout: 8000 },
        lockSwitch,
        value,
      )
      .then(
        () => true,
        () => false,
      );
  check('the chat is open during questions unless the host says otherwise', await lockIs('false'));
  await host.click(lockSwitch);
  const on = await lockIs('true');
  await host.click(lockSwitch);
  check('the host can change that in the lobby', on && (await lockIs('false')));

  // ── a question is played: the chat stays, for talking the question over ──
  await showChat(host);
  await showChat(nino);
  await host.bringToFront();
  await host.click('.start');
  await host.waitForSelector('app-game', { timeout: 15000 });
  await nino.bringToFront();
  await nino.waitForSelector('app-game', { timeout: 15000 });
  check(
    'a question leaves the chat open',
    !!(await nino.$('app-chat .panel')) && (await has(nino, 'app-chat .composer')),
  );
  check(
    'a phone shows which question is on behind the chat',
    (await has(nino, 'app-chat .game')) && /კითხვა 1$/.test(await text(nino, 'app-chat .game')),
    await text(nino, 'app-chat .game'),
  );
  check('beside the game nothing of the kind is needed', !(await host.$('app-chat .game')));
  await say(nino, 'მგონი კოშკია');
  check('the question can be talked over', await sees(host, 'მგონი კოშკია'));
  await press(host, LABEL.startTimer);
  await nino.bringToFront();
  const left = await nino
    .waitForFunction(
      () => {
        const n = Number(document.querySelector('app-chat .game .left')?.textContent);
        return n > 0 && n <= 60 ? n : false;
      },
      { timeout: 8000 },
    )
    .then(
      (h) => h.jsonValue(),
      () => null,
    );
  check('…with the seconds left in sight', !!left, `${left}`);
  await press(host, LABEL.revealNow);
  await nino.bringToFront();
  check('…and a word when the answer is out', await has(nino, 'app-chat .game.answer'));
  await nino.click('app-chat .game');
  check(
    'a tap on it goes back to the game',
    (await has(nino, 'app-chat .launcher')) &&
      (await nino.evaluate(() => !document.querySelector('.stage').hasAttribute('inert'))),
  );
  await say(nino, 'ეს ვიცოდი!');
  check('the talk goes on over the answer', await sees(host, 'ეს ვიცოდი!'));
  await everySize(host, 'game, host');
  await everySize(nino, 'game, player');

  // ── the host's tools ──
  await showChat(host);
  await showChat(nino);
  await showChat(gio);
  check('players have no tools on messages', !(await nino.$('app-chat .act')));
  await moderate(host, 'ეს ვიცოდი!', 'delete');
  check(
    'the host deletes a message, for everyone',
    (await gone(host, 'ეს ვიცოდი!')) && (await gone(nino, 'ეს ვიცოდი!')),
  );
  await moderate(host, 'ეს რა', 'mute');
  check(
    'silencing someone removes what they wrote',
    (await gone(nino, 'ეს რა')) && (await gone(host, 'ეს რა')),
  );
  await gio.bringToFront();
  check(
    'someone silenced is told and cannot write',
    (await has(gio, 'app-chat .state')) && !(await gio.$('app-chat .composer')),
  );
  await host.bringToFront();
  await has(host, 'app-chat .unmute');
  const silenced = await text(host, 'app-chat .unmute span');
  check('the host sees who is silenced', silenced === 'გიო', silenced);
  await host.click('app-chat .unmute');
  await gio.bringToFront();
  check('…and can let them write again', await has(gio, 'app-chat .composer'));
  await say(gio, 'ბოდიში');
  check('…which they do', await sees(nino, 'ბოდიში'));

  // ── teams compete: the host shuts the chat for as long as a question is played ──
  await menu(host, LABEL.lockOn);
  await showChat(host);
  await showChat(nino);
  check('with the answer on screen nothing changes', await has(nino, 'app-chat .composer'));
  await press(host, LABEL.next);
  await nino.bringToFront();
  check(
    'the next question pushes the full-screen chat out of the way',
    await has(nino, 'app-chat .launcher'),
  );
  check('beside the game it stays, and says it is shut', await has(host, 'app-chat .state'));
  await showChat(nino);
  check(
    'nobody can write while that question is played',
    (await has(nino, 'app-chat .state')) &&
      !(await nino.$('app-chat .composer')) &&
      !(await host.$('app-chat .composer')),
  );
  const shut = await nino.waitForFunction(
    () => {
      const key = Object.keys(localStorage).find(
        (k) => k.includes(':chat:') && k.endsWith(':room'),
      );
      return key && JSON.parse(localStorage.getItem(key)).open === false;
    },
    { timeout: 8000 },
  );
  check('the room itself refuses messages meanwhile', !!shut);
  check('earlier messages can still be read', await sees(nino, 'გამარჯობა ყველას!'));
  await press(host, LABEL.startTimer);
  await press(host, LABEL.revealNow);
  await nino.bringToFront();
  check('the chat opens again with the answer', await has(nino, 'app-chat .composer'));
  await say(nino, 'ესეც ვიცოდი');
  check('…and messages go through', await sees(host, 'ესეც ვიცოდი'));

  // ── the off switch ──
  await menu(host, LABEL.chatOff);
  await nino.bringToFront();
  await nino.waitForFunction(() => !document.querySelector('app-chat *'), { timeout: 8000 });
  check(
    'the host switches the chat off: it is gone from every screen',
    !(await nino.$('app-chat *')) && !(await gio.$('app-chat *')) && !(await host.$('app-chat *')),
  );
  check(
    'the game takes the whole screen back',
    await nino.evaluate(
      () =>
        !document.querySelector('.stage').hasAttribute('inert') &&
        !document.documentElement.classList.contains('chat-covers'),
    ),
  );
  await menu(host, LABEL.chatOn);
  await nino.bringToFront();
  await nino.waitForSelector('app-chat .launcher', { timeout: 8000 });
  await showChat(nino);
  check('switched on again, it has kept its messages', await sees(nino, 'ბოდიში'));
  await say(nino, 'ისევ აქ ვართ');
  await showChat(gio);
  check('…and takes new ones', await sees(gio, 'ისევ აქ ვართ'));

  // ── another device takes the game over: a new room ──
  const rescue = await open(1280, 800);
  await rescue.goto(`${site.base}/s/${code}?demo=1#host=${hostKey}`, { waitUntil: 'networkidle0' });
  await rescue.waitForSelector('app-host-bar', { timeout: 15000 });
  await showChat(rescue);
  check(
    'a device that takes the game over starts a clean chat',
    !!(await text(rescue, 'app-chat .empty')) && (await gone(nino, 'ისევ აქ ვართ')),
  );
  await host.bringToFront();
  await host.waitForFunction(() => !document.querySelector('app-host-bar'), { timeout: 8000 });
  // it is still in the game, as one of the people watching
  const old = host;
  host = rescue;
  await say(nino, 'ახალ ოთახში ვართ');
  check(
    'everyone moves to the new room',
    (await sees(host, 'ახალ ოთახში')) && (await sees(gio, 'ახალ ოთახში')),
  );
  await showChat(old);
  check(
    'the device that lost the game follows, without the tools of a host',
    (await sees(old, 'ახალ ოთახში')) && !(await old.$('app-chat .act')),
  );
  await hideChat(old);
  await say(host, 'გავაგრძელოთ');
  check('…and the new host writes there', await sees(nino, 'გავაგრძელოთ'));

  // ── next question shuts it again; the closing screen leaves it open ──
  await press(host, LABEL.next);
  await nino.bringToFront();
  check(
    'the new host keeps the lock: the next question shuts the chat again',
    await has(nino, 'app-chat .launcher'),
  );
  await showChat(nino);
  check('…for writing', (await has(nino, 'app-chat .state')) && !(await nino.$('.composer')));
  await hideChat(nino);
  await host.bringToFront();
  await host.click('app-host-bar .hb.icon');
  await host.waitForSelector('app-host-bar .menu .item.danger');
  await host.click('app-host-bar .menu .item.danger');
  await host.waitForSelector('app-host-bar .menu .confirm .item.danger');
  await host.click('app-host-bar .menu .confirm .item.danger');
  await host.waitForSelector('app-end', { timeout: 15000 });
  await nino.bringToFront();
  await nino.waitForSelector('app-end', { timeout: 15000 });
  await showChat(nino);
  check('after the game the chat is open', await has(nino, 'app-chat .composer'));
  await say(nino, 'მადლობა თამაშისთვის!');
  check('…for a goodbye', await sees(host, 'მადლობა თამაშისთვის!'));
  await everySize(host, 'closing screen, host');
  await everySize(nino, 'closing screen, player');

  check('no errors in the browser console', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  site.close();
  done();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
