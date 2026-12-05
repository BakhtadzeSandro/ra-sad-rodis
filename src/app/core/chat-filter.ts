import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';

/**
 * Hides swear words in chat messages and names. English comes from the `obscenity` library;
 * Georgian (in its own letters and typed in Latin ones) and Russian are the lists below, which
 * no library has.
 *
 * It catches the words people actually type, not every way of spelling round them — for the rest
 * the host can delete a message, silence its writer or switch the chat off. Mild words ("fool",
 * "idiot") are left alone on purpose: a chat that stars out half a sentence is no chat.
 *
 * Words are compared after `fold`: lower case, repeated letters collapsed ("suuuka"), digits
 * that stand in for letters read as letters. Every entry here is written in that form.
 */
interface Words {
  /** The whole word. */
  exact?: string[];
  /** Words that begin like this (Georgian and Russian endings come after the stem). */
  starts?: string[];
  /** Words with this anywhere in them. */
  has?: string[];
  rules?: RegExp[];
  /** Harmless words that begin like one of the above. */
  except?: string[];
}

const GEORGIAN: Words = {
  starts: [
    'ყლე',
    'მუტელ',
    'მუტლ',
    'ბოზ',
    'ნაბოზ',
    'ნაბიჭვ',
    'პროჭ',
    'ჩათლახ',
    'გოთვერან',
    'ძუკნ',
    'როსკიპ',
    'კახპ',
    'შობელძაღლ',
    'ჟიმაო',
    'გაჟიმ',
    'მოჟიმ',
    'დაჟიმ',
    'პიდარ',
    'პიდრ',
    'პედერასტ',
    'ყვერ',
    // Russian swearing in Georgian letters
    'ბლიად',
    'ბლიატ',
    'პიდორ',
    'მუდაკ',
    'განდონ',
    'იობან',
    'იობტ',
    'ნახუი',
    'პოხუი',
    'ხუინ',
    'ზაებ',
    'დოლბოებ',
  ],
  has: ['ტყნ', 'ტყვნ', 'ტყან', 'ყლევ', 'შეცემ', 'პიზდ'],
  exact: [
    'ყლის',
    'ყლით',
    'სირი',
    'სირო',
    'სირები',
    'სირებო',
    'სირობა',
    'ტრაკ',
    'შეგეცი',
    'შევეცი',
    'შეგეცით',
    'კუტუ',
    'სუკა',
    'ხუი',
    'იობ',
    'ებალ',
  ],
  // with its endings only: "ტრაკტორი" is a tractor
  rules: [/^ტრაკ(?:ი|ს|ო|ში|ზე|ით|ებ|იან|უნა)/],
  except: ['ბოზბაშ'],
};

/** Georgian and Russian typed in Latin letters. */
const LATIN: Words = {
  starts: [
    'yle',
    'qle',
    'muteli',
    'nabozar',
    'nabozvar',
    'nabichvar',
    'nabiwvar',
    'chatlax',
    'chatlakh',
    'chatlah',
    'gotveran',
    'dzukn',
    'roskip',
    'kaxpa',
    'kakhpa',
    'kahpa',
    'shobeldzagl',
    'shobelzagl',
    'jimaob',
    'dedamotyn',
    'dedamotkn',
    'motynul',
    'motknul',
    'pidaras',
    'pidar',
    'pidor',
    'pidr',
    'blyat',
    'blyad',
    'bliat',
    'bliad',
    'ebat',
    'ebal',
    'eban',
    'eblan',
    'yebat',
    'yeban',
    'zaeb',
    'naeb',
    'vyeb',
    'proeb',
    'ueb',
    'dolboeb',
    'dolbaeb',
    'mudak',
    'mudil',
    'gandon',
    'gondon',
    'shlux',
    'shluh',
    'zalup',
    'droch',
    'naxuy',
    'naxui',
    'nahuy',
    'nahui',
    'nakhuy',
    'poxuy',
    'poxui',
    'pohuy',
    'pohui',
    'nixuy',
    'nihuy',
    'oxue',
    'ohue',
    'oxuy',
    'ohuy',
    'xuyn',
    'xuev',
    'xuil',
    'xuylo',
    'huylo',
  ],
  has: ['pizd', 'ylev'],
  exact: [
    'mutelo',
    'mutlis',
    'traki',
    'trakshi',
    'trakze',
    'trakis',
    'trako',
    'trakebi',
    'bozi',
    'bozo',
    'bozis',
    'bozebi',
    'bozebo',
    'bozandara',
    'bozoba',
    'bozishvili',
    'siro',
    'sirebi',
    'sirebo',
    'prochi',
    'procho',
    'prowi',
    'tyna',
    'tyvna',
    'tkna',
    'tkvna',
    'movtyan',
    'movtkan',
    'mogtyan',
    'mogityan',
    'mogitkan',
    'motyna',
    'shecema',
    'shegeci',
    'sheveci',
    'yveri',
    'yverebi',
    'kutu',
    'suka',
    'suki',
    'suchka',
    'sukin',
    'blya',
    'blia',
    'xuy',
    'xui',
    'huy',
    'hui',
    'khuy',
    'khui',
    'chmo',
  ],
};

