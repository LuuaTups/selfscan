// Pure helpers: lib/namematch.ts (does the cardholder's name match the searched one), lib/handles.ts (what an address leads to),
// lib/ratelimit.ts, lib/target.ts and the browser-side checkout bus in lib/unlock.ts.
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { namesMatch, nicknamesOf } from '@/lib/namematch';
import { addressClues, handleVariants } from '@/lib/handles';
import { HOUR, allow, allowAll, clientIp } from '@/lib/ratelimit';
import { isEmail, normalizeEmail, parseEmail, personName, firstName, address } from '@/lib/target';
import * as unlock from '@/lib/unlock';

describe('namesMatch (payer name vs searched name)', () => {
  const yes: [string, string][] = [
    ['Robert Smith', 'Robert Smith'],
    ['Robert Smith', 'ROBERT SMITH'],
    ['Robert Smith', 'Bob Smith'], // nickname
    ['Robert Smith', 'R Smith'], // initial
    ['Robert Smith', 'Smith Robert'], // any order
    ['Robert Smith', 'Robert Smyth'], // one-letter typo in a long name
    ['Robert Smith', 'Robert J Smith'],
    ['Chris Lee', 'Christopher Lee'], // short form of a first name
    ['Jon Smith', 'John Smith'],
    ['José García', 'Jose Garcia'],
    ['Anna Müller', 'Anna Muller'],
    ["Sean O'Neil", 'Sean ONeil'],
    ['Ronald Mc Donald', 'Ronald McDonald'],
    ['Jean-Luc Picard', 'Jean Luc Picard'],
    ['Алексей Иванов', 'Aleksei Ivanov'], // Cyrillic transliterated
    ['王伟', 'Wang Wei'], // a script we can't transliterate: the payment is the attestation
    ['qa-person@example.com', 'Anyone At All'], // email scans have no name to compare
  ];
  const no: [string, string | null | undefined][] = [
    ['Robert Smith', 'John Smith'],
    ['Robert Smith', 'Smith'], // one part is not enough when two were searched
    ['Robert Smith', 'Roberta Smith'], // a different ending is a different name
    ['Daniel Brown', 'Daniela Brown'],
    ['Chen Lee', 'Chen Leeds'], // short forms only between first names
    ['Robert Smith', ''],
    ['Robert Smith', '   '],
    ['Robert Smith', null],
    ['Robert Smith', undefined],
    ['Ann Lee', 'Anne Leigh'], // short names must match exactly (no typo allowance under 5 letters)
  ];
  for (const [a, b] of yes) test(`"${a}" ~ "${b}"`, () => assert.equal(namesMatch(a, b), true));
  for (const [a, b] of no) test(`"${a}" !~ "${b}"`, () => assert.equal(namesMatch(a, b), false));
  test('nicknamesOf', () => {
    assert.ok(nicknamesOf('robert').includes('bob'));
    assert.ok(nicknamesOf('joe').includes('joseph'));
    assert.deepEqual(nicknamesOf('zzzz'), []);
  });
});

