
import type { Metadata } from 'next';
import Icon from './vendor/_components/icons';
import InstallBanner from './pwa/install-banner';

const BASE_URL = 'https://x-vtu.vercel.app';

export const metadata: Metadata = {
  title: 'VTU Platform in Nigeria | Airtime, Data & Bill Payments',
  description:
    'Start and grow your VTU business with X-VTU. Sell airtime and data, pay electricity bills, renew cable TV subscriptions and manage your vendor wallet in one platform.',
  alternates: {
    canonical: BASE_URL,
  },
  openGraph: {
    type: 'website',
    locale: 'en_NG',
    siteName: 'X-VTU',
    url: BASE_URL,
    title: 'X-VTU | Start and Grow Your VTU Business in Nigeria',
    description:
      'Join X-VTU to manage airtime, data, electricity and cable TV transactions through one vendor platform.',
  },
  twitter: {
    card: 'summary',
    title: 'X-VTU | VTU Vendor Platform in Nigeria',
    description:
      'Grow your VTU business with airtime, data, electricity and cable TV services on X-VTU.',
  },
};

const FEATURES = [
  {
    icon: 'airtime',
    tone: 'sky',
    title: 'Airtime & data sales',
    text: 'Sell airtime and data bundles across major Nigerian mobile networks.',
  },
  {
    icon: 'zap',
    tone: 'gold',
    title: 'Electricity & cable TV',
    text: 'Process electricity bill payments and renew cable TV subscriptions for your customers.',
  },
  {
    icon: 'fund',
    tone: 'mint',
    title: 'Secure wallet funding',
    text: 'Fund your vendor wallet securely with Paystack and monitor your available balance.',
  },
  {
    icon: 'history',
    tone: 'violet',
    title: 'Transaction records',
    text: 'Track your transactions and view purchase statuses, with failed purchases handled through wallet reversals.',
  },
] as const;

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'X-VTU',
  url: BASE_URL,
  logo: `${BASE_URL}/icons/icon-192.png`,
  description:
    'X-VTU is a Nigerian VTU vendor platform for airtime, data, electricity and cable TV transactions.',
};

export default function Home() {
  return (
    <main className="lp">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
        }}
      />

      <section className="lp-hero">
        <div className="lp-inner">
          <div className="lp-brand">
            <img src="/icons/icon-192.png" alt="X-VTU logo" />
            X-VTU<span>.</span>
          </div>

          <p className="lp-tag">
            Your Business. Your Customers. Your Network.
          </p>

          <h1>Start and grow your VTU business in Nigeria with X-VTU.</h1>

          <p className="lp-sub">
            X-VTU is a vendor platform that helps you sell airtime and data,
            process electricity bill payments, renew cable TV subscriptions,
            fund your wallet and manage your VTU business from one place.
          </p>

          <div className="lp-cta">
            <a href="/register" className="lp-btn solid">
              Apply to become a vendor
            </a>
            <a href="/vendor/login" className="lp-btn ghost">
              Vendor sign in
            </a>
          </div>
        </div>
      </section>

      <section className="lp-features" aria-label="X-VTU vendor platform features">
        {FEATURES.map((f) => (
          <div className="lp-card" key={f.title}>
            <span className={`lp-ico ${f.tone}`}>
              <Icon name={f.icon} size={22} />
            </span>
            <div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
          </div>
        ))}
      </section>

      <div className="lp-install">
        <InstallBanner />
      </div>

      <footer className="lp-foot">
        © {new Date().getFullYear()} X-VTU. All rights reserved.
      </footer>
    </main>
  );
}