const RUSSIAN: Words = {
  rules: [
    // with the usual prefixes only: "страхуй" (insure) and "похудеть" (lose weight) are fine
    /^(?:на|по|о|а|ни|до|за|от|не|при|рас|вы)?ху[йеяию]/,
    // likewise: "себя", "хлеб", "учебник", "победит" must pass
    /^(?:вы|за|на|недо|до|о|объ?|отъ?|по|подъ?|пере|при|про|разъ?|съ?|у|долбо|мозго|зло)?еб(?:а[нлтшк]|л[оа]|у|ну|ищ|ыр|ет|ит|ут|ок|ись|ен|$)/,
  ],
  has: ['пизд'],
  starts: [
    'бляд',
    'блят',
    'мудак',
    'мудач',
    'мудил',
    'мудоз',
    'пидор',
    'пидар',
    'пидр',
    'гандон',
    'гондон',
    'шлюх',
    'залуп',
    'дроч',
  ],
  exact: [
    'бля',
    'сука',
    'суки',
    'суку',
    'суке',
    'сукой',
    'сучка',
    'сучки',
    'сучку',
    'сучара',
    'сукин',
    'манда',
    'манду',
    'манды',
    'педик',
    'педики',
    'педика',
    'чмо',
    'пздц',
  ],
};

const LISTS = [GEORGIAN, LATIN, RUSSIAN];
const EXACT = new Set(LISTS.flatMap((l) => l.exact ?? []));
const STARTS = LISTS.flatMap((l) => l.starts ?? []);
const HAS = LISTS.flatMap((l) => l.has ?? []);
const RULES = LISTS.flatMap((l) => l.rules ?? []);
const EXCEPT = LISTS.flatMap((l) => l.except ?? []);

const isBad = (word: string) =>
  !EXCEPT.some((e) => word.startsWith(e)) &&
  (EXACT.has(word) ||
    STARTS.some((s) => word.startsWith(s)) ||
    HAS.some((h) => word.includes(h)) ||
    RULES.some((r) => r.test(word)));

const DIGITS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', '@': 'a', $: 's' };
/** Latin letters people slip into a Russian word because they look the same. */
const LOOKALIKES: Record<string, string> = {
  a: 'а',
  b: 'в',
  c: 'с',
  e: 'е',
  h: 'н',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
  y: 'у',
};

/** A word as it is compared with the lists. */
export function fold(word: string): string {
  let w = word.toLowerCase().replaceAll('ё', 'е');
  if (/[а-я]/.test(w)) w = w.replace(/[a-z]/g, (ch) => LOOKALIKES[ch] ?? ch);
  else if (/[a-z]/.test(w)) w = w.replace(/[0134@$]/g, (ch) => DIGITS[ch]);
  return w.replace(/(.)\1+/gu, '$1');
}

const english = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});
const WORD = /[\p{L}\p{M}\p{N}@$]+/gu;

/** The text with every swear word replaced by asterisks. */
export function mask(text: string): string {
  const hide: [number, number][] = [];
  for (const m of english.getAllMatches(text)) hide.push([m.startIndex, m.endIndex + 1]);
  for (const m of text.matchAll(WORD))
    if (isBad(fold(m[0]))) hide.push([m.index, m.index + m[0].length]);
  if (!hide.length) return text;

  hide.sort((a, b) => a[0] - b[0]);
  let out = '';
  let at = 0;
  for (const [start, end] of hide) {
    if (end <= at) continue;
    const from = Math.max(start, at);
    out += text.slice(at, from) + '*'.repeat(end - from);
    at = end;
  }
  return out + text.slice(at);
}
