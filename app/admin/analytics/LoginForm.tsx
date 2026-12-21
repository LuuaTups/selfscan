'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Spinner } from '@/components/ui';

export function LoginForm({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await fetch('/api/analytics/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) }).catch(() => null);
    if (r?.ok) {
      router.replace('/admin/analytics');
      router.refresh();
      return;
    }
    setError((await r?.json().catch(() => null))?.error ?? 'Could not sign in. Try again.');
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-[360px] pt-[20dvh]">
      <h1 className="text-[26px] font-medium tracking-tight">Analytics</h1>
      {configured ? (
        <form onSubmit={submit} className="mt-6">
          <label htmlFor="admin-key" className="text-[13px] text-mute">Admin key</label>
          <input
            id="admin-key"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={key}
            onChange={(e) => setKey(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? 'admin-key-error' : undefined}
            className="field mt-1.5 h-12"
          />
          {error && <p id="admin-key-error" role="alert" className="mt-2 text-[13px] text-danger-ink">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary mt-3">{busy ? <Spinner /> : 'Open dashboard'}</button>
        </form>
      ) : (
        <p className="mt-4 text-[15px] leading-relaxed text-mute">
          Set <code className="num text-silver">ADMIN_ANALYTICS_KEY</code> in the server environment, then reload this page.
        </p>
      )}
    </div>
  );
}
