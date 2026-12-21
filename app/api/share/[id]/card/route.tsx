import { ImageResponse } from 'next/og';
import { getFindings, loadScanApi } from '@/lib/scans';
import { APP_URL, BRAND } from '@/lib/config';
import { arcPath } from '@/lib/arc';
import { archetype, countByCategory, exposureScore, matched, severity } from '@/lib/scoring';
import type { Category } from '@/lib/search/types';

const ROWS: [Category, string, string][] = [
  ['broker', 'data-broker listing', 'data-broker listings'],
  ['old_account', 'old account', 'old accounts'],
  ['photo', 'indexed photo', 'indexed photos'],
  ['mention', 'mention', 'mentions'],
  ['social', 'public profile', 'public profiles'],
];

/** ImageResponse only bundles a regular-weight font, so heavier text is drawn with an outline in its own colour. */
const bold = (px: number, color = '#F3F6F9') => ({ WebkitTextStroke: `${px}px ${color}` });

const SILVER = '#DFE5EB';
const MUTE = '#8E98A4';
const LINE = 'rgba(223,229,235,0.14)';

/** Same colours and cut-offs as the gauge on the site. */
const COLOR = { low: '#2DD4A0', medium: '#FBBF24', high: '#FF6470' };

// 9:16 collectible card: tier, score and counts. No name, no sources, nothing from the findings themselves.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const found = await loadScanApi(id);
  if (!found || found.scan.status !== 'done') return new Response('Not found', { status: 404 });
  const { scan, user } = found;
  const all = await getFindings(scan);
  const score = exposureScore(all);
  const findings = matched(all);
  const total = findings.length;
  // "Photos" are the real images, as on the results page, not the pages found on photo sites.
  const counts = { ...countByCategory(findings), photo: scan.discovered_images?.length ?? 0 };
  const rows = ROWS.filter(([c]) => counts[c] > 0);
  const { label, line } = archetype(score);
  const tier = Math.min(4, Math.floor(score / 20));
  const color = COLOR[severity(score)];
  const host = APP_URL.replace(/^https?:\/\//, '');
  const link = user?.referral_code ? `${host}/?ref=${user.referral_code}` : host;

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#0B0C10', color: '#F3F6F9', padding: '56px', fontFamily: 'sans-serif' }}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            border: `2px solid ${LINE}`,
            borderRadius: 56,
            padding: '72px 68px 68px',
            backgroundColor: '#111217',
            backgroundImage: `radial-gradient(circle at 50% 33%, ${color}2E, rgba(17,18,23,0) 58%)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <svg width="66" height="66" viewBox="0 0 64 64" fill="none">
                <path d="M14 50V14l18 20 18-20v36" stroke={SILVER} strokeWidth="6" />
                <path d="M6 43 58 29" stroke="#EF233C" strokeWidth="3.5" />
              </svg>
              <div style={{ display: 'flex', marginLeft: 24, fontSize: 40, letterSpacing: 8, textTransform: 'uppercase', ...bold(1.5) }}>{BRAND}</div>
            </div>
            <div style={{ display: 'flex', fontSize: 34, color: MUTE }}>{`Tier ${tier + 1} of 5`}</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ display: 'flex', position: 'relative', width: 560, height: 560, alignItems: 'center', justifyContent: 'center' }}>
              <svg width="560" height="560" viewBox="0 0 200 200" fill="none" style={{ position: 'absolute', top: 0, left: 0 }}>
                <path d={arcPath(100, 100, 90, 270)} stroke="rgba(223,229,235,0.1)" strokeWidth="7" strokeLinecap="round" />
                {score > 0 && <path d={arcPath(100, 100, 90, (270 * score) / 100)} stroke={color} strokeWidth="7" strokeLinecap="round" />}
              </svg>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ display: 'flex', fontSize: 230, lineHeight: 1, letterSpacing: -8, ...bold(4) }}>{String(score)}</div>
                <div style={{ display: 'flex', fontSize: 38, color: MUTE, marginTop: 10 }}>out of 100</div>
              </div>
            </div>
            <div style={{ display: 'flex', fontSize: 40, color: MUTE, marginTop: 6 }}>The internet says I&apos;m</div>
            <div style={{ display: 'flex', fontSize: 116, letterSpacing: -4, lineHeight: 1.1, marginTop: 10, ...bold(3.5) }}>{label}</div>
            <div style={{ display: 'flex', fontSize: 36, color: SILVER, marginTop: 18, textAlign: 'center' }}>{line}</div>
            <div style={{ display: 'flex', marginTop: 44 }}>
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} style={{ width: 132, height: 10, borderRadius: 5, marginLeft: i ? 12 : 0, background: i <= tier ? color : 'rgba(223,229,235,0.12)' }} />
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {[[total, total === 1 ? 'public result' : 'public results'] as const, ...rows.slice(0, 4).map(([c, one, many]) => [counts[c], counts[c] === 1 ? one : many] as const)].map(([n, text], i) => (
              <div key={text} style={{ display: 'flex', justifyContent: 'space-between', borderTop: `2px solid ${LINE}`, padding: '17px 4px', fontSize: 38, color: i ? MUTE : '#F3F6F9' }}>
                <div style={{ display: 'flex' }}>{text}</div>
                <div style={{ display: 'flex', color: '#F3F6F9' }}>{String(n)}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ display: 'flex', fontSize: 44, ...bold(1.2) }}>Can you hide better?</div>
            <div style={{ display: 'flex', justifyContent: 'center', width: '100%', marginTop: 28, fontSize: 40, background: SILVER, color: '#0B0C10', padding: '32px 30px', borderRadius: 24, ...bold(1.2, '#0B0C10') }}>{`Scan yours → ${link}`}</div>
          </div>
        </div>
      </div>
    ),
    { width: 1080, height: 1920 },
  );
}
