
'use client';

import { FormEvent, useState } from 'react';

export default function RegisterForm() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setMessage('');

    const data = Object.fromEntries(
      new FormData(form).entries()
    );

    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      const body = await res.json();

      if (!res.ok) {
        throw new Error(body.message ?? 'Unable to submit application');
      }

      setMessage(
        `Application submitted. Your reference is ${body.application?.id ?? 'pending'}. Please wait for administrator review.`
      );

      form.reset();
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <section className="panel">
        <div className="brand">
          X<span>-VTU</span>
        </div>

        <p className="step">Vendor registration · Step 1 of 3</p>

        <h1>Create your vendor account</h1>

        <p className="muted">
          Submit your details for review. You will only be asked to pay
          the one-time activation fee after your application is approved.
        </p>

        <form onSubmit={submit}>
          <label className="field">
            <span>Full name</span>
            <input name="fullName" required minLength={2} autoComplete="name" />
          </label>

          <label className="field">
            <span>Business name</span>
            <input name="businessName" required minLength={2} />
          </label>

          <label className="field">
            <span>Email address</span>
            <input name="email" type="email" required autoComplete="email" />
          </label>

          <label className="field">
            <span>Phone number</span>
            <input name="phone" required autoComplete="tel" />
          </label>

          <label className="field">
            <span>WhatsApp number (optional)</span>
            <input name="whatsappNumber" />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              name="password"
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
            />
          </label>

          <div className="notice">
            Application approval comes first. Membership activation is a
            separate one-time payment. Your vendor wallet must also be
            funded separately before you can process VTU transactions.
          </div>

          <button className="button" disabled={busy}>
            {busy ? 'Submitting…' : 'Submit application'}
          </button>
        </form>

        {message && (
          <p role="status" className="notice" style={{ marginTop: 18 }}>
            {message}
          </p>
        )}
      </section>
    </main>
  );
}
