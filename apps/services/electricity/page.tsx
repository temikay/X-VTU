
import type { Metadata } from 'next';
import ServiceLandingPage from '../_components/service-landing-page';

export const metadata: Metadata = {
  title: 'Electricity Bill Payment in Nigeria | X-VTU',
  description:
    'Offer electricity bill payment services with X-VTU. Help customers pay supported Nigerian electricity distribution companies through your vendor account.',
  alternates: { canonical: 'https://x-vtu.vercel.app/services/electricity' },
};

export default function ElectricityPage() {
  return (
    <ServiceLandingPage
      title="Electricity Bill Payment Services in Nigeria"
      introduction="Expand your VTU business by helping customers pay electricity bills through supported Nigerian electricity distribution companies using X-VTU."
      benefits={[
        'Process electricity bill payments for customers.',
        'Access supported electricity distribution companies.',
        'Manage purchases through your vendor wallet.',
        'Keep track of transaction statuses and records.',
      ]}
      howItWorks={[
        'Register and obtain approval as an X-VTU vendor.',
        'Activate your membership and fund your vendor wallet.',
        'Select the supported electricity distribution company.',
        'Enter the required customer and meter details.',
        'Submit the payment and monitor the transaction status.',
      ]}
    />
  );
}
