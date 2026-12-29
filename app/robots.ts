import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/constants';

export default function robots(): MetadataRoute.Robots {
  const base = SITE.url.replace(/\/$/, '');
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // /admin and /book/success are deliberately not listed: both send noindex,
      // and a crawler that is blocked here never gets to see it.
      disallow: ['/api/'],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
