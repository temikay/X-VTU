
import type { Metadata } from 'next';
import ServiceLandingPage from '../_components/service-landing-page';

export const metadata: Metadata = {
  title: 'Cable TV Subscription Vending in Nigeria | X-VTU',
  description:
    'Sell DStv, GOtv and StarTimes subscriptions with X-VTU. Manage cable TV renewals and customer transactions through your VTU vendor account.',
  alternates: { canonical: 'https://x-vtu.vercel.app/services/cable-tv' },
};

export default function CableTvPage() {
  return (
    <ServiceLandingPage
      title="Cable TV Subscription Vending in Nigeria"
      introduction="Offer cable TV subscription renewals to your customers through X-VTU. Manage supported DStv, GOtv and StarTimes transactions from your vendor account."
      benefits={[
        'Process supported DStv subscription renewals.',
        'Offer GOtv and StarTimes subscription services.',
        'Manage customer subscription transactions.',
        'Track transaction statuses and wallet activity.',
      ]}
      howItWorks={[
        'Apply for an X-VTU vendor account.',
        'Complete the approval and membership activation process.',
        'Fund your vendor wallet.',
        'Select the cable TV provider and subscription package.',
        'Enter the customer details and submit the transaction.',
      ]}
    />
  );
}
