import type { NextConfig } from 'next';

// Preserve static rendering: Next hydration and Motion use inline scripts/styles.
// This baseline policy is intentionally not presented as a nonce-based XSS policy.
const isDev = process.env.NODE_ENV === 'development';
const csp = [
 "default-src 'self'",
 `script-src 'self' 'unsafe-inline' *.iubenda.com${isDev ? " 'unsafe-eval'" : ''}`,
 "style-src 'self' 'unsafe-inline' *.iubenda.com", "img-src 'self' data: blob: *.iubenda.com",
 "font-src 'self' *.iubenda.com", "media-src 'self' blob: https://pmkyeqrfkunypfkbjnyg.supabase.co",
 `connect-src 'self' *.iubenda.com https://pmkyeqrfkunypfkbjnyg.supabase.co${isDev ? ' ws: wss:' : ''}`,
 // HighLevel booking widget shown after a Benessere Digitale contact request.
 "frame-src *.iubenda.com https://api.leadconnectorhq.com",
 "object-src 'none'", "base-uri 'self'", "form-action 'self' mailto:",
 "frame-ancestors 'none'", ...(!isDev ? ['upgrade-insecure-requests'] : []),
].join('; ');
// Scope Meta's required endpoints to the check-up, where consent gates loading.
const recruitingMetaCsp = csp
 .replace("script-src 'self'", "script-src 'self' https://connect.facebook.net")
 .replace("img-src 'self'", "img-src 'self' https://www.facebook.com")
 .replace("connect-src 'self'", "connect-src 'self' https://www.facebook.com");
// Automation Lab funnel: Meta Pixel and Google tag, loaded by the page only after the iubenda choice.
const automationLabCsp = csp
 .replace("script-src 'self'", "script-src 'self' https://connect.facebook.net https://www.googletagmanager.com")
 .replace("img-src 'self'", "img-src 'self' https://www.facebook.com https://www.googletagmanager.com https://*.google-analytics.com https://googleads.g.doubleclick.net https://www.google.com https://www.google.it")
 .replace("connect-src 'self'", "connect-src 'self' https://www.facebook.com https://connect.facebook.net https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://googleads.g.doubleclick.net https://www.google.com")
 .replace("frame-src *.iubenda.com", "frame-src *.iubenda.com https://td.doubleclick.net https://www.googletagmanager.com");
