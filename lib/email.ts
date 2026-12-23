import 'server-only';
import { firstName } from './target';
import { BRAND, DATA_RETENTION_DAYS, SUPPORT_EMAIL, YEARLY_PRICE } from './config';
export { magicLink, unsubscribeLink } from './magic';

// Sending, in order of preference:
//   RESEND_API_KEY → Resend (https://resend.com)
//   SMTP_URL       → smtp://localhost:25 on a Zone virtual server (no password; 1 email / 5 s, queued below),
//                    or any external SMTP server on port 2525 (Zone blocks 25/465/587 to the outside)
//   neither        → logged to the console (dev) — nothing reaches customers!
type Opts = { unsubscribe?: string };

let smtp: any = null;
async function smtpTransport() {
  if (!smtp) {
    const nodemailer = (await import('nodemailer')).default;
    const url = process.env.SMTP_URL!;
    smtp = nodemailer.createTransport(await localSmtpOptions(url) ?? url);
  }
  return smtp;
}

// Zone's local SMTP offers STARTTLS with a *.tll07.zoneas.eu certificate, but serves it without the Sectigo DV R36
// intermediate and under a name that doesn't match "localhost". Verification stays on: we add the missing
// intermediate to Node's roots and verify against the machine's real hostname (when it's a zoneas.eu host).
async function localSmtpOptions(url: string) {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return null;
  }
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) return null;
  const [tls, os, { SECTIGO_DV_R36_PEM }] = await Promise.all([import('node:tls'), import('node:os'), import('./zone-smtp-ca')]);
  const hostname = os.hostname();
  return {
    url,
    tls: {
      ca: [...tls.rootCertificates, SECTIGO_DV_R36_PEM],
      ...(hostname.endsWith('.zoneas.eu') ? { servername: hostname } : {}),
    },
  };
}

// Zone's web-server mail (smtp://localhost:25) allows one email every 5 seconds and blocks the account when
// exceeded — so SMTP sends go through a queue with a gap between them (SMTP_GAP_MS, default 5500).
const gq = globalThis as unknown as { __mailq?: Promise<unknown> };
function queued<T>(job: () => Promise<T>): Promise<T> {
  const gap = Number(process.env.SMTP_GAP_MS ?? 5500);
  const run = (gq.__mailq ?? Promise.resolve()).then(job);
  gq.__mailq = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, gap)));
  return run;
}

export const emailConfigured = () => !!(process.env.RESEND_API_KEY || process.env.SMTP_URL);

