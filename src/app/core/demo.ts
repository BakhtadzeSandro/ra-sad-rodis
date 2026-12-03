const KEY = 'rsr:demo';

/**
 * Demo mode keeps everything in this browser — handy for trying the app without touching real data.
 * Open any page with ?demo=1 to turn it on. It lasts as long as the tab does: a visitor who once
 * tried the demo must not find real invite codes "not found" the next day.
 */
export function demoMode(): boolean {
  try {
    const param = new URLSearchParams(location.search).get('demo');
    if (param === '1') sessionStorage.setItem(KEY, '1');
    if (param === '0') sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY); // earlier versions kept the switch for good
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false; // storage switched off: the demo has nowhere to keep its game
  }
}

/** A demo session's links carry the switch, so they open in demo mode in a new tab too. */
export const DEMO_QUERY = '?demo=1';
