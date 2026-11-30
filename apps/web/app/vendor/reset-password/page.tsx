import { ResetVendorPasswordForm } from './reset-form';

type PageProps = {
  searchParams: Promise<{ token?: string }>;
};

export default async function ResetVendorPasswordPage({
  searchParams,
}: PageProps) {
  const { token } = await searchParams;

  return <ResetVendorPasswordForm token={token ?? ''} />;
}