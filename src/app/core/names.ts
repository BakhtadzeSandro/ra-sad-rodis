/** First letter for an avatar. Georgian has no capitals in running text, so only other scripts are upper-cased. */
export function initial(name: string): string {
  const ch = Array.from(name.trim())[0] ?? '?';
  return /[\u10d0-\u10ff]/.test(ch) ? ch : ch.toUpperCase();
}
