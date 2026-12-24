// The order of the blurred preview rows (lib/view.ts → tierOf, buildTeaser, sealedOrder; lib/spread.ts → rankRows):
// findings tied to the address or username first, then likely, then possible, and a namesake's crime or death page last;
// one row per source before any source repeats, so five GitHub commit rows can't push the breaches and profiles off the
// first screen. Nothing is ever dropped from the file or the counts.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Finding } from '@/lib/search/types';
import { buildTeaser, lock, sealedOrder, siteKey, tierOf } from '@/lib/view';
import { rankRows, spreadSites } from '@/lib/spread';
import type { Kind } from '@/lib/intents';

let n = 0;
const f = (over: Partial<Finding>): Finding => ({
  id: `f${++n}`,
  candidateId: null,
  category: 'mention',
  sourceName: 'Web',
  sourceDomain: 'example.org',
  title: 'A page about something here',
  surprise: 0.5,
  confidence: 'likely',
  ...over,
});

const breach = (name: string, surprise = 0.6, password = true) =>
  f({ category: 'old_account', sourceName: name, sourceDomain: 'xposedornot.com', title: `${name} breach`, signal: password ? 'password_breach' : 'breach', confidence: 'sure', surprise });
const commit = (repo: string) =>
  f({ category: 'old_account', sourceName: 'GitHub', sourceDomain: 'github.com', title: `Commits in ${repo}`, url: `https://github.com/${repo}`, confidence: 'sure', surprise: 0.9 });

describe('tierOf', () => {
  test('breaches and sure findings are tied to them', () => {
    assert.equal(tierOf(breach('Adobe')), 0);
    assert.equal(tierOf(commit('a/b')), 0);
    assert.equal(tierOf(f({ confidence: 'sure', category: 'social' })), 0);
  });
  test('likely, unrecorded and possible matches', () => {
    assert.equal(tierOf(f({ confidence: 'likely' })), 1);
    assert.equal(tierOf(f({ confidence: undefined })), 1);
    assert.equal(tierOf(f({ confidence: 'possible' })), 2);
  });
  test("a namesake's crime, arrest or death page on a name alone goes last, whatever its label", () => {
    assert.equal(tierOf(f({ title: 'John Smith Being Held On $2M Bond In Hamden Double Shooting', url: 'https://dailyvoice.com/x' })), 3);
    assert.equal(tierOf(f({ title: 'James Best Obituary', url: 'https://www.legacy.com/us/obituaries/name/james-best-obituary' })), 3);
    assert.equal(tierOf(f({ confidence: 'possible', title: 'Exeter Police Log', url: 'https://seacoastonline.com/story/news/local/police-log' })), 3);
  });
  test('a breach or a sure find is never demoted by its wording', () => {
    assert.equal(tierOf(f({ confidence: 'sure', title: 'Obituary notices forum account' })), 0);
    assert.equal(tierOf(breach('Funeral Home Software')), 0);
  });
});

describe('siteKey', () => {
  test('each named breach is its own source; other rows are keyed by site', () => {
    assert.notEqual(siteKey(breach('Adobe')), siteKey(breach('Canva')));
    assert.equal(siteKey(commit('a/b')), siteKey(commit('c/d')));
  });
});

describe('spreadSites / rankRows', () => {
  test('spreadSites keeps the default behaviour and skips sources already shown', () => {
    const items = [{ sourceDomain: 'a', i: 1 }, { sourceDomain: 'a', i: 2 }, { sourceDomain: 'b', i: 3 }];
    assert.deepEqual(spreadSites(items).map((x) => x.i), [1, 3, 2]);
    assert.deepEqual(spreadSites(items, (x) => x.sourceDomain, ['b']).map((x) => x.i), [1, 2, 3]);
  });
  test('a weaker tier never goes before a stronger one, and nothing is dropped', () => {
    const items = [
      { sourceDomain: 'x', t: 2, k: 'mention' as const },
      { sourceDomain: 'y', t: 0, k: 'social' as const },
      { sourceDomain: 'z', t: 3, k: 'mention' as const },
      { sourceDomain: 'w', t: 1, k: 'photo' as const },
      { sourceDomain: 'y', t: 0, k: 'social' as const },
    ];
    const out = rankRows(items, { kindOf: (i) => i.k, order: ['social', 'mention', 'photo'], tierOf: (i) => i.t });
    assert.deepEqual(out.map((i) => i.t), [0, 0, 1, 2, 3]);
    assert.equal(out.length, items.length);
    assert.deepEqual(new Set(out), new Set(items));
  });
  test('with lead, that kind goes first, strongest first', () => {
    const items = [
      { sourceDomain: 'a', t: 0, k: 'social' as const },
      { sourceDomain: 'b', t: 2, k: 'photo' as const },
      { sourceDomain: 'c', t: 1, k: 'photo' as const },
    ];
    const out = rankRows(items, { kindOf: (i) => i.k, order: ['social', 'photo'], tierOf: (i) => i.t, lead: 'photo' });
    assert.deepEqual(out.map((i) => i.sourceDomain), ['c', 'b', 'a']);
  });
});

