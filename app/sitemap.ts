import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/constants';
import { DETAIL_SERVICES } from '@/lib/services';
import { COURSE_OVERVIEWS } from '@/lib/course-overviews';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = SITE.url.replace(/\/$/, '');
  const routes = [
    { path: '/', priority: 1 },
    { path: '/services', priority: 0.9 },
    { path: '/door-supervision', priority: 0.9 },
    { path: '/close-protection', priority: 0.9 },
    { path: '/calendar', priority: 0.8 },
    { path: '/book', priority: 0.8 },
    { path: '/contact', priority: 0.6 },
    { path: '/privacy-policy', priority: 0.2 },
    ...DETAIL_SERVICES.map((s) => ({
      path: '/services/' + s.slug,
      priority: 0.8,
    })),
    ...COURSE_OVERVIEWS.map((c) => ({
      path: '/courses/' + c.slug,
      priority: 0.8,
    })),
  ];

  // A lastModified that changes on every request teaches Google to ignore it.
  // Bump CONTENT_UPDATED when page copy changes; the calendar/booking pages
  // carry live course dates so they report today.
  const CONTENT_UPDATED = new Date('2026-11-12');
  const today = new Date();
  const live = new Set(['/', '/calendar', '/book', '/door-supervision', '/close-protection']);
  return routes.map((r) => ({
    url: `${base}${r.path}`,
    lastModified: live.has(r.path) || r.path.startsWith('/courses/') ? today : CONTENT_UPDATED,
    changeFrequency: live.has(r.path) ? ('daily' as const) : ('monthly' as const),
    priority: r.priority,
  }));
}
