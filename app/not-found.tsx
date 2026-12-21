import Link from 'next/link';
import { Footer } from '@/components/Footer';

export default function NotFound() {
  return (
    <>
      <div className="mx-auto flex min-h-[64dvh] max-w-[520px] flex-col items-center justify-center text-center">
        <span className="stamp text-[14px]! -rotate-3 text-danger-ink">No record</span>
        <h1 className="display mt-8 text-[34px] sm:text-[46px]">This report isn&apos;t available</h1>
        <p className="mt-4 text-[16px] leading-relaxed text-mute">It may have been deleted after 30 days, or it belongs to another device.</p>
        <Link href="/" className="btn-primary mt-8 max-w-[320px]">Scan my email</Link>
      </div>
      <Footer />
    </>
  );
}
