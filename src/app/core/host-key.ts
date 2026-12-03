/**
 * The host key is a secret made when a pack is uploaded. Whoever holds it can take a session of
 * that pack over from another device — the way back in when the host's browser is lost mid-game.
 * This browser remembers the keys of its own packs so it can show the host link.
 */
const PREFIX = 'rsr:hostkey:';

export function newHostKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function savedHostKey(packId: string): string | null {
  try {
    return localStorage.getItem(PREFIX + packId);
  } catch {
    return null;
  }
}

export function rememberHostKey(packId: string, key: string) {
  try {
    localStorage.setItem(PREFIX + packId, key);
  } catch {
    /* storage unavailable: the link just won't be offered */
  }
}

/** Reads the key out of a host link's "#host=…" part. */
export function hostKeyFromHash(hash: string): string | null {
  return /^#host=([0-9a-f]{32})$/.exec(hash)?.[1] ?? null;
}