describe('handleVariants / addressClues', () => {
  const hv = (e: string) => handleVariants(parseEmail(e));
  test('digits at the end are stripped and the name is split from a known first name', () => {
    assert.deepEqual(hv('joegriffin79@gmail.com'), { stripped: 'joegriffin', base: 'joegriffin', name: ['joe', 'griffin'], firsts: ['joe', 'joseph', 'joey', 'jose'] });
  });
  test('separators spell out first and last name', () => {
    const v = hv('john.smith92@gmail.com');
    assert.equal(v.stripped, 'john.smith');
    assert.equal(v.base, 'johnsmith');
    assert.deepEqual(v.name, ['john', 'smith']);
    assert.ok(v.firsts.includes('jon') && v.firsts[0] === 'john');
  });
  test('surname first: "griffinjoseph"', () => assert.deepEqual(hv('griffinjoseph@gmail.com').name, ['joseph', 'griffin']));
  test('digits in the middle', () => assert.deepEqual(hv('joe79griffin@gmail.com').name, ['joe', 'griffin']));
  test('a lone first name is no base (it would match everybody called that)', () => assert.deepEqual(hv('sarah@gmail.com'), { stripped: null, base: null, name: null, firsts: [] }));
  test('a role mailbox or a too-short one has no handle', () => {
    assert.equal(parseEmail('info@acme.com').handle, null);
    assert.deepEqual(hv('jo@gmail.com'), { stripped: null, base: null, name: null, firsts: [] });
  });
  test('a random word keeps a base but no name', () => assert.deepEqual(hv('xyzzyqq@gmail.com'), { stripped: null, base: 'xyzzyqq', name: null, firsts: [] }));
  test('addressClues reads only the address', () => {
    assert.deepEqual(addressClues('alex.mercer94@yahoo.co.uk').map((c) => c.fact), ['“alex.mercer94” is a username anyone can search.', 'It spells out a name: Alex Mercer.', 'It ends in 94.']);
    assert.deepEqual(addressClues('robin@drealm.ee').map((c) => c.fact), ['“robin” is a username anyone can search.', 'It names a domain: drealm.ee.']);
    assert.deepEqual(addressClues('jo@gmail.com'), []);
    assert.ok(!addressClues('joe79griffin@gmail.com').some((c) => c.fact.startsWith('It ends in')));
    assert.ok(!addressClues('agent1234@gmail.com').some((c) => c.fact.startsWith('It ends in')), '1234 is not a birth year');
  });
});

describe('lib/target', () => {
  test('isEmail / normalizeEmail', () => {
    assert.equal(isEmail('a@b.co'), true);
    for (const e of ['', null, undefined, 'a@b', 'a b@c.com', '@b.com', `${'a'.repeat(200)}@b.com`]) assert.equal(isEmail(e as any), false, String(e));
    assert.equal(normalizeEmail('  A@B.Com '), 'a@b.com');
    assert.equal(normalizeEmail(42), '');
  });
  test('parseEmail: plus addressing, custom domains, free providers', () => {
    const t = parseEmail('alex+shop@gmail.com');
    assert.equal(t.handle, 'alex');
    assert.equal(t.domain, null);
    const c = parseEmail('robin.tamm@mail.company.co.uk');
    assert.equal(c.domain, 'mail.company.co.uk');
    assert.equal(c.brand, 'company');
    assert.equal(c.person, 'robin');
    assert.deepEqual(c.nameParts, ['robin', 'tamm']);
  });
  test('personName / firstName / address never guess a first name from an email', () => {
    assert.equal(personName('alex.mercer@gmail.com'), 'Alex Mercer');
    assert.equal(personName('xyz123@gmail.com'), null);
    assert.equal(personName('Robin Tamm'), 'Robin Tamm');
    assert.equal(firstName('alex.mercer@gmail.com'), null);
    assert.equal(address('Robin Tamm', 'we found'), 'Robin, we found');
    assert.equal(address('a.b@gmail.com', 'we found'), 'We found');
  });
});

