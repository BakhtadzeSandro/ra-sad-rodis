/**
 * A page that has been open since before the site was last updated asks for files that are no
 * longer there. Loading the address afresh gets the current version — once, never in a loop.
 * Returns true when the page is being reloaded.
 */
export function reloadIfStale(error: unknown, url = location.href): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (!/dynamically imported module|module script|chunk/i.test(message)) return false;
  try {
    const last = Number(sessionStorage.getItem('rsr:reloaded') ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem('rsr:reloaded', String(Date.now()));
  } catch {
    return false;
  }
  location.assign(url);
  return true;
}
