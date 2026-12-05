import { TestBed } from '@angular/core/testing';
import { hostKeyFromHash, newHostKey } from './host-key';
import { cleanCode } from '../ui/code-input/code-input';
import { LocalBackend } from './local-backend';
import { CODE_ALPHABET, ChatRoom, Player, Session } from './models';

const flush = () => new Promise((r) => setTimeout(r));

describe('cleanCode', () => {
  it('upper-cases and drops separators', () => {
    expect(cleanCode('7q4-k2m')).toEqual({ code: '7Q4K2M', rejected: null });
    expect(cleanCode(' 7Q4 · K2M ')).toEqual({ code: '7Q4K2M', rejected: null });
  });

  it('reads the code out of a pasted invite link', () => {
    expect(cleanCode('https://example.com/s/7Q4K2M?x=1').code).toBe('7Q4K2M');
  });

  it('flags characters that can never be in a code', () => {
    expect(cleanCode('ქ')).toEqual({ code: '', rejected: 'other' });
    expect(cleanCode('A1')).toEqual({ code: 'A', rejected: 'lookalike' });
    expect(cleanCode('o0i').rejected).toBe('lookalike');
  });

  it('keeps at most six characters', () => {
    expect(cleanCode('ABCDEFGH').code).toBe('ABCDEF');
  });
});

describe('LocalBackend', () => {
  let backend: LocalBackend;
  const input = { packId: 'p', title: 'T', total: 3, handoutCount: 1 };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    backend = TestBed.runInInjectionContext(() => new LocalBackend());
  });

  it('creates a session in the lobby with nothing published', async () => {
    const s = await backend.createSession(input);
    expect(s.status).toBe('lobby');
    expect(s.current).toBeNull();
    expect(s.code).toHaveLength(6);
    expect([...s.code].every((ch) => CODE_ALPHABET.includes(ch))).toBe(true);
    expect(await backend.findSession(s.code)).toBe(s.id);
    expect(await backend.findSession('ZZZZZZ')).toBeNull();
  });

  it('notifies watchers and applies conditional updates', async () => {
    const s = await backend.createSession(input);
    const seen: (Session | null)[] = [];
    const stop = backend.watchSession(s.id, (v) => seen.push(v));
    await flush();
    await backend.updateSession(s.id, (cur) =>
      cur.status === 'lobby' ? { status: 'live' } : null,
    );
    await backend.updateSession(s.id, (cur) =>
      cur.status === 'lobby' ? { status: 'ended' } : null,
    ); // no-op
    expect(seen.map((v) => v?.status)).toEqual(['lobby', 'live']);
    stop();
    await backend.updateSession(s.id, () => ({ status: 'ended' }));
    expect(seen).toHaveLength(2);
  });

  it('lets only the host change a session', async () => {
    const s = await backend.createSession(input);
    sessionStorage.clear(); // a different tab = a different person
    const other = TestBed.runInInjectionContext(() => new LocalBackend());
    await expect(other.updateSession(s.id, () => ({ status: 'live' }))).rejects.toThrow();
    expect((await backend.getSession(s.id))?.status).toBe('lobby');
  });

  it('tracks players joining and leaving', async () => {
    const s = await backend.createSession(input);
    let players: Player[] = [];
    backend.watchPlayers(s.id, (p) => (players = p));
    await backend.join(s.id, 'ნინო');
    expect(players.map((p) => p.name)).toEqual(['ნინო']);
    await backend.join(s.id, 'ნინო 2'); // re-joining renames, keeps one record
    expect(players.map((p) => p.name)).toEqual(['ნინო 2']);
    await backend.leave(s.id);
    expect(players).toEqual([]);
  });

  it('keeps questions and answers apart', async () => {
    const id = await backend.savePack(
      {
        title: 'T',
        items: [{ q: { n: 1, text: 'q' }, a: { answer: 'a', sources: [] }, warnings: [] }],
      },
      'T',
      'key',
    );
    expect(await backend.getQuestion(id, 1)).toEqual({ n: 1, text: 'q' });
    expect(await backend.getAnswer(id, 1)).toEqual({ answer: 'a', sources: [] });
    expect(await backend.getQuestion(id, 2)).toBeNull();
  });

  it('stores questions by position, so a numbering gap cannot strand the game', async () => {
    const item = (n: number) => ({
      q: { n, text: 'q' + n },
      a: { answer: 'a' + n, sources: [] },
      warnings: [],
    });
    const id = await backend.savePack(
      { title: 'T', items: [item(1), item(2), item(4)] },
      'T',
      'key',
    );
    expect(await backend.getQuestion(id, 3)).toEqual({ n: 3, text: 'q4' });
    expect(await backend.getAnswer(id, 3)).toEqual({ answer: 'a4', sources: [] });
    expect(await backend.getQuestion(id, 4)).toBeNull();
  });

  describe('host recovery', () => {
    const start = async () => {
      const packId = await backend.savePack({ title: 'T', items: [] }, 'T', 'right-key');
      return backend.createSession({ ...input, packId });
    };
    const anotherDevice = () => {
      sessionStorage.clear();
      return TestBed.runInInjectionContext(() => new LocalBackend());
    };

    it('hands the session to a device that has the host key', async () => {
      const s = await start();
      const other = anotherDevice();
      await other.claimHost(s, 'right-key');
      expect((await other.getSession(s.id))?.hostUid).toBe(other.user()!.uid);
      await other.updateSession(s.id, () => ({ status: 'live' }));
      expect((await other.getSession(s.id))?.status).toBe('live');
    });

    it('refuses a wrong key', async () => {
      const s = await start();
      const other = anotherDevice();
      await expect(other.claimHost(s, 'wrong-key')).rejects.toThrow();
      expect((await other.getSession(s.id))?.hostUid).toBe(s.hostUid);
    });
  });
});

