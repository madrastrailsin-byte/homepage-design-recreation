import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const itineraryCoverPattern = supabaseUrl?.startsWith('https://')
  ? new URL('/storage/v1/object/public/itinerary-covers/**', supabaseUrl)
  : null

/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ['192.168.1.4'],
  turbopack: {
    root: __dirname,
  },
  outputFileTracingRoot: __dirname,
  async headers() {
    const routeSecurityHeaders = [
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
    ]
    return [
      ...['/team/:path*', '/itinerary/:path*', '/api/:path*'].map(source => ({ source, headers: routeSecurityHeaders })),
      {
        source: '/videos/services/hero.058e56fde19b.mp4',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/videos/services/hero-cta.5c822b2d6e09.mp4',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/hdri/sunrise-clouds-01.12160ae49759.exr',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/textures/earth_normal_8k.40053a14fef6.png',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/textures/earth_specular_8k.733e74bbe1ff.png',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/textures/earth_clouds_8k.b6a30378ffda.jpg',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/textures/earth-clouds-4k.c2fe168bcb69.webp',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/backgrounds/stars.1fd005ddd6d5.jpg',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ]
  },
  images: {
    qualities: [70, 75, 78],
    remotePatterns: [
      ...(itineraryCoverPattern ? [itineraryCoverPattern] : []),
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/photo-*',
        search: '?q=85&w=1400&auto=format&fit=crop',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/photo-*',
        search: '?q=85&w=1600&auto=format&fit=crop',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/photo-*',
        search: '?q=85&w=1800&auto=format&fit=crop',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/photo-*',
        search: '?q=85&w=2000&auto=format&fit=crop',
      },
    ],
  },
}

export default nextConfig
