// Matches that rest on a name alone: the live false positives from 24.12 (john.smith, jamesbest, kellyhouston, kohlmansteve,
// roxanne.cooper, justin rheaume), and the email- and username-tied matches that must never be touched.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isCommonName, nameSideBySide, phrases, sensitivePage } from '@/lib/search/namesakes';
import { commonNameHandle, judgeFor } from '@/lib/search/web';
import { parseEmail } from '@/lib/target';
import { handleVariants } from '@/lib/handles';

const page = (url: string, title: string, snippet = '') => ({ url, title, snippet });

describe('isCommonName / phrases / nameSideBySide / sensitivePage', () => {
  test('common = a common first name with a common surname; word-like and place-like surnames included', () => {
    for (const [f, l] of [['john', 'smith'], ['james', 'best'], ['kelly', 'houston'], ['jim', 'brown'], ['sarah', 'gibbs']]) assert.ok(isCommonName(f, l), `${f} ${l}`);
    for (const [f, l] of [['steve', 'kohlman'], ['justin', 'rheaume'], ['roxanne', 'cooper'], ['alex', 'mercer'], ['alex', 'sample']]) assert.ok(!isCommonName(f, l), `${f} ${l}`);
  });

  test('a name never runs across a separator, but a middle initial and "Last, First" are fine', () => {
    assert.deepEqual(phrases('josh kelly | houston texans'), ['josh kelly', 'houston texans']);
    assert.ok(!nameSideBySide('josh kelly | houston texans', ['kelly'], 'houston'));
    assert.ok(!nameSideBySide('josh kelly - houston texans', ['kelly'], 'houston'));
    assert.ok(nameSideBySide('john f. smith, director', ['john'], 'smith'));
    assert.ok(nameSideBySide('smith, john: board member', ['john'], 'smith'));
    assert.ok(nameSideBySide('linkedin.com/in/john-smith-1234', ['john'], 'smith'));
    assert.ok(!nameSideBySide('alex johnson and kate mercer', ['alex'], 'mercer'));
    assert.ok(!nameSideBySide('johnny smithers', ['john'], 'smith'));
  });

  test('deaths and incidents are recognised by text, host or path; ordinary pages are not', () => {
    assert.equal(sensitivePage('glenn e. ninneman obituary', 'https://www.ueckerwitt.com/obituaries/glenn-ninneman'), 'death');
    assert.equal(sensitivePage('james best', 'https://www.legacy.com/us/obituaries/name/james-best'), 'death');
    assert.equal(sensitivePage("james 'jim' kelly houston", 'https://obits.mlive.com/us/x'), 'death');
    assert.equal(sensitivePage('john smith being held on $2m bond in hamden double shooting', 'https://dailyvoice.com/x'), 'incident');
    assert.equal(sensitivePage('exeter police log: man arrested', 'https://www.seacoastonline.com/story/news/local/2026/12/01/x'), 'incident');
    assert.equal(sensitivePage('justin rheaume', 'https://www.seacoastonline.com/news/police-log/x'), 'incident');
    assert.equal(sensitivePage('john smith wins chess open', 'https://example.org/news/chess'), null);
    assert.equal(sensitivePage('john smith', undefined), null);
  });
});

