'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { track } from '@/components/track';
import { Spinner } from '@/components/ui';
import { IconCheck, IconMail, IconOpen } from '@/components/icons';
import type { ChecklistItem, Letter, PackCategory } from '@/lib/removal-pack';

const LABEL: Record<PackCategory, string> = {
  data_broker: 'Data-broker listings',
  account: 'Accounts and profiles',
  photo: 'Photos and Google results',
  archive: 'Archived pages',
  other: 'Other pages that mention you',
};
const ORDER: PackCategory[] = ['data_broker', 'account', 'photo', 'archive', 'other'];
const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;

type Props = {
  scanId: string;
  brand: string;
  items: ChecklistItem[];
  letters: Letter[];
  /** "January 23, 2027": 30 days after the scan. */
  recheckDate: string;
  recheckDue: boolean;
};

/** The bought pack: the checklist (ticks saved on the server), the five letters, the PDF and the re-scan. */
export function RemovalPack(p: Props) {
  const [done, setDone] = useState<Record<string, boolean>>(() => Object.fromEntries(p.items.map((i) => [i.key, i.done])));
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const count = p.items.filter((i) => done[i.key]).length;
  const pct = p.items.length ? Math.round((count / p.items.length) * 100) : 0;

  async function toggle(key: string) {
    const next = !done[key];
    setDone((d) => ({ ...d, [key]: next })); // optimistic; put back if it didn't save
    setSaving(key);
    setError(null);
    try {
      const r = await fetch(`/api/scans/${p.scanId}/removal-pack/progress`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemKey: key, done: next }) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error ?? 'Not saved');
      if (data.progress) setDone(data.progress);
    } catch (e: any) {
      setDone((d) => ({ ...d, [key]: !next }));
      setError(e?.message ?? 'Not saved. Try again.');
    } finally {
      setSaving(null);
    }
  }

  return (
    <section id="removal-pack" className="card mt-5 scroll-mt-4 p-5 sm:p-6" aria-labelledby="pack-title">
      <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-positive-ink">Your Removal Pack</p>
      <h2 id="pack-title" className="mt-2 font-display text-[28px] leading-[1.08] sm:text-[32px]">
        {p.items.length ? `${count} of ${p.items.length} removed` : 'Nothing to remove'}
      </h2>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Removal progress">
        <div className="h-full rounded-full bg-positive transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-3 text-[13px] leading-snug text-mute">
        Do-it-yourself: {p.brand} doesn&apos;t send these requests for you. Work down the list, send each one with the link or letter, and tick it off. Your ticks are saved.
      </p>

      <div className="mt-4 flex flex-wrap gap-2 print:hidden">
        <a href={`/api/scans/${p.scanId}/removal-pack/pdf`} onClick={() => track('removal_pack_pdf', {}, p.scanId)} className="btn-ghost inline-flex w-auto items-center px-4">
          Download PDF
        </a>
      </div>

      {error && (
        <p className="mt-3 text-sm text-danger-ink" role="alert">
          {error}
        </p>
      )}

      {ORDER.map((cat) => {
        const list = p.items.filter((i) => i.category === cat);
        if (!list.length) return null;
        return (
          <div key={cat} className="mt-6">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-mute">
              {LABEL[cat]} <span className="num text-dim">{list.length}</span>
            </h3>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {list.map((it) => (
                <PackItem key={it.key} it={it} done={!!done[it.key]} saving={saving === it.key} onToggle={() => toggle(it.key)} />
              ))}
            </ul>
          </div>
        );
      })}

      <h3 className="mt-8 text-[13px] font-semibold uppercase tracking-[0.12em] text-mute">Request letters</h3>
      <p className="mt-1 text-[13px] leading-snug text-mute">Filled in with your details and the exact URLs from your scan. Copy, or open in your own mail app; read before you send.</p>
      <div className="mt-2 grid gap-2">
        {p.letters.map((l) => (
          <LetterCard key={l.id} l={l} scanId={p.scanId} />
        ))}
      </div>

      <Recheck scanId={p.scanId} date={p.recheckDate} due={p.recheckDue} />
    </section>
  );
}

