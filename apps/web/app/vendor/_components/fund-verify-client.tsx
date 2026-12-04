'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import VendorShell from './vendor-shell';
import Icon from './icons';
import { naira, readError, refreshBalance } from './vtu-utils';

type State =
  | { kind: 'checking' }
  | { kind: 'success'; amount: number }
  | { kind: 'failed' }
  | { kind: 'pending' }
  | { kind: 'error'; message: string };

export default function FundVerifyClient() {
  const router = useRouter();
  const params = useSearchParams();
  const reference = params.get('reference') ?? params.get('trxref') ?? '';
  const [state, setState] = useState<State>({ kind: 'checking' });
  const attempts = useRef(0);

  const verify = useCallback(async () => {
    if (!reference) return setState({ kind: 'error', message: 'This payment link is missing its reference.' });
    setState({ kind: 'checking' });
    try {
      const r = await fetch('/api/vtu/wallet-funding/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference }),
      });
      if (r.status === 401) return router.replace('/vendor/login');
      if (!r.ok) return setState({ kind: 'error', message: await readError(r) });
      const result = await r.json();
      if (result.successful) {
        refreshBalance();
        setState({ kind: 'success', amount: result.amountNaira ?? 0 });
      } else if (result.status === 'FAILED') {
        setState({ kind: 'failed' });
      } else {
        setState({ kind: 'pending' });
      }
    } catch {
      setState({ kind: 'error', message: 'We could not reach the server. Check your connection and try again.' });
    }
  }, [reference, router]);

  useEffect(() => {
    verify();
  }, [verify]);

  // Bank transfers can take a moment to confirm: re-check a few times automatically.
  useEffect(() => {
    if (state.kind !== 'pending' || attempts.current >= 6) return;
    const t = setTimeout(() => {
      attempts.current += 1;
      verify();
    }, 5000);
    return () => clearTimeout(t);
  }, [state, verify]);

  return (
    <VendorShell title="Payment status">
      <section className="xv-panel pad xv-center">
        {state.kind === 'checking' && (<><div className="xv-spinner" /><h2>Confirming your payment…</h2><p>Please don&apos;t close this page.</p></>)}

        {state.kind === 'success' && (
          <>
            <div className="xv-bigicon success"><Icon name="check" size={36} /></div>
            <h2>Wallet funded</h2>
            <p>{state.amount ? `${naira(state.amount)} has been added to your wallet.` : 'Your wallet has been credited.'}</p>
            <Link href="/vendor/dashboard" className="xv-btn primary block">Back to dashboard</Link>
          </>
        )}

        {state.kind === 'pending' && (
          <>
            <div className="xv-bigicon pending"><Icon name="clock" size={36} /></div>
            <h2>Waiting for confirmation</h2>
            <p>Your payment hasn&apos;t been confirmed yet. We&apos;ll keep checking. If you paid, your wallet is credited as soon as it clears.</p>
            <button className="xv-btn primary block" onClick={verify}>Check again</button>
          </>
        )}

        {state.kind === 'failed' && (
          <>
            <div className="xv-bigicon failed"><Icon name="cross" size={36} /></div>
            <h2>Payment not completed</h2>
            <p>You were not charged. You can try again.</p>
            <Link href="/vendor/fund" className="xv-btn primary block">Try again</Link>
          </>
        )}

        {state.kind === 'error' && (
          <>
            <div className="xv-bigicon failed"><Icon name="cross" size={36} /></div>
            <h2>We couldn&apos;t confirm it</h2>
            <p>{state.message}</p>
            <button className="xv-btn primary block" onClick={verify}>Try again</button>
          </>
        )}
      </section>
    </VendorShell>
  );
}