describe('judgeFor: name-only matches for an email address', () => {
  const js = judgeFor('john.smith@example.com');

  test('john.smith: articles about other John Smiths are dropped, the crime news first of all', () => {
    assert.equal(js(page('https://dailyvoice.com/connecticut/hamden/police-fire/x', 'John Smith Being Held On $2M Bond In Hamden Double Shooting', 'Police said John Smith, 34, ...'))!, null);
    assert.equal(js(page('https://www.mirror.co.uk/money/x', "John Smith's beer brand changes recipe", 'The John Smith’s bitter ...')), null);
    assert.equal(js(page('https://www.pbs.org/x', 'John Smith and Pocahontas', 'The story of Captain John Smith')), null);
    assert.equal(js(page('https://www.marketscreener.com/insider/JOHN-F-SMITH-A1/', 'John F. Smith - Director', 'Insider')), null);
    assert.equal(js(page('https://www.marinelink.com/news/x', 'Smith, John named CEO', '')), null);
  });

  test('john.smith: a profile under the shared name is only possible; the address itself is sure', () => {
    assert.equal(js(page('https://www.linkedin.com/in/john-smith-1a2b3c', 'John Smith - Engineer - Acme', 'Location: Leeds')), 'possible');
    assert.equal(js(page('https://github.com/johnsmith', 'johnsmith (John Smith)', '')), 'possible'); // the dotless handle is just the name
    assert.equal(js(page('https://pastebin.com/x', 'dump', 'contact: john.smith@example.com')), 'sure');
    assert.equal(js(page('https://forum.example.org/t/1', 'Thread', 'mail me at john.smith@acme.com')), null); // someone else's address
  });

  test('kellyhouston84: "Josh Kelly | Houston Texans", a celebrity page and an obituary are all dropped', () => {
    const k = judgeFor('kellyhouston84@yahoo.com');
    assert.equal(k(page('https://www.sportsgrid.com/nfl/x', 'Josh Kelly | Houston Texans', 'Josh Kelly signs with the Houston Texans')), null);
    assert.equal(k(page('https://www.celebritynetworth.com/x', 'Robert Eggers Net Worth', 'Eggers was born to Kelly Houston and Walter Eggers')), null);
    assert.equal(k(page('https://obits.mlive.com/us/obituaries/x', "James 'Jim' Kelly Houston Obituary", '')), null);
    assert.equal(k(page('https://www.instagram.com/kellyhouston84/', 'Kelly (@kellyhouston84)', '')), 'sure'); // the username itself
  });

  test('jamesbest: pages about the actor and other James Bests are dropped; a pin is possible', () => {
    const j = judgeFor('jamesbest77@gmail.com');
    assert.equal(j(page('https://www.rottentomatoes.com/celebrity/james_best', 'James Best - Rotten Tomatoes', 'Rosco P. Coltrane')), null);
    assert.equal(j(page('https://www.legacy.com/us/obituaries/name/james-best-obituary?id=1', 'James Best Obituary (2019) - Cincinnati', '')), null);
    assert.equal(j(page('https://www.dignitymemorial.com/obituaries/search?q=james+best', 'James Best obituaries', '')), null);
    assert.equal(j(page('https://www.pinterest.com/pin/123/', 'James Best as Rosco', '')), 'possible');
  });

  test('kohlmansteve (a rare name): obituaries dropped, other pages on the name kept as possible', () => {
    const k = judgeFor('kohlmansteve@gmail.com');
    assert.equal(k(page('https://www.ueckerwitt.com/obituaries/glenn-ninneman', 'Glenn E. Ninneman Obituary', 'He is survived by ... Steve Kohlman')), null);
    assert.equal(k(page('https://www.currentobituary.com/member/obit/1', 'Jeffrey Kohlman Obituary', 'brother Steve Kohlman')), null);
    assert.equal(k(page('https://www.kentucky.com/sports/x', 'Steve Kohlman named coach', '')), 'possible');
  });

  test('justin.rheaume (rare, spelled out): the story stays likely, the police log is only possible', () => {
    const j = judgeFor('justin.rheaume@gmail.com');
    assert.equal(j(page('https://www.unionleader.com/news/x', "Creepy Santa: Justin Rheaume's display draws crowds", '')), 'likely');
    assert.equal(j(page('https://www.seacoastonline.com/story/news/local/x', 'Exeter Police Log', 'Justin Rheaume, 34, was arrested on a warrant')), 'possible');
  });

  test('roxanne.cooper (rare): pages about her are likely, an obituary that names her is dropped', () => {
    const r = judgeFor('roxanne.cooper12@gmail.com');
    assert.equal(r(page('https://www.alternet.org/x', 'Roxanne Cooper on the campaign trail', '')), 'likely');
    assert.equal(r(page('https://www.legacy.com/us/obituaries/x', 'Connie Marie Ulibarri Obituary', 'sister Roxanne Cooper')), null);
  });

  test('the two names apart on a page are no longer a match; written as one they still are', () => {
    const a = judgeFor('alex.mercer@gmail.com');
    assert.equal(a(page('https://example.org/team', 'Our team', 'Alex Johnson and Kate Mercer lead the project')), null);
    assert.equal(a(page('https://example.org/x', 'Alex Mercer wins regional award', '')), 'likely');
    assert.equal(a(page('https://example.org/y', 'Speakers', 'Mercer, Alex — keynote')), 'likely');
  });

  test('email- and username-tied matches are kept on any page, a crime story included', () => {
    const j = judgeFor('jdoe.qa77@example.com');
    assert.equal(j(page('https://news.example.org/x', 'Man arrested', 'Contact jdoe.qa77@example.com for the police report')), 'sure');
    assert.equal(j(page('https://www.reddit.com/user/jdoe.qa77/', 'u/jdoe.qa77', 'arrested development fan')), 'sure');
    assert.equal(j({ url: 'https://github.com/johnsmith', title: 'x', snippet: '', exact: true }), 'sure');
  });

  test('commonNameHandle: only a handle that is nothing but a common full name', () => {
    const c = (e: string) => { const t = parseEmail(e); return commonNameHandle(t, handleVariants(t)); };
    assert.ok(c('john.smith@example.com'));
    assert.ok(c('johnsmith@gmail.com'));
    assert.ok(!c('john.smith84@gmail.com'));
    assert.ok(!c('alex.mercer@example.com'));
    assert.ok(!c('robin@paradiis.ee'));
  });
});
