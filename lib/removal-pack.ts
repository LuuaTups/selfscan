// The DIY Removal Pack ($9.99 once, lib/config.ts → REMOVAL_PACK): everything in it is built from this scan's own findings.
// A checklist item per real finding (with the site's own opt-out page, the steps and a realistic processing time), five
// request letters prefilled with the buyer's details and the exact URLs found, and the same as a PDF.
// Mirror sends nothing: the buyer submits every request themselves. Pure (no database), so it is unit-tested.

import { createHash } from 'node:crypto';
import type { Finding } from './search/types';
import { fixFor } from './fixes';
import { isBreach, isPossible, matched } from './scoring';
import { PdfDoc, type Rgb } from './pdf';

export type PackCategory = 'data_broker' | 'account' | 'photo' | 'archive' | 'other';

export const PACK_CATEGORY_LABEL: Record<PackCategory, string> = {
  data_broker: 'Data-broker listings',
  account: 'Accounts and profiles',
  photo: 'Photos and Google results',
  archive: 'Archived pages',
  other: 'Other pages that mention you',
};

export type PackLink = { label: string; url: string };

export type ChecklistItem = {
  /** Stable across page loads and re-generations: a hash of the category and the finding's URL (or its id). */
  key: string;
  title: string;
  site: string;
  category: PackCategory;
  /** Where we found it. */
  findingUrl: string | null;
  /** The official opt-out / removal page. */
  removalUrl: string;
  removalLabel: string;
  /** The site takes removal requests by email. */
  removalEmail: string | null;
  /** Further official pages for the same item (Google's tools). */
  links: PackLink[];
  steps: string[];
  processingTime: string;
  /** A possible match: it may be someone with the same name. */
  possible: boolean;
  done: boolean;
};

export type LetterId = 'gdpr' | 'ccpa' | 'broker' | 'google' | 'wayback';

export type Letter = {
  id: LetterId;
  title: string;
  /** When to use it. */
  use: string;
  /** Recipient; null = the buyer fills in the company's privacy contact. */
  to: string | null;
  subject: string;
  body: string;
  /** Opens it in their own mail app. null for the Google template (it is pasted into Google's form). */
  mailto: string | null;
  /** The URLs from the scan it names. */
  urls: string[];
};

export type RemovalPack = {
  scanId: string;
  /** The searched email or name. */
  target: string;
  name: string | null;
  email: string | null;
  scanDate: string;
  /** 30 days after the scan: when a re-scan shows what has gone. */
  recheckDate: string;
  items: ChecklistItem[];
  letters: Letter[];
  counts: Record<PackCategory, number>;
  done: number;
};

export type PackInput = {
  scanId: string;
  target: string;
  name?: string | null;
  email?: string | null;
  scanDate: Date | string;
  findings: Finding[];
  /** Photos the search found (scans.discovered_images). */
  images?: string[];
  /** item_key → done, from removal_pack_progress. */
  progress?: Record<string, boolean>;
};

// ---- Official pages ----
export const GOOGLE_RESULTS_ABOUT_YOU = 'https://myactivity.google.com/results-about-you';
export const GOOGLE_OUTDATED = 'https://search.google.com/search-console/remove-outdated-content';
export const ARCHIVE_HELP = 'https://help.archive.org/help/how-do-i-request-to-remove-something-from-archive-org/';
export const ARCHIVE_EMAIL = 'info@archive.org';

const GOOGLE_LINKS: PackLink[] = [
  { label: 'Google: Results about you', url: GOOGLE_RESULTS_ABOUT_YOU },
  { label: 'Google: Remove outdated content', url: GOOGLE_OUTDATED },
];

// ---- Processing times: what the sites themselves say (app/delete-data-brokers, app/remove-from-spokeo), else a cautious range ----
const BROKER_TIME: Record<string, string> = {
  'spokeo.com': '24-48 hours after you confirm (Spokeo’s stated time)',
  'truepeoplesearch.com': 'About 3 days after you confirm',
  'fastpeoplesearch.com': 'About 3 days after you confirm',
};
const TIME = {
  broker: '3-7 business days after you confirm; allow up to 45 days',
  google: 'Usually a few days; Google can take a few weeks',
  account: 'Immediate once you change it; Google can show the old page for a few days to weeks',
  photo: 'Immediate where you posted it yourself; others answer in their own time, then Google: usually a few days',
  archive: 'No set time: the Archive reviews each request by hand; allow up to 30 days before following up',
  other: 'Up to the site owner (often 1-4 weeks); Google: usually a few days after the page changes',
};

const isArchive = (domain: string, url?: string | null) => /(^|\.)archive\.org$/i.test(domain) || /^https?:\/\/(web\.)?archive\.org\//i.test(url ?? '');
const googleTool = (url?: string) => url === GOOGLE_OUTDATED || url === GOOGLE_RESULTS_ABOUT_YOU;

