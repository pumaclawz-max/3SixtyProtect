import { SITE } from '@/lib/constants';
import type { Course } from '@/lib/types';
import type { Service } from '@/lib/services';

const BASE = SITE.url.replace(/\/$/, '');
const PHONE = SITE.phoneHref.replace(/^tel:/, '');
export const abs = (path: string) => (path.startsWith('http') ? path : `${BASE}${path}`);

export const ORG_ID = `${BASE}/#organization`;
export const CENTRE_ID = `${BASE}/#training-centre`;
const WEBSITE_ID = `${BASE}/#website`;

/** Site-wide graph: the company, its London training centre and the website. */
export function siteGraph(services: Service[]) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['Organization', 'EducationalOrganization'],
        '@id': ORG_ID,
        name: SITE.name,
        legalName: '3Sixty Protect Ltd',
        url: BASE,
        logo: { '@type': 'ImageObject', url: abs('/logo-512.png'), width: 512, height: 512 },
        image: abs('/og-image.jpg'),
        description: SITE.description,
        email: SITE.email,
        telephone: PHONE,
        foundingDate: '2015-01-13',
        address: {
          '@type': 'PostalAddress',
          streetAddress: '20-22 Wenlock Road',
          addressLocality: 'London',
          postalCode: 'N1 7GU',
          addressCountry: 'GB',
        },
        areaServed: { '@type': 'Country', name: 'United Kingdom' },
        knowsAbout: [
          'Executive protection',
          'Close protection',
          'Security risk management consultancy',
          'Technical surveillance',
          'Manpower supply and management',
          'Private investigations',
          'SIA Door Supervision training',
          'SIA Close Protection training',
        ],
        // Add the real profile URLs (LinkedIn, Facebook, Instagram, Google Business Profile).
        sameAs: [] as string[],
        makesOffer: services.map((s) => ({
          '@type': 'Offer',
          itemOffered: { '@type': 'Service', name: s.name, url: abs(s.href) },
        })),
      },
      {
        // The physical training centre is what local search ("SIA course near me") ranks.
        '@type': 'LocalBusiness',
        '@id': CENTRE_ID,
        name: `${SITE.name} Training Centre`,
        parentOrganization: { '@id': ORG_ID },
        url: abs('/contact'),
        image: abs('/og-image.jpg'),
        telephone: PHONE,
        email: SITE.email,
        priceRange: '££',
        address: {
          '@type': 'PostalAddress',
          streetAddress: '10-16 Tiller Road',
          addressLocality: 'London',
          addressRegion: 'Greater London',
          postalCode: 'E14 8PX',
          addressCountry: 'GB',
        },
        geo: { '@type': 'GeoCoordinates', latitude: 51.4962, longitude: -0.0234 },
        hasMap: 'https://maps.google.com/?q=10-16+Tiller+Road,+London+E14+8PX',
      },
      {
        '@type': 'WebSite',
        '@id': WEBSITE_ID,
        url: BASE,
        name: SITE.name,
        inLanguage: 'en-GB',
        publisher: { '@id': ORG_ID },
      },
    ],
  };
}

export function breadcrumbs(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [{ name: 'Home', path: '/' }, ...items].map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: abs(it.path),
    })),
  };
}

export function serviceSchema(s: Service) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: s.name,
    serviceType: s.name,
    description: s.heroBlurb,
    url: abs(s.href),
    provider: { '@id': ORG_ID },
    areaServed: { '@type': 'Country', name: 'United Kingdom' },
    ...(s.heroImage ? { image: abs(s.heroImage) } : {}),
  };
}

function hoursPerDay(c: Course): number {
  if (!c.start_time || !c.end_time) return 8;
  const [sh, sm] = c.start_time.split(':').map(Number);
  const [eh, em] = c.end_time.split(':').map(Number);
  const h = (eh * 60 + em - (sh * 60 + sm)) / 60;
  return h > 0 && h < 24 ? Math.round(h) : 8;
}

function days(c: Course): number {
  const d = (Date.parse(c.end_date) - Date.parse(c.start_date)) / 86_400_000 + 1;
  return Number.isFinite(d) && d > 0 ? Math.round(d) : 1;
}

/**
 * Course schema with real, bookable instances so Google can show the
 * "Course info" rich result (dates, price, location) in search.
 */
export function courseSchema(opts: {
  name: string;
  description: string;
  path: string;
  image?: string;
  courses: Course[];
}) {
  const live = opts.courses.filter((c) => c.status === 'published' || c.status === 'fully_booked');
  const bookable = live.filter((c) => c.status === 'published' && c.available_spaces > 0);
  const cheapest = bookable.reduce<Course | undefined>(
    (min, c) => (!min || c.price < min.price ? c : min),
    undefined,
  );

  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: opts.name,
    description: opts.description,
    url: abs(opts.path),
    inLanguage: 'en-GB',
    ...(opts.image ? { image: abs(opts.image) } : {}),
    provider: { '@id': ORG_ID, '@type': 'Organization', name: SITE.name, sameAs: BASE },
    ...(cheapest
      ? {
          offers: {
            '@type': 'Offer',
            category: 'Paid',
            price: cheapest.price.toFixed(2),
            priceCurrency: 'GBP',
            url: abs(`/book?course=${cheapest.id}`),
            availability: 'https://schema.org/InStock',
          },
        }
      : {}),
    ...(live.length
      ? {
          hasCourseInstance: live.slice(0, 10).map((c) => ({
            '@type': 'CourseInstance',
            name: c.title,
            courseMode: 'Onsite',
            startDate: c.start_date,
            endDate: c.end_date,
            courseWorkload: `PT${days(c) * hoursPerDay(c)}H`,
            location: {
              '@type': 'Place',
              name: c.location,
              address: {
                '@type': 'PostalAddress',
                addressLocality: c.location,
                addressCountry: 'GB',
              },
            },
            offers: {
              '@type': 'Offer',
              price: c.price.toFixed(2),
              priceCurrency: 'GBP',
              url: abs(`/book?course=${c.id}`),
              availability:
                c.status === 'fully_booked' || c.available_spaces <= 0
                  ? 'https://schema.org/SoldOut'
                  : 'https://schema.org/InStock',
              validFrom: c.created_at?.slice(0, 10),
            },
            maximumAttendeeCapacity: c.max_spaces,
            remainingAttendeeCapacity: Math.max(0, c.available_spaces),
          })),
        }
      : {}),
  };
}
