'use client';

import { useEffect, useState } from 'react';

type ActivationDetails = {
  businessName?: string;
  activationFeeKobo?: number;
  amountKobo?: number;
  currency?: string;
  membershipStatus?: string;
};

export default function MembershipClient() {
  const [details, setDetails] = useState<ActivationDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadDetails() {
      try {
        const response = await fetch('/api/vendor/membership/status', {
          cache: 'no-store',
        });
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || 'Unable to load membership details.');
        }

        setDetails(result);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to load membership details.',
        );
      } finally {
        setLoading(false);
      }
    }

    loadDetails();
  }, []);

  async function startPayment() {
    setPaying(true);
    setError('');

    try {
      const response = await fetch('/api/vendor/membership/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Unable to initialize payment.');
      }

      if (!result.authorizationUrl) {
        throw new Error('Paystack did not return a checkout URL.');
      }

      window.location.assign(result.authorizationUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start payment.',
      );
      setPaying(false);
    }
  }

  const feeKobo =
    details?.activationFeeKobo ?? details?.amountKobo;

  const formattedFee =
    typeof feeKobo === 'number'
      ? new Intl.NumberFormat('en-NG', {
          style: 'currency',
          currency: details?.currency || 'NGN',
        }).format(feeKobo / 100)
      : 'Loading...';

  if (loading) {
    return <main className="shell"><section className="panel">Loading membership details...</section></main>;
  }

  return (
    <main className="shell">
      <section className="panel">
        <p className="muted">VENDOR MEMBERSHIP</p>
        <h1>Activate your X-VTU account</h1>
        <p>
          Your vendor application has been approved. Complete your one-time
          membership activation payment to unlock your vendor dashboard.
        </p>

        {details?.businessName && (
          <p><strong>Business:</strong> {details.businessName}</p>
        )}

        <div className="panel">
          <p className="muted">Membership activation fee</p>
          <h2>{formattedFee}</h2>
          <p className="muted">One-time payment</p>
        </div>

        {error && <p className="notice">{error}</p>}

        <button
          className="button"
          type="button"
          onClick={startPayment}
          disabled={paying || typeof feeKobo !== 'number'}
        >
          {paying ? 'Connecting to Paystack...' : 'Pay now'}
        </button>

        <p className="muted">
          Payments are processed securely by Paystack. Your account will only
          be activated after X-VTU verifies the payment.
        </p>
      </section>
    </main>
  );
}