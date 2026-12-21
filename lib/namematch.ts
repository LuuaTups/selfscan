import { isEmail } from './target';

// Self-search guard: the full report only unlocks for the person whose name is on the payment.
//
// Tolerant on purpose. A false "mismatch" refunds a real customer and locks their report, so these all match
// "Robert Smith": "ROBERT SMITH", "R Smith", "Bob Smith", "Rob J. Smith", "Smith Robert", "Robert Smith-Jones",
// "Róbert Smith", "Robret Smith" (typo). A different first name with the same surname ("Sarah Smith") does not —
// that's the partner/relative case the rule exists for.

const NICKNAMES: string[][] = [
  ['robert', 'rob', 'bob', 'bobby', 'robbie', 'bert'],
  ['william', 'will', 'bill', 'billy', 'liam', 'willie'],
  ['michael', 'mike', 'mikey', 'mick', 'mickey', 'micky', 'mihkel'],
  ['elizabeth', 'elisabeth', 'eliisabeth', 'liz', 'lizzie', 'lizzy', 'beth', 'betty', 'eliza', 'lisa', 'libby', 'liisa', 'liisi'],
  ['katherine', 'catherine', 'kathryn', 'katharine', 'kate', 'katie', 'kathy', 'cathy', 'kat', 'katy', 'kadri', 'katrin'],
  ['james', 'jim', 'jimmy', 'jamie'],
  ['thomas', 'tom', 'tommy', 'toomas'],
  ['christopher', 'chris', 'kit', 'topher'],
  ['christina', 'christine', 'kristina', 'kristin', 'kristen', 'chris', 'tina', 'kristiina', 'kristi'],
  ['alexander', 'aleksander', 'alex', 'alec', 'xander', 'sasha', 'sander', 'aleks', 'al'],
  ['albert', 'al', 'bert'],
  ['alan', 'allan', 'allen', 'al'],
  ['alfred', 'al', 'alf', 'fred'],
  ['alexandra', 'aleksandra', 'alex', 'alexa', 'lexi', 'sasha', 'sandra'],
  ['samuel', 'sam', 'sammy'],
  ['samantha', 'sam', 'sammy'],
  ['matthew', 'matt', 'matty', 'mathew', 'matis'],
  ['daniel', 'dan', 'danny'],
  ['danielle', 'dani', 'daniela'],
  ['david', 'dave', 'davey'],
  ['joseph', 'joe', 'joey', 'jose'],
  ['josephine', 'jo', 'josie'],
  ['jennifer', 'jen', 'jenny', 'jenn'],
  ['nicholas', 'nicolas', 'nick', 'nicky', 'nico', 'niko', 'nikolai'],
  ['nicole', 'nikki', 'nicky', 'nicola'],
  ['steven', 'stephen', 'steve', 'stevie'],
  ['anthony', 'antony', 'tony'],
  ['andrew', 'andy', 'drew', 'andres', 'andreas', 'andrus'],
  ['benjamin', 'ben', 'benny', 'benji'],
  ['joshua', 'josh'],
  ['jacob', 'jake', 'jakob'],
  ['jonathan', 'jon', 'jonny', 'johnny'],
  ['john', 'jon', 'johnny', 'jack', 'johan', 'johannes', 'juhan', 'jaan', 'hannes'],
  ['richard', 'rick', 'ricky', 'rich', 'richie', 'dick'],
  ['edward', 'ed', 'eddie', 'ted', 'ned'],
  ['charles', 'charlie', 'chuck', 'chas'],
  ['charlotte', 'charlie', 'lottie'],
  ['patrick', 'pat', 'paddy'],
  ['patricia', 'pat', 'patty', 'trish', 'tricia'],
  ['margaret', 'maggie', 'meg', 'peggy', 'marge', 'greta', 'margit', 'maret'],
  ['rebecca', 'becky', 'becca'],
  ['abigail', 'abby', 'abbie'],
  ['madison', 'maddie', 'maddy'],
  ['jessica', 'jess', 'jessie'],
  ['victoria', 'vicky', 'vicki', 'tori'],
  ['susan', 'sue', 'suzy', 'susie', 'suzanne'],
  ['deborah', 'debbie', 'deb', 'debra'],
  ['gregory', 'greg'],
  ['jeffrey', 'jeff', 'geoffrey', 'geoff'],
  ['timothy', 'tim', 'timmy'],
  ['kenneth', 'ken', 'kenny'],
  ['ronald', 'ron', 'ronnie'],
  ['donald', 'don', 'donny'],
  ['raymond', 'ray'],
  ['lawrence', 'laurence', 'larry'],
  ['gerald', 'gerry', 'jerry'],
  ['zachary', 'zach', 'zack', 'zak'],
  ['nathaniel', 'nathan', 'nate'],
  ['frederick', 'fred', 'freddie', 'freddy'],
  ['peter', 'pete', 'peeter'],
  ['philip', 'phillip', 'phil'],
  ['douglas', 'doug'],
  ['theodore', 'theo', 'ted', 'teddy'],
  ['vincent', 'vince', 'vinny'],
  ['isabella', 'isabel', 'isabelle', 'izzy', 'bella'],
  ['gabriel', 'gabe'],
  ['gabrielle', 'gabriella', 'gabby', 'gabi'],
  ['olivia', 'liv', 'livvy'],
  ['emily', 'em', 'emmy'],
  ['natalie', 'nat'],
  ['natasha', 'tasha', 'nat'],
  ['jacqueline', 'jackie'],
  ['penelope', 'penny'],
  ['valentina', 'valerie', 'val'],
  ['amanda', 'mandy'],
  ['stephanie', 'steph'],
  ['allison', 'alison', 'ali', 'allie'],
  ['anastasia', 'ana', 'stacy', 'nastja'],
  ['kristjan', 'kristian', 'christian', 'kris', 'chris'],
  ['robin', 'rob', 'robbie'],
];

