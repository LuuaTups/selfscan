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
/**
 * The unpaid results hero: a low score there is not an all-clear (people-search sites are still unchecked, "Not ruled out"),
 * so it is set in silver instead of the "protected" green.
 */
const UNCHECKED_LOW = { arc: 'var(--color-silver)', text: 'var(--color-ink)' };
const heroTone = (score: number) => (severity(score) === 'low' ? UNCHECKED_LOW : tone(score));

function Arc({ score, width }: { score: number; width: number }) {
  const d = arcPath(100, 100, 84, 270);
  const t = tone(score).arc;
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden>
      <path d={d} stroke="rgba(236,238,242,.09)" strokeWidth={width} fill="none" strokeLinecap="butt" />
      {score > 0 && (
        <path d={d} pathLength={100} className="gauge-arc" style={{ strokeDasharray: `${score} 100` }} stroke={t} strokeWidth={width} fill="none" strokeLinecap="butt" />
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

/** The results hero: the score as the largest thing on the page, over a hairline scale. Printed as is: no count-up that could be caught at 0. */
export function ScoreFigure({ score, status, compact = false }: { score: number; status: React.ReactNode; /** smaller on a phone, so the counts, headline and unlock button fit the first screen */ compact?: boolean }) {
  const t = heroTone(score);
  return (
    <div>
      <p className="flex items-end gap-3 lg:gap-5">
        <span className={`numeral ${compact ? 'text-[104px]' : 'text-[164px]'} sm:text-[220px] lg:text-[288px]`} style={{ color: t.text === TONE.high.text ? t.arc : t.text }}>{score}</span>
        <span className={`font-display ${compact ? 'text-[28px]' : 'text-[34px]'} leading-none text-mute sm:text-[42px] lg:text-[52px]`}>/100</span>
      </p>
      <span className={`relative ${compact ? 'mt-3 sm:mt-6' : 'mt-6'} block h-px w-full bg-line-strong lg:mt-9`} aria-hidden>
        <span className="absolute left-0 top-0 h-px" style={{ width: `${score}%`, background: t.arc }} />
        <span className="absolute -top-[5px] h-[11px] w-px" style={{ left: `${Math.min(99.5, score)}%`, background: t.arc }} />
      </span>
      <p className={`${compact ? 'mt-2 text-[14px] sm:mt-3 sm:text-[15px]' : 'mt-3 text-[15px]'} leading-snug text-mute`}>Exposure score. {status}</p>
    </div>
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
          <span key={t} className="h-[3px] flex-1" style={{ background: i <= at ? tone(score).arc : 'rgba(236,238,242,.1)', opacity: i <= at ? 0.35 + (0.65 * (i + 1)) / (at + 1) : 1 }} />
        ))}
        <span className="absolute top-0 h-0 w-0 -translate-x-1/2 border-x-[5px] border-t-[6px] border-x-transparent border-t-silver" style={{ left: `${Math.min(99, Math.max(1, score))}%` }} />
      </div>
      <div className="mt-2 flex justify-between text-[12px] text-mute">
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
          <Arc score={score} width={5} />
          <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
            <Count score={score} className="numeral text-[50px]" />
            <span className="mt-2 text-[12px] text-mute">/100</span>
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-[13px] text-mute">Exposure score</p>
          <p className="mt-1 font-display text-[27px] leading-tight" style={{ color: t.text }}>
            {scoreLabel(score)}
          </p>
          {tag && <p className="mt-1 text-[14px] text-silver">{tag}</p>}
          {percentile != null && (
            <p className="mt-2 text-[13px] text-mute">
              More exposed than <b className="font-medium text-ink">{percentile}%</b> of people who checked
            </p>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-[210px] w-[210px]">
        <Arc score={score} width={4} />
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <Count score={score} className="numeral text-[96px]" />
          <span className="mt-3 text-[13px] text-mute">Exposure score</span>
        </div>
      </div>
      <p className="-mt-3 font-display text-[29px] leading-tight" style={{ color: t.text }}>
        {scoreLabel(score)}
      </p>
      {tag && <p className="mt-1 text-[14px] text-silver">{tag}</p>}
      {percentile != null && (
        <p className="mt-2 text-sm text-mute">
          More visible than <b className="font-medium text-ink">{percentile}%</b> of people who checked
        </p>
      )}
    </div>
  );
}
