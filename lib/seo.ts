import type { Metadata } from 'next';
import { SITE } from '@/lib/constants';

export const OG_IMAGE = {
  url: '/og-image.jpg',
  width: 1200,
  height: 630,
  alt: '3Sixty Protect close protection officer escorting a client',
};

/**
 * Per-page Open Graph + Twitter tags.
 *
 * Next.js replaces (not merges) a parent's `openGraph`/`twitter` when a page sets
 * its own, so a page that sets only title/description/url would lose the share
 * image, site name and locale. Always build them through this helper.
 */
export function socialMeta(opts: {
  title: string;
  description: string;
  path: string;
}): Pick<Metadata, 'openGraph' | 'twitter'> {
  return {
    openGraph: {
      type: 'website',
      locale: 'en_GB',
      siteName: SITE.name,
      url: opts.path,
      title: opts.title,
      description: opts.description,
      images: [OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: opts.title,
      description: opts.description,
      images: [OG_IMAGE.url],
    },
  };
}