export async function sendEmail(to: string, subject: string, html: string, opts: Opts = {}) {
  const from = process.env.EMAIL_FROM || `${BRAND} <${SUPPORT_EMAIL}>`;
  // One-click unsubscribe on reminder mails (Gmail/Yahoo bulk-sender rules).
  const headers: Record<string, string> = opts.unsubscribe
    ? { 'List-Unsubscribe': `<${opts.unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
    : {};
  try {
    if (process.env.RESEND_API_KEY) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to, subject, html, headers, reply_to: SUPPORT_EMAIL }),
      });
      if (!res.ok) console.error('[email] resend', res.status, (await res.text()).slice(0, 200));
      return res.ok;
    }
    if (process.env.SMTP_URL) {
      const t = await smtpTransport();
      await queued(() => t.sendMail({ from, to, subject, html, headers, replyTo: SUPPORT_EMAIL, text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() }));
      return true;
    }
  } catch (e) {
    console.error('[email] send failed', String(e).slice(0, 200));
    return false;
  }
  console.log(`[email:dev] to=${to} subject="${subject}"\n${html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 400)}`);
  return true;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const shell = (inner: string) =>
  `<div style="background:#0b0c10;padding:28px 12px"><div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;max-width:480px;margin:auto;padding:28px 24px;color:#dfe5eb;background:#111217;border:1px solid #25272d;border-radius:14px;font-size:15px;line-height:1.6">
<p style="margin:0 0 20px;font-size:13px;font-weight:600;letter-spacing:3px;color:#f3f6f9">${esc(BRAND.toUpperCase())}</p>
${inner}</div></div>`;
const button = (link: string, text: string) =>
  `<p style="margin:28px 0"><a href="${link}" style="display:inline-block;background:#dfe5eb;color:#0b0c10;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:600">${text}</a></p>`;

/** "Already paid?" on the account page. */
export const signInEmail = (link: string) =>
  shell(`<h2>Open your report</h2><p>Tap the button to sign in on this device.</p>${button(link, 'Open my report')}<p style="font-size:12px;color:#8e98a4">Didn't ask for this? You can ignore this email.</p>`);

function layout(body: string, link: string, cta = 'See your report', unsubscribe?: string) {
  const address = process.env.COMPANY_ADDRESS || '';
  return shell(`${body}
${button(link, cta)}
<p style="font-size:12px;color:#8e98a4">You got this because you ran a scan on ${BRAND}. Public sources only. Searches are deleted after ${DATA_RETENTION_DAYS} days.
<a href="${link}" style="color:#dfe5eb">Manage or delete your data</a>.${unsubscribe ? ` <a href="${unsubscribe}" style="color:#dfe5eb">Unsubscribe</a>.` : ''}${address ? `<br>${esc(address)}` : ''}</p>`);
}

export function deletionDate(createdAt: string | Date) {
  return new Date(new Date(createdAt).getTime() + DATA_RETENTION_DAYS * 864e5).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

/** Sent immediately when they leave their email during the scan (the link they asked for). */
export function savedEmail(name: string, link: string) {
  return {
    subject: `Your ${BRAND} results for ${name}`,
    html: layout(`<h2>Your results are saved</h2><p>Open them any time from this link — it works on any device.</p>`, link, 'Open my results'),
  };
}

/** Reminders (opt-in only), built from the user's real, still-blurred findings and real dates. */
export function recoveryEmail(
  kind: 'r1' | 'r2' | 'r3' | 'r4',
  d: { link: string; first: string | null; total: number; locked: number; sources: string[]; brokers: number; score: number | null; createdAt: string; unsubscribe?: string },
) {
  const layout_ = (body: string, link: string) => layout(body, link, 'See your report', d.unsubscribe);
  const src = d.sources.slice(0, 4).map(esc).join(', ');
  const del = deletionDate(d.createdAt);
  if (kind === 'r1')
    return {
      subject: `${d.first ? `${d.first}, ` : ''}${d.total} results about you — ${d.locked} still blurred`,
      html: layout_(`<h2>${d.locked} findings are still blurred</h2><p>Including results from ${src}. They're waiting in your report.</p>`, d.link),
    };
  if (kind === 'r2')
    return {
      subject: d.brokers ? `${d.brokers} data-broker site${d.brokers > 1 ? 's list' : ' lists'} your details` : `Your exposure score: ${d.score ?? '–'}/100`,
      html: layout_(
        d.brokers
          ? `<h2>${d.brokers} data-broker listing${d.brokers > 1 ? 's' : ''}</h2><p>Sites that sell personal details have a page about you. Your report shows which ones.</p>`
          : `<h2>Your exposure score: ${d.score ?? '–'}/100</h2><p>See exactly what drives it — source by source.</p>`,
        d.link,
      ),
    };
  if (kind === 'r3')
    return {
      subject: `Still curious? Your full report is waiting`,
      html: layout_(`<h2>Everything a stranger finds about you</h2><p>${d.total} results from ${src}. One tap with Apple Pay or Google Pay.</p>`, d.link),
    };
  return {
    subject: `Your report will be deleted on ${del}`,
    html: layout_(`<h2>Deleted on ${del}</h2><p>We delete every search after ${DATA_RETENTION_DAYS} days. Your ${d.total} findings from ${src} are still there until then.</p>`, d.link),
  };
}

/** Once, 20 minutes after they opened the checkout and left without paying (opt-in only, like the reminders). */
export function abandonedEmail(d: { link: string; unsubscribe: string }) {
  return {
    subject: 'You were one tap away.',
    html: layout(
      `<h2>You were one tap away.</h2><p>You opened the checkout but didn't finish, so nothing was charged. Your report is still saved. The full version is ${YEARLY_PRICE}, renews yearly until you cancel.</p>`,
      d.link,
      'Back to my report',
      d.unsubscribe,
    ),
  };
}

// The three billing templates below are not sent: billing emails are switched off (lib/checkout.ts, lib/renewals.ts, the Stripe webhook).

/** Renewal notice. */
export function renewalEmail(d: { amount: string; date: string; plan: string; link: string }) {
  return {
    subject: `Your ${BRAND} plan renews on ${d.date}`,
    html: layout(
      `<h2>Heads-up: ${d.amount} on ${d.date}</h2><p>Your ${esc(d.plan)} renews automatically on <b>${d.date}</b> for <b>${d.amount}</b>. Nothing to do if you want to keep it. To cancel, request it on your account page.</p>`,
      d.link,
      'Manage or cancel',
    ),
  };
}

/** Card declined on renewal. */
export function paymentFailedEmail(d: { amount: string; link: string }) {
  return {
    subject: `Your ${BRAND} payment didn't go through`,
    html: layout(`<h2>We couldn't charge ${d.amount}</h2><p>Your card was declined, so your report and alerts are paused. Update your card to keep them.</p>`, d.link, 'Update card'),
  };
}

/**
 * Right after the first payment: what they bought, what renews when and how to cancel.
 * Card networks expect exactly this for subscriptions; it also prevents "I don't recognise this" disputes.
 */
export function purchaseEmail(d: {
  name: string;
  plan: string;
  today: string;
  recurring: string;
  period: 'month' | 'year';
  nextDate: string;
  reportLink: string;
  accountLink: string;
  descriptor: string;
}) {
  return {
    subject: `Your ${BRAND} report is unlocked — receipt`,
    html: layout(
      `<h2>Your full report is unlocked</h2>
<p>Thanks${firstName(d.name) ? `, ${esc(firstName(d.name)!)}` : ''}. Here's what you signed up for:</p>
<table style="width:100%;font-size:14px;border-collapse:collapse">
<tr><td style="padding:6px 0;color:#8e98a4">Plan</td><td style="padding:6px 0;text-align:right"><b>${esc(d.plan)}</b></td></tr>
<tr><td style="padding:6px 0;color:#8e98a4">Paid today</td><td style="padding:6px 0;text-align:right"><b>${d.today}</b></td></tr>
<tr><td style="padding:6px 0;color:#8e98a4">Then</td><td style="padding:6px 0;text-align:right"><b>${d.recurring} every ${d.period}</b>, next on ${d.nextDate}</td></tr>
<tr><td style="padding:6px 0;color:#8e98a4">On your statement</td><td style="padding:6px 0;text-align:right">${esc(d.descriptor)}</td></tr>
</table>
<p><b>Cancel any time:</b> request it on your <a href="${d.accountLink}" style="color:#dfe5eb">account page</a> and your subscription is cancelled within 2 business days, with no further charges.</p>`,
      d.reportLink,
      'Open my report',
    ),
  };
}

export function unsubscribedPage() {
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>Unsubscribed</title><style>body{margin:0;background:#0b0c10}</style>
<div style="font-family:system-ui,sans-serif;max-width:420px;margin:15vh auto;padding:24px;color:#f3f6f9;text-align:center">
<h2>You're unsubscribed</h2><p style="color:#8e98a4">We won't send you any more reminders. Alerts and sign-in links for an active plan still arrive.</p></div>`;
}

// ---- Free leak alerts (lib/leak-alerts.ts). Plain on purpose: no countdowns, no price, no pressure. ----

const leakFooter = (unsubscribe: string) => {
  const address = process.env.COMPANY_ADDRESS || '';
  return `<p style="font-size:12px;color:#8e98a4">You get this because you signed up for free leak alerts on ${esc(BRAND)}. We check once a week and only email when something new appears.
<a href="${unsubscribe}" style="color:#dfe5eb">Unsubscribe from leak alerts</a>.${address ? `<br>${esc(address)}` : ''}</p>`;
};

/** Once, when an address signs up (or signs up again after unsubscribing). */
export function leakAlertWelcomeEmail(d: { unsubscribe: string }) {
  return {
    subject: `You're signed up for free leak alerts`,
    html: shell(`<h2>Leak alerts are on</h2>
<p>You asked ${esc(BRAND)} for free leak alerts for this email address.</p>
<p>Once a week we check whether the XposedOrNot public breach index newly lists this address in a data breach. We email you only if it does. Nothing else is sent to this list.</p>
<p>Didn't sign up, or changed your mind? <a href="${d.unsubscribe}" style="color:#dfe5eb">Unsubscribe</a> and we won't email you again.</p>
${leakFooter(d.unsubscribe)}`),
  };
}

/** A breach that wasn't in the last check. Sensitive breaches (health, adult sites) are never named, only counted. */
export function leakAlertEmail(d: {
  named: { name: string; domain: string; year: string | null; exposed: string[] }[];
  unnamed: number;
  scanLink: string;
  unsubscribe: string;
}) {
  const total = d.named.length + d.unnamed;
  const one = total === 1;
  const items = d.named
    .map((b) => {
      const where = [b.domain, b.year].filter(Boolean).join(', ');
      const data = b.exposed.length ? ` Leaked data: ${esc(b.exposed.slice(0, 8).join(', ').toLowerCase())}.` : '';
      return `<li style="margin:0 0 10px"><b>${esc(b.name)}</b>${where ? ` (${esc(where)})` : ''}.${data}</li>`;
    })
    .join('');
  const rest = d.unnamed
    ? `<p>${d.named.length ? `There ${d.unnamed === 1 ? 'is 1 more' : `are ${d.unnamed} more`}` : `There ${d.unnamed === 1 ? 'is 1' : `are ${d.unnamed}`}`} we don't name by email. Search your address on <a href="https://xposedornot.com/" style="color:#dfe5eb">xposedornot.com</a> to see ${d.unnamed === 1 ? 'it' : 'them'}.</p>`
    : '';
  return {
    subject: one ? 'A data breach newly listed for your email address' : `${total} data breaches newly listed for your email address`,
    html: shell(`<h2>${one ? 'A breach newly listed for your address' : `${total} breaches newly listed for your address`}</h2>
<p>${one ? "Since our last weekly check, the public breach index we use lists a data breach that includes your email address and didn't list it before. It may be a recent breach or an older one that was only now linked to your address." : `Since our last weekly check, the public breach index we use lists ${total} data breaches that include your email address and didn't list them before. They may be recent breaches or older ones that were only now linked to your address.`}</p>
${items ? `<ul style="padding-left:20px;margin:16px 0">${items}</ul>` : ''}${rest}
<p><b>What to do:</b> change the password on ${one ? 'that site' : 'those sites'} and anywhere you used the same password, and turn on two-step login where it is offered.</p>
<p style="color:#8e98a4">Source: XposedOrNot (xposedornot.com), a public index of known data breaches. We never see or show passwords.</p>
<p style="color:#8e98a4">Want to see what else is public about your address? <a href="${d.scanLink}" style="color:#dfe5eb">Run a free scan</a>.</p>
${leakFooter(d.unsubscribe)}`),
  };
}

const plainPage = (title: string, inner: string) =>
  `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${esc(title)}</title><style>body{margin:0;background:#0b0c10}button{font:inherit;min-height:48px;padding:0 22px;border:0;border-radius:3px;background:#dfe5eb;color:#0b0c10;font-weight:600;cursor:pointer}</style>
<div style="font-family:system-ui,sans-serif;max-width:420px;margin:15vh auto;padding:24px;color:#f3f6f9;text-align:center">${inner}</div>`;

/** GET on the link: one more tap, so mail scanners that open links can't unsubscribe anyone. */
export function leakAlertConfirmPage(action: string) {
  return plainPage(
    'Unsubscribe from leak alerts',
    `<h2>Stop leak alerts?</h2><p style="color:#8e98a4">We'll stop checking this address and won't send you any more leak alerts.</p>
<form method="post" action="${esc(action)}" style="margin-top:24px"><button type="submit">Unsubscribe</button></form>`,
  );
}

export function leakAlertUnsubscribedPage(ok: boolean) {
  return ok
    ? plainPage('Unsubscribed', `<h2>You're unsubscribed from leak alerts</h2><p style="color:#8e98a4">We won't send you any more leak alerts. You can sign up again any time from a scan's results.</p>`)
    : plainPage('Link not valid', `<h2>This link didn't work</h2><p style="color:#8e98a4">It may be incomplete. Reply to any leak-alert email and we'll unsubscribe you by hand.</p>`);
}

/** To the owner: a customer asked to cancel. Cancelling is done by hand in Stripe (nothing in the app cancels a paid plan). */
export function cancelRequestOwnerEmail(d: {
  email: string;
  source: string;
  reason: string | null;
  match: { subscriptionId: string; customerId: string | null; status: string | null } | null;
  createdAt: Date;
  adminLink: string;
}) {
  const row = (k: string, v: string) => `<tr><td style="padding:6px 8px 6px 0;color:#8e98a4;vertical-align:top">${k}</td><td style="padding:6px 0;word-break:break-word">${v}</td></tr>`;
  const match = d.match
    ? row('Subscription', `<b>${esc(d.match.subscriptionId)}</b>`) + row('Customer', esc(d.match.customerId ?? '—')) + row('Status', esc(d.match.status ?? '—'))
    : row('Subscription', '<b>No match found — check Stripe by email</b>');
  return {
    subject: `[${BRAND}] Cancellation request: ${d.email}`,
    html: shell(`<h2>Cancellation request</h2>
<p>Cancel this subscription by hand in Stripe within 2 business days, then mark the request done on the admin page.</p>
<table style="width:100%;font-size:14px;border-collapse:collapse">
${row('Email', esc(d.email))}
${match}
${row('Reason', d.reason ? esc(d.reason).replace(/\n/g, '<br>') : '—')}
${row('Source', esc(d.source))}
${row('Received', esc(d.createdAt.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'))}
</table>
${button(d.adminLink, 'Open admin')}
<p style="font-size:12px;color:#8e98a4">The admin page needs ?key=ADMIN_KEY.</p>`),
  };
}

/** To the customer: their cancellation request arrived. Sent at most once a day per address. */
export function cancelRequestReceivedEmail() {
  return {
    subject: `We received your ${BRAND} cancellation request`,
    html: shell(`<h2>Cancellation request received</h2>
<p>We received your cancellation request. Your subscription will be cancelled within 2 business days and you won't be charged again.</p>
<p style="font-size:12px;color:#8e98a4">Didn't ask for this? Reply to this email and we'll keep your plan as it is.</p>`),
  };
}