const NICK = new Map<string, Set<number>>();
NICKNAMES.forEach((group, i) => group.forEach((n) => (NICK.get(n) ?? NICK.set(n, new Set()).get(n)!).add(i)));

/** Every first name and short form above. */
export const FIRST_NAMES: string[] = [...NICK.keys()];
/** The other forms of a first name: "joe" → joseph, joey… Empty when it has none. */
export const nicknamesOf = (first: string): string[] => [...(NICK.get(first) ?? [])].flatMap((i) => NICKNAMES[i]);

// Letters that don't decompose into "letter + accent", and Cyrillic (cards are printed in Latin letters).
const SPECIAL: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };
const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'i', є: 'ye', ґ: 'g',
};

/** Lowercased name parts without accents. Hyphenated names become separate parts; single letters stay (initials). */
function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[ßæœøłđðþıа-яёіїєґ]/g, (c) => SPECIAL[c] ?? CYR[c] ?? c)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '') // O'Neil → oneil
    .replace(/[^\p{L}\s-]/gu, ' ')
    .split(/[\s-]+/)
    .filter(Boolean);
}

/** The name as written, plus versions with two neighbouring parts glued ("Mc Donald" → "mcdonald", "Min-jun" → "minjun"). */
function variants(t: string[]): string[][] {
  const out = [t];
  for (let i = 0; i < t.length - 1; i++) out.push([...t.slice(0, i), t[i] + t[i + 1], ...t.slice(i + 2)]);
  return out;
}

const latin = (t: string) => /^[a-z]+$/.test(t);

function typo(a: string, b: string): boolean {
  // One edit (insert, delete, substitute or swap two neighbours), only for names of 5+ letters — short names must match exactly.
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length] <= 1;
}

/**
 * 'strong' = same name (or a typo of it), 'weak' = initial, nickname or short form, null = different.
 * Short forms ("Chris" / "Christopher") only count between two first names, so "Lee" ≠ "Leeds".
 */
function compare(a: string, b: string, firstNames: boolean): 'strong' | 'weak' | null {
  if (a === b) return 'strong';
  const na = NICK.get(a), nb = NICK.get(b);
  if (na && nb && [...na].some((g) => nb.has(g))) return 'weak';
  // A one-letter difference at the very end is usually a different name, not a typo (Robert/Roberta, Daniel/Daniela).
  const endOnly = a.slice(0, -1) === b || b.slice(0, -1) === a || (a.length === b.length && a.slice(0, -1) === b.slice(0, -1));
  if (!endOnly && typo(a, b)) return 'strong';
  if (a.length === 1 || b.length === 1) return a[0] === b[0] ? 'weak' : null;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (firstNames && short.length >= 3 && long.length - short.length >= 2 && long.startsWith(short)) return 'weak';
  return null;
}

function match(s: string[], p: string[], need: number): boolean {
  const used = new Set<number>();
  let pairs = 0, strong = 0;
  // Full names first, so "R" doesn't take the slot "Robert" needs.
  const order = p.map((t, i) => ({ t, i })).sort((x, y) => y.t.length - x.t.length);
  for (const { t, i } of order) {
    let best = -1, bestKind: 'strong' | 'weak' | null = null;
    for (let j = 0; j < s.length; j++) {
      if (used.has(j)) continue;
      const k = compare(t, s[j], i === 0 && j === 0);
      if (k === 'strong') { best = j; bestKind = k; break; }
      if (k === 'weak' && best === -1) { best = j; bestKind = k; }
    }
    if (best === -1) continue;
    used.add(best);
    pairs++;
    if (bestKind === 'strong') strong++;
  }
  return pairs >= need && strong >= 1;
}

/**
 * True when the payer's name plausibly is the searched name: at least two name parts line up (any order),
 * one of them exactly. A missing payer name returns false — callers decide what "no name" means.
 * An email scan has no name to compare with the cardholder's, so it always matches.
 */
export function namesMatch(searched: string, payer: string | null | undefined): boolean {
  if (isEmail(searched)) return true;
  if (!payer || !payer.trim()) return false;
  const s = tokens(searched);
  const p = tokens(payer);
  if (!s.length || !p.length) return false;
  // Searched in a script we can't transliterate (e.g. Chinese, Arabic) while cards are Latin: the payment is the attestation.
  if (!s.some(latin) && p.every(latin)) return true;
  // Two parts must line up whenever the searched name has two (a one-word payer name like "Smith" is not enough).
  const need = Math.min(2, s.filter((t) => t.length > 1).length || s.length);
  return variants(s).some((sv) => variants(p).some((pv) => match(sv, pv, need)));
}
