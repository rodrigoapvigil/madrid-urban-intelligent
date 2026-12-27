/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.dmiyc.com' }],
        destination: 'https://dmiyc.com/:path*',
        permanent: true,
      },
      { source: '/barrios', destination: '/madrid/barrios', permanent: true },
      { source: '/barrios/:slug*', destination: '/madrid/barrio/:slug*', permanent: true },
      { source: '/sobre-mi', destination: '/sobre-el-proyecto', permanent: true },
      { source: '/politica-privacidad', destination: '/privacidad', permanent: true },
      { source: '/terminos-uso', destination: '/aviso-legal', permanent: true },
      { source: '/blog', destination: '/', permanent: true },
      { source: '/blog/:path*', destination: '/', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: '/data/(.*)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
