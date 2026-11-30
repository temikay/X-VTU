import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import VendorDashboard from './dashboard-client';

export const dynamic = 'force-dynamic';

export default async function VendorDashboardPage() {
  const cookieStore = await cookies();

  if (!cookieStore.get('x_vtu_vendor_session')?.value) {
    redirect('/vendor/login');
  }

  return <VendorDashboard />;
}
