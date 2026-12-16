
import type { Metadata } from 'next';
import ServiceLandingPage from '../_components/service-landing-page';

export const metadata: Metadata = {
  title: 'Data Vending in Nigeria | Sell Data Bundles with X-VTU',
  description:
    'Become a data vendor with X-VTU. Sell mobile data bundles across supported Nigerian networks and manage your transactions from one platform.',
  alternates: { canonical: 'https://x-vtu.vercel.app/services/data' },
};

export default function DataPage() {
  return (
    <ServiceLandingPage
      title="Mobile Data Vending Platform in Nigeria"
      introduction="Start selling mobile data bundles with X-VTU. Serve customers who need data subscriptions across supported Nigerian networks through one vendor platform."
      benefits={[
        'Offer data bundles across supported networks.',
        'Manage customer data subscription requests.',
        'Monitor transaction statuses and records.',
        'Use your funded vendor wallet to process purchases.',
      ]}
      howItWorks={[
        'Register as an X-VTU vendor.',
        'Wait for administrator approval.',
        'Activate your membership and fund your wallet.',
        'Select the supported network and data plan for your customer.',
        'Submit the transaction and monitor its status.',
      ]}
    />
  );
}
