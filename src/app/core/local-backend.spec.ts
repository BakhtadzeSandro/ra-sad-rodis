import { TestBed } from '@angular/core/testing';
import { hostKeyFromHash, newHostKey } from './host-key';
import { cleanCode } from '../ui/code-input/code-input';
import { LocalBackend } from './local-backend';
import { CODE_ALPHABET, Player, Session } from './models';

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
