/**
 * Editorial artwork from public/images. Pre-sized WebP files with the JPG as fallback, served as plain files:
 * the deploy uploads a locally built bundle, so nothing depends on an image library on the server.
 */
const ART = {
  'hero-obsidian': { widths: [768, 1280], w: 1280, h: 720 },
  'scene-shadow-profile': { widths: [768, 1152], w: 1152, h: 864 },
  'scene-recruiter': { widths: [640, 1280], w: 1280, h: 720 },
  'scene-phone-check': { widths: [640, 1152], w: 1152, h: 864 },
  'scene-clean-slate': { widths: [640, 1280], w: 1280, h: 720 },
  'dossier-vault': { widths: [240, 640, 1152], w: 1152, h: 864 },
  'privacy-lens': { widths: [320, 640, 1152], w: 1152, h: 864 },
} as const;

export function Art({ name, sizes, alt = '', className = '', eager = false }: { name: keyof typeof ART; sizes: string; alt?: string; className?: string; eager?: boolean }) {
  const a = ART[name];
  return (
    <picture className="contents">
      <source type="image/webp" srcSet={a.widths.map((w) => `/images/${name}-${w}.webp ${w}w`).join(', ')} sizes={sizes} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/images/${name}.jpg`} alt={alt} width={a.w} height={a.h} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} decoding="async" className={`object-cover ${className}`} />
    </picture>
  );
}
