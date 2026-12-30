/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverActions: {
      // Screening evidence uploads (ID scans, references) exceed the 1 MB default.
      bodySizeLimit: '12mb',
    },
  },
  poweredByHeader: false,
  // Addresses from the previous website. Google and the Google Business Profile
  // still send people to them. First match wins, so refreshers come before the
  // full close protection course.
  async redirects() {
    const moved = [
      ['/book-online', '/book'],
      ['/service-page/:slug(.*(?:top-up|refresher).*)', '/courses/close-protection-refresher'],
      ['/service-page/:slug(.*close-protection.*)', '/close-protection'],
      ['/service-page/:slug(.*cctv.*)', '/courses/cctv-operator'],
      ['/service-page/:slug*', '/calendar'],
      ['/product-page/:slug(.*cctv.*)', '/courses/cctv-operator'],
      ['/product-page/:slug*', '/calendar'],
      ['/category/:slug*', '/calendar'],
      ['/sia-security-courses', '/calendar'],
      ['/vip-protection-services', '/services/executive-protection'],
      ['/security-risk-management', '/services/security-risk-management-consultancy'],
      ['/private-investigations-services', '/services/private-investigations'],
      ['/technology', '/services'],
      ['/about-3', '/'],
      ['/providers/:slug*', '/'],
      ['/work-with-us', '/contact'],
      ['/privacy-notice', '/privacy-policy'],
    ];
    return moved.map(([source, destination]) => ({ source, destination, permanent: true }));
  },
  async headers() {
    const security = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
    ];
    return [
      { source: '/:path*', headers: security },
      // robots.txt stops crawling but not indexing of linked URLs; this does.
      { source: '/admin/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/admin', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/images/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    ];
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    // Components request quality={70}; Next 16 rejects qualities not listed here.
    qualities: [70, 75],
    deviceSizes: [640, 828, 1080, 1280, 1600, 1920],
    minimumCacheTTL: 2678400,
    remotePatterns: [
      // Supabase Storage public buckets (course images)
      { protocol: 'https', hostname: '*.supabase.co' },
      // Unsplash placeholder imagery used in the design before real assets land
      { protocol: 'https', hostname: 'images.unsplash.com' },
    ],
  },
};

export default nextConfig;
