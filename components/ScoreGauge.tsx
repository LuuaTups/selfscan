import { arcPath } from '@/lib/arc';
import { severity } from '@/lib/scoring';

// Server-rendered with the real number (no "0" flash in slow in-app browsers); the count-up and the arc
// animate in pure CSS (see .gauge-count / .gauge-arc in globals.css). Browsers without @property just show the number.

export const scoreLabel = (score: number) => (score >= 60 ? 'High exposure' : score >= 35 ? 'Quite visible' : score >= 15 ? 'Lightly visible' : 'Low profile');
/** `text` is the AA-contrast shade for small type. Cut-offs: severity() in lib/scoring.ts. */
const TONE = {
  high: { arc: 'var(--color-danger)', text: 'var(--color-danger-ink)' },
  medium: { arc: 'var(--color-warn-ink)', text: 'var(--color-warn-ink)' },
  low: { arc: 'var(--color-positive)', text: 'var(--color-positive-ink)' },
};
const tone = (score: number) => TONE[severity(score)];

function Arc({ score, width }: { score: number; width: number }) {
  const d = arcPath(100, 100, 84, 270);
  const t = tone(score).arc;
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden>
      <path d={d} stroke="rgba(223,229,235,.09)" strokeWidth={width} fill="none" strokeLinecap="round" />
      {score > 0 && (
        <path d={d} pathLength={100} className="gauge-arc" style={{ strokeDasharray: `${score} 100` }} stroke={t} strokeWidth={width} fill="none" strokeLinecap="round" />
      )}
    </svg>
  );
}

function Count({ score, className }: { score: number; className: string }) {
  return (
    <>
      <span className={`gauge-count ${className}`} style={{ ['--n' as string]: score }} aria-hidden />
      <span className="sr-only">{score}</span>
    </>
  );
}

/** The results hero: the score as the largest figure on the page, over a hairline scale. Printed as is: no count-up that could be caught at 0. */
export function ScoreFigure({ score }: { score: number }) {
  const t = tone(score);
  return (
    <>
      <span className="flex items-end gap-2.5 lg:gap-4">
        <span className="figure figure-score" style={{ color: t.text === TONE.high.text ? t.arc : t.text }}>{score}</span>
        <span className="text-[22px] font-medium leading-none tracking-tight text-mute lg:text-[30px]">/100</span>
      </span>
      <span className="mt-4 block h-[3px] w-full bg-line lg:mt-6" aria-hidden>
        <span className="block h-full" style={{ width: `${score}%`, background: t.arc }} />
      </span>
      <span className="figure-label">Exposure risk score</span>
    </>
  );
}

const TIERS = ['Ghost', 'Low Profile', 'Half-Hidden', 'Easy Find', 'Open Book'];

/** The five tiers, 20 points each (same cut-offs as archetype() in lib/scoring.ts), with a marker at the real score. */
export function TierScale({ score }: { score: number }) {
  const at = Math.min(4, Math.floor(score / 20));
  return (
    <div role="img" aria-label={`Tier ${at + 1} of 5: The ${TIERS[at]}`}>
      <div className="relative flex gap-1 pt-2.5">
        {TIERS.map((t, i) => (
          <span key={t} className="h-1 flex-1 rounded-full" style={{ background: i <= at ? tone(score).arc : 'rgba(223,229,235,.1)', opacity: i <= at ? 0.35 + (0.65 * (i + 1)) / (at + 1) : 1 }} />
        ))}
        <span className="absolute top-0 h-0 w-0 -translate-x-1/2 border-x-[5px] border-t-[6px] border-x-transparent border-t-silver" style={{ left: `${Math.min(99, Math.max(1, score))}%` }} />
      </div>
      <div className="mt-2 flex justify-between font-mono text-[11px] text-dim">
        <span className={at === 0 ? 'text-silver' : ''}>The Ghost</span>
        {at > 0 && at < 4 && <span className="text-silver">The {TIERS[at]}</span>}
        <span className={at === 4 ? 'text-silver' : ''}>The Open Book</span>
      </div>
    </div>
  );
}

export function ScoreGauge({ score, percentile, size = 'lg', tag }: { score: number; percentile: number | null; size?: 'lg' | 'sm'; tag?: string }) {
  const t = tone(score);
  if (size === 'sm') {
    return (
      <div className="flex items-center gap-5">
        <div className="relative h-[112px] w-[112px] shrink-0">
          <Arc score={score} width={11} />
          <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
            <Count score={score} className="num text-[38px] font-medium tracking-tighter" />
            <span className="num mt-1 text-[11px] text-mute">/100</span>
          </span>
        </div>
        <div className="min-w-0">
          <p className="eyebrow">Exposure score</p>
          <p className="mt-1 text-[21px] font-medium leading-tight tracking-tight" style={{ color: t.text }}>
            {scoreLabel(score)}
          </p>
          {tag && <p className="num mt-2 inline-block rounded-md border border-line-strong bg-surface-2 px-2 py-1 text-[12px] text-silver">{tag}</p>}
          {percentile != null && (
            <p className="mt-2 text-[13px] text-mute">
              More exposed than <b className="num font-medium text-ink">{percentile}%</b> of people who checked
            </p>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-[210px] w-[210px]">
        <Arc score={score} width={9} />
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <Count score={score} className="num text-[68px] font-medium leading-none tracking-tighter" />
          <span className="eyebrow mt-2">Exposure score</span>
        </div>
      </div>
      <p className="-mt-3 text-xl font-medium tracking-tight" style={{ color: t.text }}>
        {scoreLabel(score)}
      </p>
      {tag && <p className="num mt-2 rounded-md border border-line-strong bg-surface-2 px-2.5 py-1 text-[12px] text-silver">{tag}</p>}
      {percentile != null && (
        <p className="mt-2 text-sm text-mute">
          More visible than <b className="num font-medium text-ink">{percentile}%</b> of people who checked
        </p>
      )}
    </div>
  );
}