/** A mailbox like the owner's: five breaches, five repos with commits made with the address, a profile. */
function ownerLike() {
  return [
    commit('o/one'), commit('o/two'), commit('o/three'), commit('o/four'), commit('o/five'),
    breach('Adobe', 0.7), breach('Canva', 0.6), breach('LinkedIn', 0.65), breach('Dropbox', 0.5, false), breach('Trello', 0.4, false),
    f({ category: 'social', sourceName: 'Gravatar', sourceDomain: 'gravatar.com', title: 'Gravatar profile', confidence: 'sure', surprise: 0.3 }),
  ];
}

describe('buildTeaser order', () => {
  test('GitHub commit rows do not crowd out breaches: every other source shows before a second commit row', () => {
    const findings = ownerLike();
    const order: Kind[] = ['breach', 'social', 'mention', 'photo', 'old_account', 'broker'];
    const t = buildTeaser(findings, undefined, 6, order);
    const sealed = sealedOrder([...(t.half ? [t.half] : []), ...(t.full ? [lock(t.full)] : []), ...t.locked], order);
    const firstRepeat = sealed.findIndex((r, i) => sealed.slice(0, i).some((p) => p.sourceDomain === 'github.com') && r.sourceDomain === 'github.com');
    const breachRows = sealed.filter((r) => r.kind === 'breach').length;
    const breachIdx = sealed.map((r, i) => (r.kind === 'breach' ? i : -1)).filter((i) => i >= 0);
    assert.ok(firstRepeat === -1 || breachIdx.every((i) => i < firstRepeat), `breaches at ${breachIdx}, second commit row at ${firstRepeat}`);
    assert.ok(breachRows >= 4, 'the breaches visible in the preview');
    assert.equal(sealed.filter((r) => r.sourceDomain === 'github.com').length <= 5, true);
  });

  test('counts stay truthful: every finding is shown, hidden or counted in "more"', () => {
    const findings = ownerLike();
    const t = buildTeaser(findings, undefined, 6);
    assert.equal(t.compiledCount, findings.length + 6);
    const ids = new Set([t.full?.id, t.half?.id, t.hidden?.id, ...t.rest.map((r) => r.id)].filter(Boolean));
    assert.equal(ids.size, findings.length);
  });

  test('namesake rows never sit above anything tied to them; crime/death pages come last', () => {
    const findings = [
      f({ title: 'John Smith Being Held On $2M Bond In Hamden Double Shooting', sourceDomain: 'dailyvoice.com', url: 'https://dailyvoice.com/a', surprise: 0.99 }),
      f({ title: 'John Smith obituary', sourceDomain: 'legacy.com', url: 'https://www.legacy.com/us/obituaries/name/john-smith', surprise: 0.95 }),
      f({ category: 'social', title: 'John Smith - Stack Overflow', sourceDomain: 'stackoverflow.com', confidence: 'possible', surprise: 0.4 }),
      f({ category: 'social', title: 'John Smith user 2 - Stack Overflow', sourceDomain: 'stackoverflow.com', confidence: 'possible', surprise: 0.4 }),
      f({ category: 'social', title: 'johnsmith on GitHub', sourceDomain: 'github.com', confidence: 'sure', surprise: 0.3 }),
      breach('Adobe', 0.5),
      f({ title: "John Smith's beer", sourceDomain: 'mirror.co.uk', confidence: 'likely', surprise: 0.6 }),
    ];
    const t = buildTeaser(findings, undefined, 6);
    assert.equal(t.full?.sourceDomain, 'github.com', 'the visible one is the exact-username profile, not a namesake page');
    assert.notEqual(t.hidden?.id, findings[0].id);
    const tiers = [t.half, ...t.locked].filter(Boolean).map((r) => r!.tier);
    assert.deepEqual(tiers, [...tiers].sort((a, b) => a - b), `tiers in order: ${tiers}`);
    const last = t.rest.slice(-2).map((r) => r.sourceDomain).sort();
    assert.deepEqual(last, ['dailyvoice.com', 'legacy.com']);
  });

  test('only weak matches: a namesake crime page is still never the fully visible one', () => {
    const findings = [
      f({ title: 'John Smith arrested after crash', sourceDomain: 'news.example', url: 'https://news.example/arrest', surprise: 0.9 }),
      f({ category: 'social', title: 'John Smith - Stack Overflow', sourceDomain: 'stackoverflow.com', confidence: 'possible', surprise: 0.4 }),
    ];
    const t = buildTeaser(findings);
    assert.equal(t.full?.sourceDomain, 'stackoverflow.com');
  });
});

describe('sealedOrder', () => {
  const order: Kind[] = ['breach', 'social', 'mention'];
  test('the preview row moves up into the first screen, but never above a stronger row', () => {
    const rows = [breach('A'), breach('B'), breach('C'), breach('D'), f({ category: 'social', confidence: 'possible', sourceDomain: 's.com' })].map(lock);
    const half = { ...lock(f({ category: 'mention', confidence: 'likely', sourceDomain: 'm.com', title: 'Words of a title here' })), preview: 'Words of a' };
    const out = sealedOrder([...rows, half], order);
    assert.ok(out.indexOf(half) > 3, 'a likely row does not jump over sure breaches');
    const strong = { ...half, tier: 0 as const, id: 'strong' };
    const out2 = sealedOrder([...rows.slice(0, 4), lock(f({ sourceDomain: 'q.com', confidence: 'sure' })), strong], order);
    assert.ok(out2.indexOf(strong) <= 3, 'a preview row of the same tier is moved up');
  });
});
