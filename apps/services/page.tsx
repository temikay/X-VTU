
import type { Metadata } from 'next';

const BASE_URL = 'https://x-vtu.vercel.app';

export const metadata: Metadata = {
  title: 'VTU Services in Nigeria | Airtime, Data, Electricity & Cable TV',
  description:
    'Explore X-VTU services for Nigerian vendors. Sell airtime and data, process electricity payments, renew cable TV subscriptions and manage your VTU business.',
  alternates: {
    canonical: `${BASE_URL}/services`,
  },
  openGraph: {
    type: 'website',
    locale: 'en_NG',
    siteName: 'X-VTU',
    url: `${BASE_URL}/services`,
    title: 'X-VTU Services | VTU Solutions for Nigerian Vendors',
    description:
      'Access airtime, data, electricity and cable TV vending services through the X-VTU vendor platform.',
  },
};

const SERVICES = [
  {
    title: 'Airtime vending',
    description:
      'Sell airtime recharge across supported Nigerian mobile networks. Process customer requests through your X-VTU vendor account.',
  },
  {
    title: 'Mobile data subscriptions',
    description:
      'Offer data bundles to customers across supported networks and manage your data transactions from one platform.',
  },
  {
    title: 'Electricity bill payments',
    description:
      'Help customers pay electricity bills through supported distribution companies and track their transactions.',
  },
  {
    title: 'Cable TV subscriptions',
    description:
      'Help customers renew supported DStv, GOtv and StarTimes subscriptions through your vendor account.',
  },
];

export default function ServicesPage() {
  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: '48px 24px' }}>
      <header>
        <a href="/" aria-label="X-VTU homepage">
          ← X-VTU Home
        </a>

        <h1>VTU Services for Vendors in Nigeria</h1>

        <p>
          X-VTU provides a central platform for independent vendors to offer
          airtime recharge, mobile data subscriptions, electricity bill
          payments and cable TV renewals to their customers.
        </p>
      </header>

      <section aria-label="Available X-VTU services">
        {SERVICES.map((service) => (
          <article key={service.title} style={{ marginTop: 32 }}>
            <h2>{service.title}</h2>
            <p>{service.description}</p>
          </article>
        ))}
      </section>

      <section style={{ marginTop: 48 }}>
        <h2>Start your VTU business with X-VTU</h2>
        <p>
          Apply to become an X-VTU vendor, complete the registration and
          approval process, activate your membership and fund your vendor
          wallet to begin processing transactions.
        </p>

        <a href="/register">Apply to become an X-VTU vendor →</a>
      </section>

      <footer style={{ marginTop: 64 }}>
        <p>
          © {new Date().getFullYear()} X-VTU. All rights reserved.
        </p>
        <a href="/">Home</a>
        {' · '}
        <a href="/register">Vendor Registration</a>
      </footer>
    </main>
  );
}
