'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';

export default function ForgotVendorPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage('');

    try {
      const response = await fetch('/api/vendor-auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const result = await response.json();

      setMessage(
        result.message ??
          'If an eligible account exists, a reset link will be sent.',
      );
    } catch {
      setMessage('Unable to connect to the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="shell">
      <section className="panel">
        <div className="brand">X-VTU</div>
        <p className="muted">Vendor password recovery</p>
        <h1>Forgot your password?</h1>
        <p className="muted">
          Enter the email address associated with your vendor account.
        </p>

        <form onSubmit={handleSubmit}>
          <label className="field">
            Email address
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </label>

          {message && <div className="notice" role="status">{message}</div>}

          <button className="button" type="submit" disabled={loading}>
            {loading ? 'Sending...' : 'Send reset link'}
          </button>
        </form>

        <p className="muted">
          <Link href="/vendor/login">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}