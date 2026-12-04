import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import PurchaseClient from '../_components/purchase-client';

export const dynamic = 'force-dynamic';

export default async function Page() {
  if (!(await cookies()).get('x_vtu_vendor_session')?.value) redirect('/vendor/login');
  return <PurchaseClient mode="airtime" />;
}