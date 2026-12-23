import type { Metadata } from 'next';
import Link from 'next/link';
import { HeroForm } from '../HeroForm';
import { Footer } from '@/components/Footer';
import { HeroStage } from '@/components/HeroStage';
import { Faq } from '@/components/Faq';
import { TrackView } from '@/components/ui';
import { BRAND, YEARLY_PRICE } from '@/lib/config';

// SEO landing page for "what does the internet know about me" style searches — email box above the fold.
export const metadata: Metadata = {
  title: `What does the internet know about me? Free check in 30 seconds · ${BRAND}`,
  description:
    'Type your email and see what a stranger finds about you online: social profiles, old accounts, photos, mentions and data-broker listings. Free Exposure Score, no signup.',
  alternates: { canonical: '/what-does-the-internet-know-about-me' },
};

const FAQ: [string, string][] = [
  ['What does the internet know about me?', 'Usually more than you expect: public social profiles, old accounts you forgot, photos that search engines indexed, pages that mention you, and people-search sites that list you. The scan checks these sources for your email, the handle in it and the name it spells out, and shows what it finds.'],
  ['Is the scan free?', `Yes. The scan, your Exposure Score and the first findings are free. The full report is ${YEARLY_PRICE} (basically free). It renews yearly at the same price until you cancel. You can cancel anytime by sending a cancellation request from your account page.`],
  ['How is the Exposure Score calculated?', 'Each finding adds weight by type — data-broker listings and old accounts weigh the most, social profiles the least — with diminishing returns, giving a number from 0 (invisible) to 100 (fully exposed).'],
  ['Can I search someone else?', 'No. You may only scan an email address that is yours. Looking up, monitoring or screening other people is against our terms.'],
  ['Do you show my address or phone number?', 'No. We show where you are listed, never your contact details.'],
  ['What happens to my search?', 'It stays private and is deleted after 30 days. You can delete it any time from your account page.'],
];

export default function Page() {
  return (
    <>
      <TrackView screen="seo_internet_know" />
      <HeroStage title="What does the internet know about you?" sub="Old accounts, archived pages, photos and people-search listings tied to your email." form={<HeroForm hook="stranger" refCode={null} />} />
      <section className="hairline-t grid gap-x-14 gap-y-6 pt-10 md:pt-14 lg:grid-cols-[1fr_1.45fr]">
        <h2 className="section-title">Questions, answered plainly</h2>
        <Faq items={FAQ} />
        <p className="text-[15px] text-mute lg:col-start-2">Prefer to look yourself? <Link href="/check-digital-footprint" className="link">How to check your digital footprint</Link>, step by step.</p>
      </section>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }),
        }}
      />
      <Footer />
    </>
  );
}
