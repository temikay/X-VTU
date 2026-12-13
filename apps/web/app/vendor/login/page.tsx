'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '../_components/icons';

export default function VendorLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [messageType, setMessageType] = useState<'error' | 'info'>('error');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setMessage('');

    try {
      const response = await fetch('/api/vendor/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const result = await response.json();

      if (!response.ok) {
        setMessageType('error');
        setMessage(result.message ?? 'Login failed. Please try again.');
        return;
      }

if (result.activationRequired) {
  router.push('/vendor/membership');
  return;
}

      if (!result.authenticated) {
        setMessageType('info');
        setMessage(result.message ?? 'Your account is not yet ready for access.');
        return;
      }

      router.push('/vendor/dashboard');
      router.refresh();
    } catch {
      setMessageType('error');
      setMessage('Unable to connect to the server. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="shell">
      <section className="panel">
        <div className="brand">X-VTU</div>
        <p className="muted">Vendor portal</p>

        <h1>Welcome back</h1>
        <p className="muted">
          Sign in to manage your VTU business.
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

          <label className="field">
            Password
            <span className="pw-wrap">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              className="pw-toggle"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              <Icon name={showPassword ? 'eye-off' : 'eye'} size={20} />
            </button>
            </span>
          </label>

          {message && (
            <div className="notice" role="alert" data-type={messageType}>
              {message}
            </div>
          )}

          <button className="button" type="submit" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="muted"><a href="/vendor/forgot-password">Forgot your password?</a></p>
        <p className="muted">
          Don&apos;t have a vendor account?{' '}
          <a href="/register">Apply here</a>
        </p>
      </section>
    </main>
  );
}