export const itemKey = (category: PackCategory, ref: string) => createHash('sha256').update(`${category}|${ref}`).digest('hex').slice(0, 20);

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function fromFinding(f: Finding): Omit<ChecklistItem, 'done'> {
  const fix = fixFor(f);
  const found = f.url ?? null;
  const possible = isPossible(f);
  const lead = found ? [`Open the page we found and check it is about you: ${found}`] : [];

  if (isArchive(f.sourceDomain, f.url)) {
    return {
      key: itemKey('archive', found ?? f.id),
      title: 'Ask the Internet Archive to remove this archived page',
      site: 'Wayback Machine (archive.org)',
      category: 'archive',
      findingUrl: found,
      removalUrl: ARCHIVE_HELP,
      removalLabel: 'Internet Archive: how to request removal',
      removalEmail: ARCHIVE_EMAIL,
      links: [],
      steps: [
        ...lead,
        `Email ${ARCHIVE_EMAIL} (the "Wayback Machine exclusion request" letter in this pack is ready to send).`,
        'List the exact archived URL(s), the time period you want excluded, and when you controlled the site or account.',
        'Explain in a sentence why; the Archive’s team reviews each request and replies by email.',
      ],
      processingTime: TIME.archive,
      possible,
    };
  }

  const category: PackCategory = f.category === 'broker' ? 'data_broker' : f.category === 'old_account' || f.category === 'social' ? 'account' : f.category === 'photo' ? 'photo' : 'other';
  const removalUrl = fix.url ?? (found ?? GOOGLE_RESULTS_ABOUT_YOU);
  const links = category === 'data_broker' && !googleTool(fix.url) ? [GOOGLE_LINKS[0]] : category === 'account' && fix.url ? [] : GOOGLE_LINKS.filter((l) => l.url !== removalUrl);
  const time =
    category === 'data_broker'
      ? googleTool(fix.url) ? TIME.google : (BROKER_TIME[f.sourceDomain] ?? TIME.broker)
      : category === 'account' ? TIME.account : category === 'photo' ? TIME.photo : TIME.other;
  return {
    key: itemKey(category, found ?? f.id),
    title: fix.action,
    site: f.sourceName || f.sourceDomain,
    category,
    findingUrl: found,
    removalUrl,
    removalLabel: googleTool(removalUrl) ? (removalUrl === GOOGLE_OUTDATED ? 'Google: Remove outdated content' : 'Google: Results about you') : `${f.sourceName || hostOf(removalUrl)}: official page`,
    removalEmail: fix.email ?? null,
    links,
    steps: [...lead, ...fix.steps],
    processingTime: time,
    possible,
  };
}

function fromImage(url: string): Omit<ChecklistItem, 'done'> {
  return {
    key: itemKey('photo', url),
    title: 'Remove an indexed photo of you',
    site: hostOf(url),
    category: 'photo',
    findingUrl: url,
    removalUrl: GOOGLE_RESULTS_ABOUT_YOU,
    removalLabel: 'Google: Results about you',
    removalEmail: null,
    links: [GOOGLE_LINKS[1]],
    steps: [
      `Open the photo we found and check it is of you: ${url}`,
      `Delete it or make it private where it was posted. If someone else posted it, ask them or the site (${hostOf(url)}) to take it down.`,
      'Once it is gone from the site, paste the photo’s address into Google’s "Remove outdated content" tool so Google drops its copy.',
      'If it is still online and shows your contact details or is a personal image shared without consent, request removal in "Results about you" (Google account needed).',
    ],
    processingTime: TIME.photo,
    possible: false,
  };
}

const fmtDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** The checklist and letters for one scan. Only real findings go in: no finding, no item. */
export function buildRemovalPack(input: PackInput): RemovalPack {
  const visible = matched(input.findings).filter((f) => !isBreach(f));
  const raw = [...visible.map(fromFinding), ...(input.images ?? []).map(fromImage)];
  const seen = new Set<string>();
  const order: PackCategory[] = ['data_broker', 'account', 'photo', 'archive', 'other'];
  const items: ChecklistItem[] = raw
    .filter((i) => (seen.has(i.key) ? false : (seen.add(i.key), true)))
    .map((i) => ({ ...i, done: !!input.progress?.[i.key] }))
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || Number(a.possible) - Number(b.possible));

  const counts = Object.fromEntries(order.map((c) => [c, items.filter((i) => i.category === c).length])) as Record<PackCategory, number>;
  const scanDate = new Date(input.scanDate);
  const recheck = new Date(scanDate.getTime() + 30 * 86_400_000);
  const pack: RemovalPack = {
    scanId: input.scanId,
    target: input.target,
    name: input.name?.trim() || null,
    email: input.email?.trim() || null,
    scanDate: scanDate.toISOString(),
    recheckDate: recheck.toISOString(),
    items,
    letters: [],
    counts,
    done: items.filter((i) => i.done).length,
  };
  pack.letters = buildLetters(pack);
  return pack;
}

