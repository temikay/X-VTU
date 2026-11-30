
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AdminDashboard from './dashboard-client';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const cookieStore = await cookies();
  const session = cookieStore.get('x_vtu_admin_session');

  if (!session?.value) {
    redirect('/admin/login');
  }

  return <AdminDashboard />;
}