function PackItem({ it, done, saving, onToggle }: { it: ChecklistItem; done: boolean; saving: boolean; onToggle: () => void }) {
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={`${it.title}: ${done ? 'done' : 'not done'}`}
          onClick={onToggle}
          disabled={saving}
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${done ? 'border-positive bg-positive text-bg' : 'border-line-strong hover:border-silver'}`}
        >
          {done && <IconCheck size={14} />}
        </button>
        <div className="min-w-0 flex-1">
          <p className={`text-[15px] leading-snug ${done ? 'text-mute line-through' : 'text-ink'}`}>{it.title}</p>
          <p className="mt-0.5 text-[13px] text-mute">
            {it.site}
            {it.possible && <span className="text-warn-ink"> · possible match, check it&apos;s you</span>}
          </p>
          <details className="group mt-1.5">
            <summary className="cursor-pointer select-none text-[13px] text-silver underline underline-offset-2">Steps · {it.processingTime}</summary>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[14px] leading-relaxed text-silver">
              {it.steps.map((s) => (
                <li key={s} className="[overflow-wrap:anywhere]">{s}</li>
              ))}
            </ol>
            <p className="mt-2 text-[13px] text-mute">Expected processing time: {it.processingTime}</p>
          </details>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            <a href={it.removalUrl} {...ext} className="inline-flex items-center gap-1 text-ink underline underline-offset-2">
              {it.removalLabel} <IconOpen size={12} />
            </a>
            {it.links.map((l) => (
              <a key={l.url} href={l.url} {...ext} className="inline-flex items-center gap-1 text-silver underline underline-offset-2">
                {l.label} <IconOpen size={12} />
              </a>
            ))}
            {it.findingUrl && (
              <a href={it.findingUrl} {...ext} className="inline-flex items-center gap-1 text-mute underline underline-offset-2">
                What we found <IconOpen size={12} />
              </a>
            )}
            {it.removalEmail && (
              <a href={`mailto:${it.removalEmail}`} className="inline-flex items-center gap-1 text-mute underline underline-offset-2">
                <IconMail size={12} /> {it.removalEmail}
              </a>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

function LetterCard({ l, scanId }: { l: Letter; scanId: string }) {
  const [copied, setCopied] = useState(false);
  const full = `Subject: ${l.subject}\n\n${l.body}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(full);
    } catch {
      // Older browsers: select-and-copy through a hidden field.
      const t = document.createElement('textarea');
      t.value = full;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setCopied(true);
    track('removal_pack_copy', { letter: l.id }, scanId);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <details className="rounded-xl border border-line bg-surface-2 px-4 py-3">
      <summary className="cursor-pointer select-none text-[15px] text-ink">
        {l.title}
        <span className="mt-0.5 block text-[13px] text-mute">{l.use}</span>
      </summary>
      <p className="mt-3 text-[13px] text-mute">
        To: <span className="text-silver">{l.to ?? (l.mailto ? 'the company’s privacy email' : 'Google’s online forms')}</span> · Subject: <span className="text-silver">{l.subject}</span>
      </p>
      <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-bg p-3 font-sans text-[13px] leading-relaxed text-silver [overflow-wrap:anywhere]">{l.body}</pre>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={copy} className="btn-ghost inline-flex w-auto items-center gap-1.5 px-4">
          {copied ? <><IconCheck size={14} /> Copied</> : 'Copy letter'}
        </button>
        {l.mailto && (
          <a href={l.mailto} className="btn-ghost inline-flex w-auto items-center gap-1.5 px-4">
            <IconMail size={14} /> Open in mail app
          </a>
        )}
      </div>
    </details>
  );
}

function Recheck({ scanId, date, due }: { scanId: string; date: string; due: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/scans/${scanId}/removal-pack/recheck`, { method: 'POST' });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.id) throw new Error(data.error ?? 'Could not start the scan');
      router.push(`/s/${data.id}/scan`);
    } catch (e: any) {
      setError(e?.message ?? 'Could not start the scan');
      setBusy(false);
    }
  }
  return (
    <div className="mt-8 rounded-xl border border-line px-4 py-4 print:hidden">
      <p className="text-[15px] text-ink">30-day re-check</p>
      <p className="mt-1 text-[13px] leading-snug text-mute">
        {due ? 'It has been 30 days since this scan: a good time to see which listings are gone.' : `Suggested re-check: ${date}. Most opt-outs have gone through by then.`} A re-scan is a fresh search of the same email or name.
      </p>
      <button type="button" onClick={run} disabled={busy} className="btn-ghost mt-3 inline-flex w-auto items-center px-4">
        {busy ? <Spinner className="h-4 w-4" /> : 'Re-run scan to check what’s gone'}
      </button>
      {error && (
        <p className="mt-2 text-sm text-danger-ink" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
