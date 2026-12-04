import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import TransactionsClient from '../_components/transactions-client';

export const dynamic = 'force-dynamic';

export default async function Page() {
  if (!(await cookies()).get('x_vtu_vendor_session')?.value) redirect('/vendor/login');
  return <TransactionsClient />;
}