// ---- Letters ----

const mailto = (to: string | null, subject: string, body: string) => `mailto:${to ?? ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
const list = (urls: string[], none: string) => (urls.length ? urls.map((u) => `- ${u}`).join('\n') : none);

export function buildLetters(pack: Pick<RemovalPack, 'items' | 'name' | 'email' | 'target'>): Letter[] {
  const name = pack.name ?? '[Your full name]';
  const email = pack.email ?? '[Your email address]';
  const urlsOf = (cats: PackCategory[]) => [...new Set(pack.items.filter((i) => cats.includes(i.category) && i.findingUrl).map((i) => i.findingUrl!))];
  const pages = urlsOf(['data_broker', 'account', 'other', 'photo']);
  const brokers = urlsOf(['data_broker']);
  const google = urlsOf(['data_broker', 'photo', 'other', 'account']);
  const archived = urlsOf(['archive']);
  const searched = pack.target && pack.target !== pack.email ? `\nSearched as: ${pack.target}` : '';
  const sign = `Kind regards,\n${name}\n${email}`;
  const idLines = `Full name: ${name}\nEmail address: ${email}${searched}`;
  const noUrls = '- [Paste the address of the page about me]';

  const gdprBody = `Dear Data Protection Officer,

I am writing to request the erasure of my personal data under Article 17 of the General Data Protection Regulation (GDPR) and, where it applies, the UK GDPR.

${idLines}

The personal data I want erased includes, but is not limited to, the information published at:
${list(pages, noUrls)}

Please:
1. Erase all personal data you hold about me, including the pages above and any copies, backups and records derived from them.
2. Stop processing my personal data, and confirm you will not publish, sell or share it again (Article 21).
3. Tell any third parties you disclosed my data to about this erasure (Article 19).
4. Confirm in writing once this is done.

You must reply without undue delay and within one month of receiving this request (Article 12(3)). Please use the details above only to find and erase my data.

${sign}`;

  const ccpaBody = `To the Privacy Team,

I am a California resident and I am exercising my rights under the California Consumer Privacy Act, as amended by the California Privacy Rights Act (CCPA/CPRA).

${idLines}

I request that you:
1. Delete all personal information you have collected about me (Cal. Civ. Code § 1798.105), including the information at:
${list(pages, noUrls)}
2. Do not sell or share my personal information (§ 1798.120), and limit the use of any sensitive personal information (§ 1798.121).
3. Direct your service providers and contractors to delete my personal information as well.

Please confirm receipt within 10 business days and respond within 45 calendar days, as the law requires. Use the details above only to verify and process this request.

${sign}`;

  const brokerBody = `Hello,

Please remove my listing(s) from your website and opt me out of the sale and sharing of my personal information.

${idLines}

My listing(s):
${list(brokers.length ? brokers : pages, noUrls)}

Please remove these listings and any other records about me, including those on affiliated or partner sites, suppress my information so it does not reappear, and confirm by reply once it is done.

Thank you,
${name}
${email}`;

  const googleBody = `Request to remove results about me from Google Search

${idLines}

These pages appear in Google Search for my name or email address and show my personal information:
${list(google, noUrls)}

- For a page that still shows my contact details (phone number, home address, email): please remove it from Search results under Google's "Results about you" policy.
- For a page or photo that has already been removed or changed by its site: please refresh the result, which is outdated.

Where to submit:
- Results about you: ${GOOGLE_RESULTS_ABOUT_YOU}
- Remove outdated content: ${GOOGLE_OUTDATED} (paste one URL at a time)`;

  const waybackBody = `Dear Internet Archive team,

I am requesting the exclusion of the following archived pages from the Wayback Machine, because they contain my personal information:
${list(archived, '- [Paste the web.archive.org address of the page]')}

${idLines}
Time period to exclude: all captures of the pages above
[If you controlled the site or account: say when, e.g. "I ran this site from 2014 to 2019."]

Reason: these pages publish my personal information and I no longer want it publicly available.

Please confirm by reply once the pages have been excluded.

