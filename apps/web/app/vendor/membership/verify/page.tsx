import { Suspense } from 'react';
import MembershipVerifyClient from './verify-client';

export default function MembershipVerifyPage() {
  return (
    <Suspense
      fallback={
        <main className="shell">
          <section className="panel">
            <h1>Membership activation</h1>
            <p>Loading payment verification...</p>
          </section>
        </main>
      }
    >
      <MembershipVerifyClient />
    </Suspense>
  );
}