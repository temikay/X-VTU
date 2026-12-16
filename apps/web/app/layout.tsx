import type { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './style.css';
import './theme.css';
import './theme-blue.css';
import PwaRegister from './pwa/pwa-register';

export const metadata: Metadata = {
  title: 'X-VTU | Vendor Platform',
  description: 'Your Business. Your Customers. Your Network.',
  applicationName: 'X-VTU',
  appleWebApp: { capable: true, title: 'X-VTU', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  verification: {
    google: 'VZZ0bv99Jq3PKMevMpNfb4oyaLEVzCKs_681HESD8OY',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1537f2',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}