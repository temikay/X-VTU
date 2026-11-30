'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';

export function ResetVendorPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setSuccess(false);

    if (!token) {
      setMessage('This password reset link is invalid or incomplete.');
      return;
    }

    if (password !== confirmPassword) {
      setMessage('The passwords do not match.');
      return;
    }

    if (password.length < 10) {
      setMessage('Your password must contain at least 10 characters.');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch('/api/vendor-auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });

      const result = await response.json();

      if (!response.ok) {
        setMessage(result.message ?? 'Unable to reset your password.');
        return;
      }

      setSuccess(true);
      setMessage(result.message ?? 'Your password has been reset.');
      setPassword('');
      setConfirmPassword('');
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
        <p className="muted">Vendor account security</p>
        <h1>Set a new password</h1>
        <p className="muted">
          Choose a strong password with at least 10 characters.
        </p>

        <form onSubmit={handleSubmit}>
          <label className="field">
            New password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={10}
              required
            />
          </label>

          <label className="field">
            Confirm new password
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              minLength={10}
              required
            />
          </label>

          {message && (
            <div className="notice" role="status">
              {message}
            </div>
          )}

          {!success && (
            <button className="button" type="submit" disabled={loading}>
              {loading ? 'Updating password...' : 'Reset password'}
            </button>
          )}
        </form>

        {success && (
          <p>
            <Link href="/vendor/login">Continue to sign in</Link>
          </p>
        )}

        {!success && (
          <p className="muted">
            <Link href="/vendor/login">Back to sign in</Link>
          </p>
        )}
      </section>
    </main>
  );
}