import { FIRST_NAMES, nicknamesOf } from './namematch';
import { parseEmail, type EmailTarget } from './target';

// What an email address leads to besides itself: "joegriffin79" → "joegriffin" → Joe Griffin.
// Used by the search (lib/search/web.ts) for its looser "possible" matches, and by the results page for the clues in the address.

/** Common first names that have no short form in lib/namematch.ts. Only used to split "joegriffin" into two words. */
const MORE_FIRST_NAMES =
  'aaron adam adrian aidan amy andrea angela anna anne ashley austin barbara beatrice brandon brenda brian bruce bryan caleb cameron carl carla carlos carol caroline cheryl claire connor craig cynthia dale darren dawn dean deborah debra denise dennis derek diana diane diego dominic donna dylan eleanor elena ellen eric erica erik erin ethan eva evan felix fiona frances francis frank gary gavin george gina glenn grace graham greg gregory hannah harold harry heather heidi helen henry holly howard hugo ian ingrid isaac ivan jared jason jean jeff jeffrey jeremy jesse joan joanna joel jordan jorge juan judith judy julia julian julie justin karen karl keith kelly kevin kimberly kyle laura lauren leah leo leon leonard leslie linda lindsay logan louis lucas lucy luis luke maria marcus maria marie mark marta martha martin mary mason megan melanie melissa mia michelle miguel miles molly monica morgan nancy naomi neil nina noah nora oliver oscar owen pamela paul paula phoebe rachel ralph randy renee roger rosa rose ross roy russell ruth ryan sabrina sara sarah scott sean sergio seth shane shannon sharon shaun shawn sheila simon sofia sophia sophie spencer stanley stella stuart sue sylvia tanya teresa terry tiffany todd tracy travis trevor tyler vanessa vera veronica victor viktor virginia walter wayne wendy wesley yvonne zoe'.split(' ');
const FIRST = new Set([...FIRST_NAMES, ...MORE_FIRST_NAMES].filter((n) => n.length >= 3));
/** A first name common enough to split a username on ("joegriffin" → joe + griffin). Lower case, 3+ letters. */
export const isFirstName = (w: string) => FIRST.has(w);

export type HandleVariants = {
  /** The username without digits or separators at its ends: "joegriffin79" → "joegriffin", "john.smith92" → "john.smith". Null when that changes nothing. */
  stripped: string | null;
  /** Letters only: "john.smith92" → "johnsmith". Null when too short (under 5), or only a first name (that would match everybody called that). */
  base: string | null;
  /** The name it spells out, first and last: from its separators, or guessed from a known first name. */
  name: [first: string, last: string] | null;
  /** First names that go with it: joe → joe, joseph, joey… */
  firsts: string[];
};

/** "joegriffin" → ["joe", "griffin"]; also "griffinjoseph". Null for a plain word, a lone first name, or a remainder too short to be a surname. */
function splitName(word: string): [string, string] | null {
  if (!/^[a-z]+$/.test(word) || FIRST.has(word)) return null;
  for (let n = word.length - 4; n >= 3; n--) if (FIRST.has(word.slice(0, n))) return [word.slice(0, n), word.slice(n)];
  for (let n = word.length - 4; n >= 4; n--) if (FIRST.has(word.slice(-n))) return [word.slice(-n), word.slice(0, -n)];
  return null;
}

export function handleVariants(t: EmailTarget): HandleVariants {
  if (!t.handle) return { stripped: null, base: null, name: null, firsts: [] };
  const trimmed = t.handle.replace(/^[^a-z]+|[^a-z]+$/g, '');
  const letters = t.handle.replace(/[^a-z]/g, '');
  const words = t.handle.split(/[^a-z]+/).filter((w) => w.length > 1); // "joe79griffin" too
  const name: [string, string] | null = t.nameParts
    ? [t.nameParts[0], t.nameParts[t.nameParts.length - 1]]
    : words.length === 2 && FIRST.has(words[0])
      ? [words[0], words[1]]
      : words.length === 1
        ? splitName(words[0])
        : null;
  return {
    stripped: trimmed !== t.handle && trimmed.length >= 5 && !FIRST.has(trimmed) ? trimmed : null,
    base: letters.length >= 5 && !FIRST.has(letters) ? letters : null,
    name,
    firsts: name ? [...new Set([name[0], ...nicknamesOf(name[0])])] : [],
  };
}

export type AddressClue = { fact: string; why: string };

/** What the address tells a stranger by itself. Read off the address, so true whatever the search finds. */
export function addressClues(email: string): AddressClue[] {
  const t = parseEmail(email);
  const out: AddressClue[] = [];
  if (t.handle) out.push({ fact: `“${t.handle}” is a username anyone can search.`, why: 'If you signed up with it anywhere else, those accounts can be traced from your address.' });
  if (t.nameParts) out.push({ fact: `It spells out a name: ${t.nameParts.map((p) => p[0].toUpperCase() + p.slice(1)).join(' ')}.`, why: 'A name is all a people-search site needs.' });
  const digits = t.handle?.match(/(?:^|\D)(19[4-9]\d|20[01]\d|[4-9]\d|0\d|1[0-2])$/)?.[1];
  if (digits) out.push({ fact: `It ends in ${digits}.`, why: 'People often read digits like these as a birth year.' });
  if (t.domain) out.push({ fact: `It names a domain: ${t.domain}.`, why: 'That site, and its saved copies, can lead back to you.' });
  return out;
}
