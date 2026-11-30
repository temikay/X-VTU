import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import MembershipClient from './membership-client';

export default async function VendorMembershipPage() {
  const token = (await cookies()).get(
    'x_vtu_membership_session',
  )?.value;

  if (!token) {
    redirect('/vendor/login');
  }

  return <MembershipClient />;
}