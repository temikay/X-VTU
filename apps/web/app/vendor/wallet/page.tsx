import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import WalletClient from '../_components/wallet-client';

export const dynamic = 'force-dynamic';

export default async function Page() {
  if (!(await cookies()).get('x_vtu_vendor_session')?.value) redirect('/vendor/login');
  return <WalletClient />;
}