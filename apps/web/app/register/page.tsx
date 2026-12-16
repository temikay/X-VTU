
import type { Metadata } from 'next';
import RegisterForm from './register-form';

export const metadata: Metadata = {
  title: 'Become a VTU Vendor in Nigeria',
  description:
    'Register as an X-VTU vendor. Apply to access data subscriptions, airtime recharge, electricity payments and cable TV services.',
  alternates: {
    canonical: '/register',
  },
  openGraph: {
    title: 'Become an X-VTU Vendor',
    description:
      'Apply to become an X-VTU vendor and grow your digital business.',
    url: '/register',
    type: 'website',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RegisterPage() {
  return <RegisterForm />;
}
