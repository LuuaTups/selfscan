// lib/search/direct.ts with a stubbed fetch: the keyless account lookups, how sure each one is, the cache of identical
// lookups, and how a site that refuses is left alone.
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { directLookups, profileConfidence, resetDirect } from '@/lib/search/direct';
import { parseEmail } from '@/lib/target';
import { handleVariants } from '@/lib/handles';

type Route = [RegExp, (url: string) => Response | Promise<Response>];
const realFetch = globalThis.fetch;
let asked: string[] = [];
let routes: Route[] = [];

const json = (v: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', ...headers } });
const missing = () => new Response('not found', { status: 404 });

beforeEach(() => {
  resetDirect();
  asked = [];
  routes = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    asked.push(url);
    const r = routes.find(([re]) => re.test(url));
    return r ? r[1](url) : missing();
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  resetDirect();
});

const lookups = (email: string, city?: string) => {
  const t = parseEmail(email);
  return directLookups(t, handleVariants(t), email, city);
};
const byDomain = (hits: Awaited<ReturnType<typeof lookups>>['hits'], d: string) => hits.filter((h) => h.finding.sourceDomain === d).map((h) => h.finding);

describe('direct lookups', () => {
  test('accounts under their own username on the keyless sites, each sure, with a link to the account', async () => {
    routes = [
      [/api\.github\.com\/search\/commits/, () => json({ items: [] })],
      [/api\.github\.com\/search\/users/, () => json({ items: [] })],
      [/api\.github\.com\/users\/alexmercer77$/, () => json({ login: 'alexmercer77', type: 'User', name: 'Alex Mercer', created_at: '2015-01-01' })],
      [/gitlab\.com\/api\/v4\/users\?username=alex\.mercer77/, () => json([{ username: 'alex.mercer77', state: 'active', name: 'Alex Mercer' }])],
      [/keybase\.io.*usernames=alex_mercer77|keybase\.io.*usernames=alexmercer77/, () => json({ them: [{ basics: { username: 'alexmercer77', ctime: 1500000000 }, profile: { full_name: 'Sam Taylor' } }] })],
      [/hub\.docker\.com\/v2\/users\/alexmercer77/, () => json({ username: 'alexmercer77', full_name: '', date_joined: '2019-05-01T00:00:00Z' })],
      [/api\.chess\.com\/pub\/player\/alexmercer77/, () => json({ username: 'alexmercer77', status: 'closed:fair_play_violations' })],
      [/hacker-news\.firebaseio\.com\/v0\/user\/alexmercer77/, () => json({ id: 'alexmercer77', created: 1400000000 })],
      [/mastodon\.social\/api\/v1\/accounts\/lookup/, () => json({ error: 'Record not found' }, 404)],
      [/public\.api\.bsky\.app/, () => json({ error: 'InvalidRequest', message: 'Profile not found' }, 400)],
      [/keyserver\.ubuntu\.com/, () => new Response('info:1:1\npub:ABCD:1:2048:1388534400::\nuid:Alex%20Mercer%20%3Calex.mercer77%40example.com%3E:1388534400::\n', { status: 200 })],
      [/api\.stackexchange\.com/, () => json({ items: [] })],
    ];
    const { hits } = await lookups('alex.mercer77@example.com');
    const gh = byDomain(hits, 'github.com');
    assert.equal(gh.length, 1);
    assert.equal(gh[0].confidence, 'sure');
    assert.equal(gh[0].url, 'https://github.com/alexmercer77');
    assert.equal(byDomain(hits, 'gitlab.com')[0]?.confidence, 'sure');
    // Keybase says it is somebody else: the same username, another person
    assert.equal(byDomain(hits, 'keybase.io')[0]?.confidence, 'possible');
    assert.equal(byDomain(hits, 'hub.docker.com')[0]?.confidence, 'sure');
    assert.equal(byDomain(hits, 'chess.com').length, 0, 'a closed account is not shown');
    assert.equal(byDomain(hits, 'news.ycombinator.com')[0]?.url, 'https://news.ycombinator.com/user?id=alexmercer77');
    assert.equal(byDomain(hits, 'mastodon.social').length, 0);
    assert.equal(byDomain(hits, 'bsky.app').length, 0, 'a 400 "not found" is no account');
    const pgp = byDomain(hits, 'keyserver.ubuntu.com');
    assert.equal(pgp.length, 1);
    assert.match(pgp[0].snippet!, /2014/);
    assert.equal(pgp[0].confidence, 'sure');
  });

  test('a PGP key with somebody else\'s address on it is not theirs', async () => {
    routes = [[/keyserver\.ubuntu\.com/, () => new Response('info:1:1\npub:ABCD:1:2048:1388534400::\nuid:Other%20%3Cnot.alex.mercer77%40example.com%3E:1388534400::\n')]];
    const { hits } = await lookups('alex.mercer77@example.com');
    assert.equal(byDomain(hits, 'keyserver.ubuntu.com').length, 0);
  });

  test('GitHub: the account that shows the address and the one under the username are one row when they are the same', async () => {
    routes = [
      [/search\/users/, () => json({ items: [{ login: 'alexmercer77', avatar_url: null }] })],
      [/api\.github\.com\/users\/alexmercer77$/, () => json({ login: 'alexmercer77', type: 'User', name: 'Alex Mercer' })],
    ];
    const { hits } = await lookups('alex.mercer77@example.com');
    assert.deepEqual(byDomain(hits, 'github.com').map((f) => f.url), ['https://github.com/alexmercer77']);
  });

  test('john.smith: Stack Overflow namesakes are not asked for, the GitHub account under the bare name is only possible', async () => {
    routes = [[/api\.github\.com\/users\/johnsmith$/, () => json({ login: 'johnsmith', type: 'User', name: 'John Smith' })]];
    const { hits } = await lookups('john.smith@example.com');
    assert.ok(!asked.some((u) => u.includes('stackexchange')));
    assert.deepEqual(byDomain(hits, 'github.com').map((f) => f.confidence), ['possible']);
  });

  test('a Mastodon title is never shaped like an email address (it would be masked to "[email hidden]")', async () => {
    routes = [[/mastodon\.social\/api\/v1\/accounts\/lookup/, () => json({ username: 'alexmercer77', display_name: 'Alex Mercer', created_at: '2017-04-01T00:00:00Z', avatar_static: 'https://files.mastodon.social/x/missing.png' })]];
    const { hits } = await lookups('alex.mercer77@example.com');
    const m = byDomain(hits, 'mastodon.social');
    assert.equal(m.length, 1);
    assert.equal(m[0].title, 'Mastodon profile @alexmercer77 on mastodon.social');
    assert.doesNotMatch(m[0].title, /[\w.+-]+@[\w-]+\.[\w.]+/);
    assert.equal(m[0].url, 'https://mastodon.social/@alexmercer77');
  });

  test('the same lookups again within minutes are answered from memory, never asked twice', async () => {
    routes = [[/hacker-news/, () => json({ id: 'alexmercer77', created: 1400000000 })]];
    await lookups('alex.mercer77@example.com');
    const first = asked.length;
    const again = await lookups('alex.mercer77@example.com');
    assert.equal(asked.length, first);
    assert.equal(byDomain(again.hits, 'news.ycombinator.com').length, 1);
  });

  test('a site that answers 429 is left alone for as long as it asks; the scan goes on without it', async () => {
    routes = [[/hacker-news/, () => json({}, 429, { 'retry-after': '120' })]];
    const a = await lookups('alex.mercer77@example.com');
    assert.equal(byDomain(a.hits, 'news.ycombinator.com').length, 0);
    const before = asked.filter((u) => u.includes('hacker-news')).length;
    await lookups('alex.mercer77@example.com');
    assert.equal(asked.filter((u) => u.includes('hacker-news')).length, before, 'not asked again while paused');
  });

  test('profileConfidence: a two-word display name that is not theirs makes it possible; one word or none says nothing', () => {
    const h = { name: 'alexmercer77', confidence: 'sure' as const, person: 'alex mercer' };
    assert.equal(profileConfidence(h, 'Alex Mercer'), 'sure');
    assert.equal(profileConfidence(h, 'Sam Taylor'), 'possible');
    assert.equal(profileConfidence(h, 'Alex'), 'sure');
    assert.equal(profileConfidence(h, ''), 'sure');
    assert.equal(profileConfidence({ ...h, confidence: 'possible' }, 'Alex Mercer'), 'possible');
  });
});
