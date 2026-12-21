import 'server-only';
import type { Finding } from '../search/types';
import { personName } from '../target';
import { isBreach } from '../scoring';

// "First impression" (free, screenshot hook) and "Deep read" (paid bump).
// With ANTHROPIC_API_KEY set this calls Claude; otherwise a template built only from the real findings.

export type DeepRead = { recruiters: string; dates: string; scammers: string };

/** The paid "AI deep read" is only offered when Claude is actually configured. */
export const aiEnabled = () => !!process.env.ANTHROPIC_API_KEY;

function summarize(findings: Finding[]) {
  const by = (c: Finding['category']) => findings.filter((f) => f.category === c && !isBreach(f));
  return {
    breaches: findings.filter(isBreach),
    social: by('social'),
    mentions: by('mention'),
    photos: by('photo'),
    old: by('old_account'),
    brokers: by('broker'),
    lines: findings.slice(0, 40).map((f) => `- [${f.category}] ${f.sourceName}: ${f.title}${f.snippet ? ` (${f.snippet})` : ''}`).join('\n'),
  };
}

async function claude(system: string, user: string, maxTokens: number): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.AI_MODEL || 'claude-haiku-5-5',
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: user }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data.content?.[0]?.text as string | undefined)?.trim() || null;
  } catch {
    return null;
  }
}

const RULES =
  'Use ONLY the findings listed. Never invent facts, places, employers or numbers. No private data (addresses, phone numbers, emails). Never infer or mention health, sexuality, religion, politics, ethnicity, finances or criminal matters. Second person ("you"). Plain, punchy, a little cheeky, never cruel.';

export async function firstImpression(name: string, findings: Finding[], score = 0): Promise<string> {
  const s = summarize(findings);
  const ai = await claude(
    `You write a one-sentence "first impression": how a stranger who Googles this person sees them. Max 24 words. End on the single most striking real fact (data-broker listings, old accounts, public locations). Their exposure score is ${score}/100 — never call them low-profile if it's 40 or more. ${RULES}`,
    `Person: ${personName(name) ?? 'the reader'}\nFindings:\n${s.lines}`,
    90,
  );
  if (ai) return ai.replace(/^"|"$/g, '');

  const li = s.social.find((f) => f.sourceDomain === 'linkedin.com')?.title.replace(/^Profile:\s*/, '');
  // "Name - Role - Company" (real LinkedIn titles) or "Role at Company" (mock)
  const role = li ? (li.includes(' - ') ? li.split(/\s+[-–—]\s+/)[1] : li.split(' at ')[0]) : null;
  const who = role && role.length < 50 ? `${/^[aeiou]/i.test(role) ? 'an' : 'a'} ${role.toLowerCase()}` : 'someone';
  const vibe = score >= 60 ? 'who lives very publicly online' : score >= 40 ? 'who is easier to find than they think' : s.old.length ? 'with an internet past that is still out there' : 'who keeps a fairly low profile';
  let line = `A stranger sees ${who} ${vibe}`;
  if (s.brokers.length) line += ` — and ${s.brokers.length} data broker${s.brokers.length > 1 ? 's are' : ' is'} listing your details.`;
  else if (s.breaches.length) line += ` — and whose email is in ${s.breaches.length} known data breach${s.breaches.length > 1 ? 'es' : ''}.`;
  else if (s.old.length) line += ` — including ${s.old.length} old account${s.old.length > 1 ? 's' : ''} you may have forgotten.`;
  else line += '.';
  return line;
}

export async function deepRead(name: string, findings: Finding[]): Promise<DeepRead> {
  const s = summarize(findings);
  const ai = await claude(
    `You explain how three audiences would read this person's public footprint. Reply as JSON {"recruiters": "...", "dates": "...", "scammers": "..."}, each 2-3 sentences with one concrete tip. ${RULES}`,
    `Person: ${personName(name) ?? 'the reader'}\nFindings:\n${s.lines}`,
    500,
  );
  if (ai) {
    try {
      const j = JSON.parse(ai.slice(ai.indexOf('{'), ai.lastIndexOf('}') + 1));
      if (j.recruiters && j.dates && j.scammers) return j;
    } catch {}
  }
  const names = (arr: Finding[]) => [...new Set(arr.map((f) => f.sourceName))].slice(0, 3).join(', ');
  return {
    recruiters: s.social.length
      ? `They'll land on ${names(s.social)} first. Make sure your headline and photo match across them${s.old.length ? `, and clean up the old accounts on ${names(s.old)} before they scroll that far` : ''}.`
      : `There's little professional presence to find, which reads as a blank slate. A complete LinkedIn profile would help you more than anything else.`,
    dates: s.photos.length || s.social.length
      ? `A date will find ${s.photos.length ? 'your photos and ' : ''}your public social accounts within minutes${s.old.length ? ', plus a few throwbacks you may have forgotten' : ''}. Nothing alarming — but you decide what they see first.`
      : `A date will find very little. That's good for privacy, though some people read "no trace" as a red flag.`,
    scammers: s.brokers.length
      ? `${s.brokers.length} data broker${s.brokers.length > 1 ? 's list' : ' lists'} your age range, past addresses and possible relatives — exactly what's used to guess security answers and run "it's me, your cousin" scams. Remove those listings first.`
      : `No data-broker listings found, which removes the easiest material for impersonation. Keep security answers unguessable anyway.`,
  };
}