// Both representations of / must bypass HTTP caches while Next overwrites Vary.
// This affects response caching only: the real home remains prerendered for Readable.
const readableCacheHeaders = [
 { key: 'Cache-Control', value: 'private, no-store, max-age=0, must-revalidate' },
 { key: 'CDN-Cache-Control', value: 'no-store' },
 { key: 'Vercel-CDN-Cache-Control', value: 'no-store' },
];
const nextConfig: NextConfig = {
 experimental: { globalNotFound: true },
 allowedDevOrigins: ['terminal.local'],
 images: { qualities: [75, 100] },
 poweredByHeader: false,
 // PDF.js resolves its worker and native canvas from its own Node module URL.
 serverExternalPackages: ['pdfjs-dist'],
 // The Radar report PDF reads its fonts and logos from disk.
 outputFileTracingIncludes: {
  '/api/radar/**': ['./src/lib/radar/fonts/**', './src/lib/radar/assets/**'],
  '/api/annunci-10x/**': ['./node_modules/pdfkit/js/standard-fonts/**', './public/horyzon-logo-canonical.png', './public/performia-logo.png'],
  '/api/cron/recruiting-checkups': ['./node_modules/pdfkit/js/standard-fonts/**', './public/horyzon-logo-canonical.png', './public/performia-logo.png'],
  '/api/annunci-10x/source-file': ['./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs', './node_modules/@napi-rs/canvas*/**'],
 },
 async headers() {
  return [{ source: '/:path*', headers: [
   { key: 'Content-Security-Policy', value: csp },
   { key: 'Strict-Transport-Security', value: 'max-age=63072000' },
   { key: 'X-Frame-Options', value: 'DENY' },
   { key: 'X-Content-Type-Options', value: 'nosniff' },
   { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
   { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  ] }, { source: '/recruiting/check-up-annuncio', headers: [
   { key: 'Content-Security-Policy', value: recruitingMetaCsp },
   { key: 'Referrer-Policy', value: 'strict-origin' },
  ] }, { source: '/architetti-digitali/automation-lab', headers: [
   { key: 'Content-Security-Policy', value: automationLabCsp },
   { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  ] }, { source: '/recruiting', headers: [
   { key: 'Content-Security-Policy', value: csp
    .replace("img-src 'self'", "img-src 'self' https://performia.com/media/mvtayfzl-1rjc49gn.webp")
    .replace("media-src 'self'", "media-src 'self' https://performia.com/media/mvtaycut-4wtdne.mp4") },
  ] }, { source: '/internal/radar-patrimoniale/advisor-preview', headers: [
   { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
   { key: 'Cache-Control', value: 'no-store, private' },
   { key: 'Referrer-Policy', value: 'no-referrer' },
   { key: 'Content-Security-Policy', value: `default-src 'self'; script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'${isDev ? ' ws: wss:' : ''}; form-action 'none'; frame-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'` },
  ] }, { source: '/radar-patrimoniale', headers: [
   { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
   { key: 'Referrer-Policy', value: 'no-referrer' },
   // Keep inherited third-party consent scripts away from this in-memory demo.
   { key: 'Content-Security-Policy', value: `default-src 'self'; script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'${isDev ? ' ws: wss:' : ''}; form-action 'none'; frame-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'` },
  ] }, { source: '/candidature/architetti-patrimoniali/startup', headers: [
   // Permit only the Horyzon-owned Vercel Blob video host on the Startup page.
   { key: 'Content-Security-Policy', value: csp.replace(
     "media-src 'self' blob: https://pmkyeqrfkunypfkbjnyg.supabase.co",
     "media-src 'self' blob: https://pmkyeqrfkunypfkbjnyg.supabase.co https://zbpegzd1dv3ut14o.public.blob.vercel-storage.com",
   ) },
   { key: 'Referrer-Policy', value: 'no-referrer' },
   { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  ] }, { source: '/annunci-10x', headers: [
   { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  ] }, ...['percorso-architetto-patrimoniale', 'evento'].map(slug => ({
   source: `/benessere-patrimoniale/${slug}/:path*`,
   headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
  })), { source: '/', headers: [
   ...readableCacheHeaders,
   { key: 'Vary', value: 'Accept, RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch' },
  ] }, { source: '/home.md', headers: [
   ...readableCacheHeaders,
   { key: 'Content-Type', value: 'text/markdown; charset=utf-8' },
   { key: 'X-Robots-Tag', value: 'noindex, follow' },
   { key: 'Link', value: '<https://horyzon.it>; rel="canonical"' },
  ] }];
 },
 async redirects() { return [
  { source: '/horyzon', destination: '/chi-siamo', permanent: true },
  { source: '/benessere-patrimoniale/percorso-architetto-patrimoniale', destination: '/candidature/architetti-patrimoniali', permanent: true },
  { source: '/benessere-patrimoniale/percorso-architetto-patrimoniale/grazie', destination: '/candidature/architetti-patrimoniali/grazie', permanent: true },
  { source: '/benessere-patrimoniale/evento', destination: '/evento/quello-che-le-banche-non-dicono', permanent: true },
  { source: '/benessere-patrimoniale/evento/grazie', destination: '/evento/quello-che-le-banche-non-dicono/grazie', permanent: true },
  { source: '/v/frank/Frank-Cannoletta.vcf', destination: '/v/frank/contact.vcf', permanent: true },
  { source: '/v/:person/index.php', destination: '/v/:person', permanent: true },
  { source: '/v/:person/download.php', destination: '/v/:person/contact.vcf', permanent: true },
 ]; },
};
export default nextConfig;