describe('lib/ratelimit', () => {
  let n = 0;
  const key = () => `rl-test-${++n}`;
  afterEach(() => (globalThis as any).__rl.clear());

  test('allows max hits in the window, then refuses; refusals are not counted', () => {
    const k = key();
    for (let i = 0; i < 3; i++) assert.equal(allow(k, 3, HOUR), true);
    assert.equal(allow(k, 3, HOUR), false);
    assert.equal(allow(k, 3, HOUR), false);
    assert.equal((globalThis as any).__rl.get(k).length, 3);
  });

  test('the window slides', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
    const k = key();
    assert.equal(allow(k, 1, 1000), true);
    assert.equal(allow(k, 1, 1000), false);
    t.mock.timers.tick(999);
    assert.equal(allow(k, 1, 1000), false);
    t.mock.timers.tick(2);
    assert.equal(allow(k, 1, 1000), true);
  });

  test('allowAll counts every key even when one fails', () => {
    const a = key(), b = key();
    allow(a, 1, HOUR);
    assert.equal(allowAll([[a, 1, HOUR], [b, 5, HOUR]]), false);
    assert.equal((globalThis as any).__rl.get(b).length, 1, 'b was still counted');
    assert.equal(allowAll([[key(), 1, HOUR], [key(), 1, HOUR]]), true);
  });

  test('clientIp takes the LAST X-Forwarded-For entry (the one our proxy added)', () => {
    const req = (h: Record<string, string>) => ({ headers: new Headers(h) });
    assert.equal(clientIp(req({ 'x-forwarded-for': '6.6.6.6, 1.2.3.4' })), '1.2.3.4');
    assert.equal(clientIp(req({ 'x-forwarded-for': ' 1.2.3.4 ' })), '1.2.3.4');
    assert.equal(clientIp(req({ 'x-real-ip': '9.9.9.9' })), '9.9.9.9');
    assert.equal(clientIp(req({})), 'unknown');
    assert.equal(clientIp(req({ 'x-forwarded-for': ', ,' , 'x-real-ip': '8.8.8.8' })), '8.8.8.8');
  });
});

describe('lib/unlock (the checkout bus in the browser)', () => {
  // A minimal window: events and a history whose back() fires popstate.
  let target: EventTarget;
  beforeEach(() => {
    target = new EventTarget();
    const history = { state: null as any, back: () => setTimeout(() => target.dispatchEvent(new Event('popstate')), 1) };
    (globalThis as any).window = Object.assign(target, { history });
  });
  afterEach(() => delete (globalThis as any).window);

  test('ids and event name stay what the page uses', () => {
    assert.equal(unlock.CHECKOUT_ID, 'unlock-dossier');
    assert.equal(unlock.FORM_ID, 'checkout-form');
    assert.equal(unlock.OPEN_EVENT, 'open-paywall');
  });

  test('openCheckout is true only when the checkout takes the event, and carries the detail', () => {
    assert.equal(unlock.openCheckout({ from: 'x' }), false, 'nobody listening');
    let got: unknown = null;
    target.addEventListener(unlock.OPEN_EVENT, (e) => {
      got = (e as CustomEvent).detail;
      e.preventDefault();
    });
    assert.equal(unlock.openCheckout({ from: 'row', label: 'Unlock' }), true);
    assert.deepEqual(got, { from: 'row', label: 'Unlock' });
  });

  test('followToCheckout: the link is followed unless the checkout handled the tap', () => {
    let prevented = 0;
    const e = { preventDefault: () => prevented++ };
    unlock.followToCheckout(e, {});
    assert.equal(prevented, 0, 'no checkout on the page: the browser follows the link');
    target.addEventListener(unlock.OPEN_EVENT, (ev) => ev.preventDefault());
    unlock.followToCheckout(e, {});
    assert.equal(prevented, 1);
  });

  test('paying flag', () => {
    assert.equal(unlock.isPaying(), false);
    unlock.setPaying(true);
    assert.equal(unlock.isPaying(), true);
    unlock.setPaying(false);
    assert.equal(unlock.isPaying(), false);
  });

  test('dropBackGuard: nothing to do without the guard; with it, goes back and resolves on popstate', async () => {
    let backs = 0;
    const w = (globalThis as any).window;
    const realBack = w.history.back;
    w.history.back = () => {
      backs++;
      realBack();
    };
    await unlock.dropBackGuard();
    assert.equal(backs, 0);
    w.history.state = { [unlock.BACK_GUARD]: true };
    assert.equal(unlock.onBackGuard(), true);
    await unlock.dropBackGuard();
    assert.equal(backs, 1);
  });

  test('dropBackGuard never hangs: a browser that does not answer is given 500ms', async (t) => {
    const w = (globalThis as any).window;
    w.history.state = { [unlock.BACK_GUARD]: true };
    w.history.back = () => {};
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const p = unlock.dropBackGuard();
    t.mock.timers.tick(500);
    await p;
  });
});