describe('host link', () => {
  it('reads the key only from a well-formed link', () => {
    const key = newHostKey();
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(hostKeyFromHash('#host=' + key)).toBe(key);
    expect(hostKeyFromHash('#host=abc')).toBeNull();
    expect(hostKeyFromHash('')).toBeNull();
  });
});

describe('LocalBackend chat', () => {
  const input = { packId: 'p', title: 'T', total: 3, handoutCount: 1 };
  /** Another tab of the same browser: a second person. */
  const tab = () => {
    sessionStorage.clear();
    return TestBed.runInInjectionContext(() => new LocalBackend());
  };
  const follow = (backend: LocalBackend, room: ChatRoom) => {
    const seen = {
      connected: false,
      open: null as boolean | null,
      texts: [] as string[],
      muted: [] as string[],
    };
    const stop = backend.watchChat(room, {
      connected: (yes) => (seen.connected = yes),
      open: (open) => (seen.open = open),
      messages: (list) => (seen.texts = list.map((m) => m.text)),
      muted: (uids) => (seen.muted = uids),
    });
    return { seen, stop };
  };
  let host: LocalBackend;
  let guest: LocalBackend;
  let room: ChatRoom;

  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    host = tab();
    guest = tab();
    const session = await host.createSession(input);
    room = { hostUid: session.hostUid, sessionId: session.id };
  });
  afterEach(() => vi.useRealTimers());

  it('new sessions have the chat switched on', async () => {
    expect((await host.createSession(input)).chat).toBe(true);
  });

  it('takes no messages until the host has opened the room', async () => {
    await expect(guest.sendChat(room, 'ნინო', 'გამარჯობა')).rejects.toThrow();
    await host.openChat(room, true);
    await guest.sendChat(room, 'ნინო', 'გამარჯობა');
    const { seen } = follow(host, room);
    await flush();
    expect(seen).toMatchObject({ connected: true, open: true, texts: ['გამარჯობა'] });
  });

  it('only the host opens, shuts and moderates the room', async () => {
    await expect(guest.openChat(room, true)).rejects.toThrow();
    await host.openChat(room, true);
    await guest.sendChat(room, 'ნინო', 'one');
    const { seen } = follow(host, room);
    await flush();
    expect(seen.texts).toEqual(['one']);
    const id = Object.keys(localStorage)
      .find((k) => k.includes(':m:'))!
      .split(':m:')[1];
    await expect(guest.deleteChatMessage(room, id)).rejects.toThrow();
    await expect(guest.muteInChat(room, room.hostUid, true)).rejects.toThrow();
    await host.deleteChatMessage(room, id);
    expect(seen.texts).toEqual([]);
  });

  it('refuses messages while the host keeps the room shut', async () => {
    await host.openChat(room, true);
    await host.openChat(room, false);
    await expect(guest.sendChat(room, 'ნინო', 'the answer is…')).rejects.toThrow();
    await expect(host.sendChat(room, 'წამყვანი', 'even from the host')).rejects.toThrow();
  });

  it('slows a flood down: one message per person every two seconds', async () => {
    await host.openChat(room, true);
    await guest.sendChat(room, 'ნინო', 'one');
    await expect(guest.sendChat(room, 'ნინო', 'two')).rejects.toThrow();
    vi.advanceTimersByTime(1);
    await host.sendChat(room, 'წამყვანი', 'someone else may write meanwhile');
    vi.advanceTimersByTime(1999);
    await guest.sendChat(room, 'ნინო', 'two');
    const { seen } = follow(host, room);
    await flush();
    expect(seen.texts).toEqual(['one', 'someone else may write meanwhile', 'two']);
  });

  it('refuses empty and over-long messages', async () => {
    await host.openChat(room, true);
    await expect(guest.sendChat(room, 'ნინო', '')).rejects.toThrow();
    await expect(guest.sendChat(room, 'ნინო', 'x'.repeat(201))).rejects.toThrow();
    await expect(guest.sendChat(room, 'x'.repeat(25), 'hi')).rejects.toThrow();
    await guest.sendChat(room, 'ნინო', 'x'.repeat(200));
  });

  it('silencing removes what someone wrote and stops them writing', async () => {
    await host.openChat(room, true);
    await guest.sendChat(room, 'ნინო', 'spam');
    const { seen } = follow(host, room);
    await flush();
    const id = Object.keys(localStorage)
      .find((k) => k.includes(':m:'))!
      .split(':m:')[1];
    const uid = guest.user()!.uid;
    await host.muteInChat(room, uid, true, [id]);
    expect(seen).toMatchObject({ texts: [], muted: [uid] });
    vi.advanceTimersByTime(5000);
    await expect(guest.sendChat(room, 'ნინო', 'more spam')).rejects.toThrow();
    await host.muteInChat(room, uid, false);
    expect(seen.muted).toEqual([]);
    await guest.sendChat(room, 'ნინო', 'sorry');
    const after = follow(host, room);
    await flush();
    expect(after.seen.texts).toEqual(['sorry']);
  });

  it('a device that takes the game over starts a room of its own', async () => {
    await host.openChat(room, true);
    await guest.sendChat(room, 'ნინო', 'before');
    const next = { hostUid: guest.user()!.uid, sessionId: room.sessionId };
    const { seen } = follow(guest, next);
    await flush();
    expect(seen).toMatchObject({ open: null, texts: [] });
    await guest.openChat(next, true);
    expect(seen.open).toBe(true);
    await expect(host.openChat(next, false)).rejects.toThrow();
  });
});
