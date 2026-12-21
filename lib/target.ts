// What a scan is looking for. New scans search an email address (stored in scans.name); older ones a person's name.
// Shared by the server and the browser, so nothing secret belongs here.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const isEmail = (v: string | null | undefined): boolean => !!v && v.length <= 200 && EMAIL.test(v);
export const normalizeEmail = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

/** Mailboxes of a role, not a person. */
const GENERIC = new Set(['info', 'admin', 'hello', 'contact', 'support', 'mail', 'email', 'hi', 'hey', 'me', 'team', 'sales', 'office', 'help', 'billing', 'noreply', 'reply', 'no', 'webmaster', 'postmaster', 'service', 'jobs', 'press', 'marketing', 'test']);
/** Providers anyone can sign up with: the domain says nothing about the person. Compared without the ending (yahoo.co.uk). */
const FREE = new Set(['gmail', 'googlemail', 'yahoo', 'ymail', 'hotmail', 'outlook', 'icloud', 'proton', 'protonmail', 'pm', 'live', 'msn', 'aol', 'me', 'mac', 'mail', 'gmx', 'yandex', 'fastmail', 'zoho', 'hey']);

export type EmailTarget = {
  email: string;
  /** The username part, when it could belong to a person. */
  handle: string | null;
  /** Unusual enough to mean this person wherever it is written. Otherwise ("jonathan") it only counts as a username. */
  distinctive: boolean;
  /** "alex.mercer94" → ["alex", "mercer"] */
  nameParts: string[] | null;
  /** The word to look for next to a custom domain: "robin" for robin@drealm.ee. */
  person: string | null;
  /** Only for a domain that isn't a free provider. */
  domain: string | null;
  brand: string | null;
};

/** "drealm.ee" → "drealm", "mail.company.co.uk" → "company" */
function brandOf(domain: string) {
  const labels = domain.split('.');
  labels.pop();
  if (labels.length > 1 && /^(co|com|net|org|ac|edu|gov)$/.test(labels[labels.length - 1])) labels.pop();
  return labels[labels.length - 1] ?? domain;
}

export function parseEmail(value: string): EmailTarget {
  const email = normalizeEmail(value).replace(/"/g, '');
  const at = email.lastIndexOf('@');
  const local = email.slice(0, at).replace(/\+.*$/, ''); // alex+shop@… is alex@…
  const domain = email.slice(at + 1);
  const brand = brandOf(domain);
  const custom = !FREE.has(brand);

  const parts = local.split(/[._-]+/).map((p) => p.replace(/^\d+|\d+$/g, '')).filter(Boolean);
  const generic = parts.some((p) => GENERIC.has(p));
  const handle = local.length >= 4 && !generic && /[a-z]/.test(local) ? local : null;
  return {
    email,
    handle,
    distinctive: !!handle && (/[\d._-]/.test(handle) || handle.length >= 12),
    nameParts: !generic && parts.length >= 2 && parts.every((p) => /^[a-z]{2,}$/.test(p)) ? parts : null,
    person: custom && !generic ? (parts.filter((p) => p.length >= 3).sort((a, b) => b.length - a.length)[0] ?? null) : null,
    domain: custom ? domain : null,
    brand: custom && brand.length >= 4 ? brand : null,
  };
}

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A human name for the target: the name itself, or the one an email spells out ("Alex Mercer"). null when there isn't one. */
export function personName(target: string): string | null {
  if (!isEmail(target)) return target;
  return parseEmail(target).nameParts?.map(title).join(' ') ?? null;
}

/** First name for a greeting. Never guessed from an email address. */
export const firstName = (target: string): string | null => (isEmail(target) ? null : target.split(' ')[0]);
/** "Robin, we dug up…" for a name, "We dug up…" for an email. */
export function address(target: string, sentence: string) {
  const first = firstName(target);
  return first ? `${first}, ${sentence}` : title(sentence);
}
