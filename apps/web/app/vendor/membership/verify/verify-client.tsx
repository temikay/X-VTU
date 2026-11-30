'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

export default function MembershipVerifyClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [message, setMessage] = useState('Verifying your payment...');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const reference =
      searchParams.get('reference') || searchParams.get('trxref');

    if (!reference) {
      setMessage('No payment reference was provided.');
      setFailed(true);
      return;
    }

    let cancelled = false;

    async function verify() {
      try {
        const response = await fetch('/api/vendor/membership/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference }),
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || 'Payment verification failed.');
        }

        if (
          result.successful !== true ||
          result.status === 'FAILED'
        ) {
          throw new Error(result.message || 'The payment was not successful.');
        }

        if (!cancelled) {
          setMessage(
            'Payment verified. Your membership is now active. Please sign in again to access your dashboard.',
          );

          window.setTimeout(() => {
            router.replace('/vendor/login');
          }, 3000);
        }
      } catch (err) {
        if (!cancelled) {
          setMessage(
            err instanceof Error
              ? err.message
              : 'Unable to verify payment.',
          );
          setFailed(true);
        }
      }
    }

    verify();

    return () => {
      cancelled = true;
    };
  }, [searchParams, router]);

  return (
    <main className="shell">
      <section className="panel">
        <h1>{failed ? 'Payment verification' : 'Membership activation'}</h1>
        <p>{message}</p>

        {failed && (
          <button
            className="button"
            type="button"
            onClick={() => router.replace('/vendor/membership')}
          >
            Return to membership
          </button>
        )}
      </section>
    </main>
  );
}