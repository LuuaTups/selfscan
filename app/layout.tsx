import type { Metadata, Viewport } from 'next';
import { DM_Sans, IBM_Plex_Mono, Instrument_Serif } from 'next/font/google';
import './globals.css';
import { APP_URL, BRAND } from '@/lib/config';
import { Header } from '@/components/Header';
import { ConsentBar } from '@/components/Ads';
import { AnalyticsTracker } from '@/components/AnalyticsTracker';

/** Headlines and scores · everything you read or press · data only (dossier numbers, emails, times, prices). */
const display = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], variable: '--font-display', display: 'swap' });
const sans = DM_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-sans', display: 'swap' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono', display: 'swap' });

const title = `${BRAND} — See what the internet says about you`;
const description = 'Type your email. We dig through public sources and show you what is still out there about you. Free preview, no password, about 30 seconds.';
const image = { url: '/og.png', width: 1200, height: 630, alt: title };

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title,
  description,
  // No title/description here: Next fills og: and twitter: from each page's own title, so subpages aren't shared as the homepage.
  openGraph: { type: 'website', siteName: BRAND, locale: 'en_US', url: './', images: [image] },
  twitter: { card: 'summary_large_image', images: [image] },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '32x32' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: { url: '/apple-touch-icon.png', sizes: '180x180' },
  },
  robots: { index: true, follow: true },
  // Domain verification for ad platforms / search consoles, e.g.
  // NEXT_PUBLIC_SITE_VERIFICATION="facebook-domain-verification=abc123;google-site-verification=xyz"
  other: Object.fromEntries(
    (process.env.NEXT_PUBLIC_SITE_VERIFICATION ?? '')
      .split(';')
      .map((p) => p.split('=').map((x) => x.trim()))
      .filter(([k, v]) => k && v),
  ),
};

// Zoom stays allowed (no maximum-scale / user-scalable=no).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0B0C0F',
  colorScheme: 'dark',
};

/**
 * Safety net for a browser that can't run our bundles: the scan page then never updates, so it is reloaded until the
 * server sends them on to the results. Plain ES5 on purpose, and only ever on the scan page (LiveScan.tsx sets data-live).
 */
const SCAN_FALLBACK = `if(/^\\/s\\/[^\\/]+\\/scan\\/?$/.test(location.pathname))setTimeout(function(){if(!document.documentElement.getAttribute('data-live')&&/\\/scan\\/?$/.test(location.pathname))location.reload()},12000)`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body className="bg-bg text-ink antialiased">
        {/* First, so a page view comes before anything the page itself reports */}
        <AnalyticsTracker />
        <ConsentBar />
        <Header />
        <script dangerouslySetInnerHTML={{ __html: SCAN_FALLBACK }} />
        <main className="mx-auto min-h-dvh w-full max-w-[1180px] px-5 md:px-8">{children}</main>
      </body>
    </html>
  );
}
