
import type { Metadata } from 'next';
import ServiceLandingPage from '../_components/service-landing-page';

export const metadata: Metadata = {
  title: 'Airtime Vending in Nigeria | Sell Airtime with X-VTU',
  description:
    'Start selling airtime in Nigeria with X-VTU. Manage customer airtime recharge requests, process transactions and track your vendor activity.',
  alternates: { canonical: 'https://x-vtu.vercel.app/services/airtime' },
};

export default function AirtimePage() {
  return (
    <ServiceLandingPage
      title="Airtime Vending Platform in Nigeria"
      introduction="Build your airtime vending business with X-VTU. Sell airtime recharge to customers across supported Nigerian mobile networks using your vendor account."
      benefits={[
        'Sell airtime across supported mobile networks.',
        'Manage customer recharge requests from one platform.',
        'Fund your vendor wallet securely.',
        'Track transaction statuses and payment records.',
      ]}
      howItWorks={[
        'Apply for an X-VTU vendor account.',
        'Wait for your application to be reviewed and approved.',
        'Complete membership activation and fund your vendor wallet.',
        'Submit airtime transactions for your customers.',
      ]}
    />
  );
}
