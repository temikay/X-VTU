import { Suspense } from 'react';
import FundVerifyClient from '../../_components/fund-verify-client';

export const dynamic = 'force-dynamic';

export default function Page() {
  return (
    <Suspense fallback={null}>
      <FundVerifyClient />
    </Suspense>
  );
}