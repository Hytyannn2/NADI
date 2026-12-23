/**
 * Next.js Application Configuration
 * 
 * Configures Content Security Policy (CSP), security headers (HSTS, X-Frame-Options),
 * static asset caching rules, and Turbopack workspace roots.
 */
import type { NextConfig } from "next";
import path from "path";

// Content Security Policy (CSP) allowing verified GIS map tile providers, Google Translate, and telemetry APIs
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
// The local test database is not on supabase.co, so the configured address is always allowed
const supabaseOrigins = supabaseUrl ? `${new URL(supabaseUrl).origin} ${new URL(supabaseUrl).origin.replace(/^http/, 'ws')} ` : '';
const cspHeader = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://vercel.live https://translate.google.com https://translate.googleapis.com https://*.googleapis.com https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://translate.googleapis.com https://fonts.googleapis.com https://*.gstatic.com https://www.gstatic.com",
  "img-src 'self' data: blob: https://*.openstreetmap.org https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com https://*.global.ssl.fastly.net https://server.arcgisonline.com https://services.arcgisonline.com https://*.google.com https://mt0.google.com https://mt1.google.com https://mt2.google.com https://mt3.google.com https://*.googleusercontent.com https://*.open-meteo.com https://*.supabase.co https://api.mapbox.com https://ui-avatars.com https://translate.google.com https://www.google.com https://*.gstatic.com https://fonts.gstatic.com https://www.gstatic.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self' ${supabaseOrigins}https://*.supabase.co wss://*.supabase.co https://api.open-meteo.com https://publicinfobanjir.water.gov.my https://translate.googleapis.com https://*.googleapis.com https://api.bigdatacloud.net https://*.basemaps.cartocdn.com https://basemaps.cartocdn.com https://*.openstreetmap.org https://services.arcgisonline.com https://server.arcgisonline.com https://*.google.com https://mt0.google.com https://mt1.google.com https://mt2.google.com https://mt3.google.com https://*.gstatic.com`,
  "frame-src 'self' https://challenges.cloudflare.com",
].join('; ');

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  productionBrowserSourceMaps: false,
  async headers() {
    return [
      {
        source: '/(favicon.ico|favicon.jpg|icon.jpg|logo.png|images/.*|manifest.json)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: cspHeader,
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(self), geolocation=(self)',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
