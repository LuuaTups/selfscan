import { ImageResponse } from 'next/og';
import { APP_URL, BRAND } from '@/lib/config';
import { arcPath } from '@/lib/arc';
import { archetype, severity } from '@/lib/scoring';
import { SEVERITY_LABEL, getScoreShare, shareRows } from '@/lib/score-shares';

// Link preview for /score/<token>: score and counts from the numbers-only snapshot, nothing else. Public on purpose (crawlers
// fetch it without cookies), so there is no ownership check and nothing personal to check for. Style: app/api/share/[id]/card.

export const alt = 'Internet exposure score';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** ImageResponse only bundles a regular-weight font, so heavier text is drawn with an outline in its own colour. */
const bold = (px: number, color = '#ECEEF2') => ({ WebkitTextStroke: `${px}px ${color}` });

const SILVER = '#ECEEF2';
const MUTE = '#8B92A0';
const LINE = 'rgba(236,238,242,0.14)';
/** Same colours and cut-offs as the gauge on the site. */
const COLOR = { low: '#5BB98C', medium: '#D6A251', high: '#EF233C' };

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const share = await getScoreShare(token);
  if (!share) return new Response('Not found', { status: 404 });
  const { score } = share;
  const sev = severity(score);
  const color = COLOR[sev];
  const { label } = archetype(score);
  const rows = shareRows(share).slice(0, 4);
  const host = APP_URL.replace(/^https?:\/\//, '');

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#0B0C0F', color: SILVER, padding: '36px', fontFamily: 'sans-serif' }}>
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            border: `2px solid ${LINE}`,
            borderRadius: 8,
            padding: '40px 56px',
            backgroundColor: '#12141A',
          }}
        >
          <div style={{ display: 'flex', position: 'relative', width: 380, height: 380, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <svg width="380" height="380" viewBox="0 0 200 200" fill="none" style={{ position: 'absolute', top: 0, left: 0 }}>
              <path d={arcPath(100, 100, 90, 270)} stroke="rgba(236,238,242,0.1)" strokeWidth="7" strokeLinecap="round" />
              {score > 0 && <path d={arcPath(100, 100, 90, (270 * score) / 100)} stroke={color} strokeWidth="7" strokeLinecap="round" />}
            </svg>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{ display: 'flex', fontSize: 156, lineHeight: 1, letterSpacing: -6, ...bold(3) }}>{String(score)}</div>
              <div style={{ display: 'flex', fontSize: 28, color: MUTE, marginTop: 8 }}>out of 100</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 56, flexGrow: 1, height: '100%', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <svg width="44" height="44" viewBox="0 0 64 64" fill="none">
                <path d="M14 50V14l18 20 18-20v36" stroke={SILVER} strokeWidth="6" />
                <path d="M6 43 58 29" stroke="#EF233C" strokeWidth="3.5" />
              </svg>
              <div style={{ display: 'flex', marginLeft: 16, fontSize: 30, ...bold(1.2) }}>{BRAND}</div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', fontSize: 28, color: MUTE }}>Internet exposure score</div>
              <div style={{ display: 'flex', fontSize: 62, letterSpacing: -2, lineHeight: 1.1, marginTop: 8, ...bold(2) }}>{label}</div>
              <div style={{ display: 'flex', fontSize: 28, color, marginTop: 8 }}>{SEVERITY_LABEL[sev]}</div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {rows.map((r) => (
                <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', borderTop: `2px solid ${LINE}`, padding: '9px 2px', fontSize: 26, color: MUTE }}>
                  <div style={{ display: 'flex' }}>{r.label}</div>
                  <div style={{ display: 'flex', color: SILVER }}>{String(r.n)}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', fontSize: 26, color: SILVER }}>{`Check your own footprint → ${host}`}</div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
