import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'X-VTU Vendor Platform',
    short_name: 'X-VTU',
    description: 'Sell airtime, data, electricity and cable TV, and manage your wallet.',
    start_url: '/vendor/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#00b877',
    lang: 'en-NG',
    categories: ['finance', 'business'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Buy airtime', short_name: 'Airtime', url: '/vendor/airtime', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Buy data', short_name: 'Data', url: '/vendor/data', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Fund wallet', short_name: 'Add money', url: '/vendor/fund', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Transactions', short_name: 'History', url: '/vendor/transactions', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}