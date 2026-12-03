/**
 * localStorage that never throws. Some browsers switch site storage off entirely (strict privacy
 * settings, some in-app browsers); the app then simply remembers nothing between visits.
 */
export function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** `null` removes the entry. */
export function remember(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}