${sign}`;

  const L = (id: LetterId, title: string, use: string, to: string | null, subject: string, body: string, urls: string[], mail = true): Letter => ({
    id, title, use, to, subject, body, urls, mailto: mail ? mailto(to, subject, body) : null,
  });
  return [
    L('gdpr', 'GDPR Article 17 erasure request', 'EU and UK residents, to any company that holds your data. Add the company’s privacy email as the recipient.', null, 'Erasure request under Article 17 GDPR', gdprBody, pages),
    L('ccpa', 'CCPA/CPRA delete request', 'California residents, to any business or data broker. Add its privacy email as the recipient.', null, 'CCPA/CPRA request to delete and to opt out of sale/sharing', ccpaBody, pages),
    L('broker', 'Data-broker opt-out request', 'Any people-search site that takes opt-outs by email, or when its web form fails.', null, 'Opt-out request: please remove my listing', brokerBody, brokers.length ? brokers : pages),
    L('google', 'Google removal request (Results about you / outdated content)', 'Paste the relevant parts into Google’s forms; Google does not take these by email.', null, 'Google Search removal request', googleBody, google, false),
    L('wayback', 'Wayback Machine exclusion request', archived.length ? 'For the archived pages found in this scan.' : 'No archived page was found in this scan; use it if you find one later.', ARCHIVE_EMAIL, 'Wayback Machine exclusion request', waybackBody, archived),
  ];
}

// ---- PDF ----

const INK: Rgb = [0.07, 0.08, 0.1];
const MUTE: Rgb = [0.38, 0.4, 0.45];
const GREEN: Rgb = [0.17, 0.52, 0.36];

export function generateRemovalPackPdf(pack: RemovalPack, brand = 'Mirror'): Uint8Array {
  const doc = new PdfDoc(`${brand} Removal Pack · ${pack.scanId}`);
  doc.text(`${brand} Removal Pack`, { size: 22, bold: true, color: INK, after: 4 });
  doc.text(`Your personal removal checklist and request letters, built from your scan of ${fmtDate(new Date(pack.scanDate))}.`, { size: 11, color: MUTE, after: 10 });

  doc.text('Scan summary', { size: 14, bold: true, before: 4, after: 2 });
  doc.text(`Searched: ${pack.target}`, { size: 10 });
  if (pack.name) doc.text(`Name: ${pack.name}`, { size: 10 });
  if (pack.email) doc.text(`Email: ${pack.email}`, { size: 10 });
  doc.text(`Items to remove: ${pack.items.length} (${pack.done} done, ${pack.items.length - pack.done} pending)`, { size: 10 });
  for (const [c, n] of Object.entries(pack.counts)) if (n) doc.text(`${PACK_CATEGORY_LABEL[c as PackCategory]}: ${n}`, { size: 10, indent: 12 });
  doc.text(`Suggested re-check: ${fmtDate(new Date(pack.recheckDate))} (30 days after the scan). Run a new scan then to see what is gone.`, { size: 10, before: 4 });
  doc.text(
    `This is a do-it-yourself pack: ${brand} does not submit any removal for you. You send each request yourself, using the links and letters below. Sites decide how fast they act, and some may refuse or re-list you later.`,
    { size: 9.5, color: MUTE, before: 6 },
  );
  doc.rule();

  doc.text('Your removal checklist', { size: 14, bold: true, after: 4 });
  if (!pack.items.length) doc.text('This scan found nothing that needs removing.', { size: 10, color: MUTE });
  pack.items.forEach((it, i) => {
    doc.keep(90);
    doc.text(`${i + 1}. ${it.title}`, { size: 11.5, bold: true, before: i ? 10 : 2 });
    doc.text(`${it.done ? 'DONE' : 'PENDING'}  ·  ${PACK_CATEGORY_LABEL[it.category]}  ·  ${it.site}${it.possible ? '  ·  possible match: check it is you first' : ''}`, {
      size: 9,
      bold: it.done,
      color: it.done ? GREEN : MUTE,
    });
    if (it.findingUrl) doc.text(`Found at: ${it.findingUrl}`, { size: 9.5 });
    doc.text(`Removal page: ${it.removalUrl}`, { size: 9.5 });
    if (it.removalEmail) doc.text(`Removal email: ${it.removalEmail}`, { size: 9.5 });
    for (const l of it.links) doc.text(`${l.label}: ${l.url}`, { size: 9.5 });
    doc.text(`Expected processing time: ${it.processingTime}`, { size: 9.5 });
    it.steps.forEach((s, j) => doc.item(`${j + 1}.`, s, { size: 9.5, indent: 6 }));
  });

  for (const l of pack.letters) {
    doc.newPage();
    doc.text(l.title, { size: 15, bold: true, after: 2 });
    doc.text(l.use, { size: 9.5, color: MUTE, after: 6 });
    doc.text(`To: ${l.to ?? (l.mailto ? '[the company’s privacy or data-protection email]' : 'Google’s online forms (links below)')}`, { size: 10 });
    doc.text(`Subject: ${l.subject}`, { size: 10, after: 8 });
    doc.text(l.body, { size: 10, leading: 1.45 });
  }
  return doc.toBytes();
}
