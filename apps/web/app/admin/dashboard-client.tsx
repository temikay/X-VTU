
'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type Application = {
  id: string;
  status: string;
  submittedAt: string;
  rejectionReason?: string | null;
  vendor: {
    businessName: string;
    slug: string;
    whatsappNumber?: string | null;
    user: {
      fullName: string;
      email: string;
      phone: string;
    };
  };
};

type MembershipSetting = {
  id: string;
  activationFeeKobo: number;
  currency: string;
  termsVersion: string;
  effectiveAt: string;
} | null;

type Vendor = {
  id: string;
  businessName: string;
  slug: string;
  whatsappNumber: string | null;
  businessDescription: string | null;
  createdAt: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    status: string;
    role: string;
    createdAt: string;
  };
  application: {
    id: string;
    status: string;
    submittedAt: string;
    reviewedAt: string | null;
    rejectionReason: string | null;
  } | null;
  membership: {
    status: string;
    activatedAt: string | null;
    suspendedAt: string | null;
    closedAt: string | null;
  } | null;
  wallet: {
    currency: string;
    availableBalanceKobo: number;
    status: string;
  } | null;
  _count: {
    customers: number;
    transactions: number;
  };
};

async function readResponse(response: Response): Promise<any> {
  const text = await response.text();

  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export default function AdminDashboard() {
  const router = useRouter();

  const [applications, setApplications] = useState<Application[]>([]);
  const [membership, setMembership] = useState<MembershipSetting>(null);
  const [vendors, setVendors] = useState<Vendor[]>([]);

  const [fee, setFee] = useState('');
  const [termsVersion, setTermsVersion] = useState('1.0');

  const [vendorSearch, setVendorSearch] = useState('');
  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeAction, setActiveAction] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showMembership, setShowMembership] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const [applicationResponse, membershipResponse, vendorsResponse] =
        await Promise.all([
          fetch('/api/admin/vendor-applications', {
            cache: 'no-store',
            credentials: 'include',
          }),
          fetch('/api/admin/membership/settings', {
            cache: 'no-store',
            credentials: 'include',
          }),
          fetch('/api/admin/vendors', {
            cache: 'no-store',
            credentials: 'include',
          }),
        ]);

      if (
        applicationResponse.status === 401 ||
        membershipResponse.status === 401 ||
        vendorsResponse.status === 401
      ) {
        router.replace('/admin/login');
        return;
      }

      const applicationData = await readResponse(applicationResponse);
      const membershipData = await readResponse(membershipResponse);
      const vendorsData = await readResponse(vendorsResponse);

      if (!applicationResponse.ok) {
        throw new Error(
          applicationData?.message ??
            'Unable to load vendor applications.',
        );
      }

      if (!vendorsResponse.ok) {
        throw new Error(
          vendorsData?.message ?? 'Unable to load vendor directory.',
        );
      }

      setApplications(
        Array.isArray(applicationData) ? applicationData : [],
      );

      setVendors(Array.isArray(vendorsData) ? vendorsData : []);

      if (membershipResponse.ok) {
        setMembership(membershipData);

        if (membershipData) {
          setFee(String(membershipData.activationFeeKobo / 100));
          setTermsVersion(membershipData.termsVersion);
        }

        setShowMembership(true);
      } else if (membershipResponse.status === 403) {
        setShowMembership(false);
        setMembership(null);
      } else {
        throw new Error(
          membershipData?.message ??
            'Unable to load membership settings.',
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred.',
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const filteredVendors = vendors.filter((vendor) => {
    const search = vendorSearch.trim().toLowerCase();

    if (!search) return true;

    return (
      vendor.businessName.toLowerCase().includes(search) ||
      vendor.slug.toLowerCase().includes(search) ||
      vendor.user.fullName.toLowerCase().includes(search) ||
      vendor.user.email.toLowerCase().includes(search) ||
      vendor.user.phone.includes(search)
    );
  });

  const formatDate = (date: string | null) => {
    if (!date) return 'Not available';

    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(date));
  };

  const formatMoney = (amountKobo: number, currency = 'NGN') => {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
    }).format(amountKobo / 100);
  };

  async function reviewApplication(
    id: string,
    decision: 'approve' | 'reject',
  ) {
    let reason = '';

    if (decision === 'reject') {
      reason =
        window.prompt(
          'Enter a reason for rejecting this application:',
        )?.trim() ?? '';

      if (!reason) {
        setNotice('Rejection cancelled. A reason is required.');
        return;
      }
    }

    const confirmed = window.confirm(
      decision === 'approve'
        ? 'Approve this vendor application?'
        : 'Reject this vendor application?',
    );

    if (!confirmed) return;

    setActiveAction(id);
    setError('');
    setNotice('');

    try {
      const response = await fetch(
        `/api/admin/vendor-applications/${encodeURIComponent(id)}/${decision}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          body:
            decision === 'reject'
              ? JSON.stringify({ reason })
              : undefined,
        },
      );

      const result = await readResponse(response);

      if (response.status === 401) {
        router.replace('/admin/login');
        return;
      }

      if (!response.ok) {
        throw new Error(
          result?.message ?? 'Application review failed.',
        );
      }

      setNotice(
        decision === 'approve'
          ? 'Vendor application approved successfully.'
          : 'Vendor application rejected successfully.',
      );

      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to complete the review.',
      );
    } finally {
      setActiveAction('');
    }
  }

  async function updateMembership(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSaving(true);
    setError('');
    setNotice('');

    const amount = Number(fee);

    if (!Number.isSafeInteger(amount) || amount < 1) {
      setError('Enter a positive whole-number activation fee in naira.');
      setSaving(false);
      return;
    }

    try {
      const response = await fetch('/api/admin/membership/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          activationFeeNaira: amount,
          termsVersion,
        }),
      });

      const result = await readResponse(response);

      if (response.status === 401) {
        router.replace('/admin/login');
        return;
      }

      if (!response.ok) {
        throw new Error(
          result?.message ?? 'Unable to update membership settings.',
        );
      }

      setNotice('Membership settings updated successfully.');
      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update membership settings.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'include',
    });

    router.replace('/admin/login');
    router.refresh();
  }

  return (
    <main className="admin-layout">
      <aside className="admin-sidebar">
        <div className="brand admin-brand">
          X<span>-VTU</span>
        </div>

        <p className="sidebar-label">WORKSPACE</p>

        <a href="/admin" className="sidebar-link active">
          <span>▦</span> Overview
        </a>

        <a href="#vendors" className="sidebar-link">
          <span>♙</span> All vendors
        </a>

        <a href="#applications" className="sidebar-link">
          <span>♧</span> Vendor applications
        </a>

        {showMembership && (
          <a href="#membership" className="sidebar-link">
            <span>₦</span> Membership settings
          </a>
        )}

        <div className="sidebar-bottom">
          <div className="sidebar-account">
            <strong>Administrator</strong>
            <span>X-VTU Platform</span>
          </div>

          <button className="sidebar-logout" onClick={logout}>
            <span className='sign_out'>Sign out</span> 📴
          </button>
        </div>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar">
          <div>
            <p className="step">ADMINISTRATION</p>
            <h1>Dashboard overview</h1>
          </div>

          <button
            className="secondary-button"
            onClick={loadDashboard}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh data'}
          </button>
        </header>

        <div className="admin-content">
          {error && (
            <div className="admin-alert admin-alert-error" role="alert">
              {error}
            </div>
          )}

          {notice && (
            <div className="admin-alert admin-alert-success" role="status">
              {notice}
            </div>
          )}

          {/* OVERVIEW STATISTICS */}
          <section className="admin-stat-grid">
            <article className="admin-stat-card">
              <span>Total vendors</span>
              <strong>{loading ? '—' : vendors.length}</strong>
              <small>Registered vendor accounts</small>
            </article>

            <article className="admin-stat-card">
              <span>Pending applications</span>
              <strong>{loading ? '—' : applications.length}</strong>
              <small>Awaiting administrator review</small>
            </article>

            <article className="admin-stat-card">
              <span>Active vendor accounts</span>
              <strong>
                {loading
                  ? '—'
                  : vendors.filter((v) => v.user.status === 'ACTIVE').length}
              </strong>
              <small>Accounts currently active</small>
            </article>

            <article className="admin-stat-card">
              <span>Membership activation fee</span>
              <strong>
                {membership
                  ? formatMoney(membership.activationFeeKobo)
                  : showMembership
                    ? 'Not set'
                    : 'Restricted'}
              </strong>
              <small>One-time vendor activation</small>
            </article>
          </section>

          {/* ALL VENDORS */}
          <section className="admin-section" id="vendors">
            <div className="section-heading">
              <div>
                <h2>All vendors</h2>
                <p>
                  View and monitor every registered vendor on the X-VTU
                  platform.
                </p>
              </div>

              <span className="count-pill">
                {vendors.length} total
              </span>
            </div>

            <div className="field">
              <span>Search vendors</span>
              <input
                type="search"
                placeholder="Search business, name, email, phone or slug..."
                value={vendorSearch}
                onChange={(event) => setVendorSearch(event.target.value)}
              />
            </div>

            {loading ? (
              <div className="admin-empty">Loading vendor directory...</div>
            ) : filteredVendors.length === 0 ? (
              <div className="admin-empty">
                <strong>No vendors found</strong>
                <p>
                  {vendors.length === 0
                    ? 'Registered vendors will appear here.'
                    : 'Try a different search term.'}
                </p>
              </div>
            ) : (
              <div className="vendor-table-wrap">
  	<table className="vendor-table">
                  <thead>
                    <tr>
                      <th className="p-3">Business</th>
                      <th className="p-3">Vendor</th>
                      <th className="p-3">Account</th>
                      <th className="p-3">Application</th>
                      <th className="p-3">Membership</th>
                      <th className="p-3">Wallet</th>
                      <th className="p-3">Customers</th>
                      <th className="p-3">Transactions</th>
                      <th className="p-3">Action</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredVendors.map((vendor) => (
                      <tr key={vendor.id}>
                        <td className="p-3">
                          <strong>{vendor.businessName}</strong>
                          <br />
                          <small>{vendor.slug}</small>
                        </td>

                        <td className="p-3">
                          {vendor.user.fullName}
                          <br />
                          <small>{vendor.user.email}</small>
                        </td>

                        <td className="p-3">
                          {vendor.user.status}
                        </td>

                        <td className="p-3">
                          {vendor.application?.status ?? 'Not submitted'}
                        </td>

                        <td className="p-3">
                          {vendor.membership?.status ?? 'Not configured'}
                        </td>

                        <td className="p-3">
                          {vendor.wallet
                            ? formatMoney(
                                vendor.wallet.availableBalanceKobo,
                                vendor.wallet.currency,
                              )
                            : 'No wallet'}
                        </td>

                        <td className="p-3">
                          {vendor._count.customers}
                        </td>

                        <td className="p-3">
                          {vendor._count.transactions}
                        </td>

                        <td className="p-3">
                          <button
                            type="button"
                            className="secondary-button"
                            onClick={() => setSelectedVendor(vendor)}
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* SELECTED VENDOR DETAILS */}
            {selectedVendor && (
              <div className="application-card mt-6">
                <div className="section-heading">
                  <div>
                    <h2>{selectedVendor.businessName}</h2>
                    <p>Vendor profile and account information</p>
                  </div>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setSelectedVendor(null)}
                  >
                    Close details
                  </button>
                </div>

                <div className="application-details">
                  <div>
                    <span>Business name</span>
                    <strong>{selectedVendor.businessName}</strong>
                  </div>

                  <div>
                    <span>Business slug</span>
                    <strong>{selectedVendor.slug}</strong>
                  </div>

                  <div>
                    <span>Vendor name</span>
                    <strong>{selectedVendor.user.fullName}</strong>
                  </div>

                  <div>
                    <span>Email</span>
                    <strong>{selectedVendor.user.email}</strong>
                  </div>

                  <div>
                    <span>Phone</span>
                    <strong>{selectedVendor.user.phone}</strong>
                  </div>

                  <div>
                    <span>WhatsApp</span>
                    <strong>
                      {selectedVendor.whatsappNumber || 'Not provided'}
                    </strong>
                  </div>

                  <div>
                    <span>Account status</span>
                    <strong>{selectedVendor.user.status}</strong>
                  </div>

                  <div>
                    <span>Application status</span>
                    <strong>
                      {selectedVendor.application?.status ?? 'Not submitted'}
                    </strong>
                  </div>

                  <div>
                    <span>Membership status</span>
                    <strong>
                      {selectedVendor.membership?.status ?? 'Not configured'}
                    </strong>
                  </div>

                  <div>
                    <span>Membership activated</span>
                    <strong>
                      {formatDate(selectedVendor.membership?.activatedAt ?? null)}
                    </strong>
                  </div>

                  <div>
                    <span>Wallet balance</span>
                    <strong>
                      {selectedVendor.wallet
                        ? formatMoney(
                            selectedVendor.wallet.availableBalanceKobo,
                            selectedVendor.wallet.currency,
                          )
                        : 'No wallet'}
                    </strong>
                  </div>

                  <div>
                    <span>Wallet status</span>
                    <strong>
                      {selectedVendor.wallet?.status ?? 'Not available'}
                    </strong>
                  </div>

                  <div>
                    <span>Customers</span>
                    <strong>{selectedVendor._count.customers}</strong>
                  </div>

                  <div>
                    <span>Transactions</span>
                    <strong>{selectedVendor._count.transactions}</strong>
                  </div>

                  <div>
                    <span>Registered</span>
                    <strong>{formatDate(selectedVendor.createdAt)}</strong>
                  </div>

                  <div>
                    <span>Application submitted</span>
                    <strong>
                      {formatDate(
                        selectedVendor.application?.submittedAt ?? null,
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>Application reviewed</span>
                    <strong>
                      {formatDate(
                        selectedVendor.application?.reviewedAt ?? null,
                      )}
                    </strong>
                  </div>
                </div>

                {selectedVendor.businessDescription && (
                  <div className="mt-4">
                    <strong>Business description</strong>
                    <p>{selectedVendor.businessDescription}</p>
                  </div>
                )}

                {selectedVendor.application?.rejectionReason && (
                  <div className="mt-4">
                    <strong>Application rejection reason</strong>
                    <p>{selectedVendor.application.rejectionReason}</p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* VENDOR APPLICATIONS */}
          <section className="admin-section" id="applications">
            <div className="section-heading">
              <div>
                <h2>Vendor applications</h2>
                <p>
                  Review and manage submitted vendor applications.
                </p>
              </div>

              <span className="count-pill">
                {applications.length} pending
              </span>
            </div>

            {loading ? (
              <div className="admin-empty">Loading applications...</div>
            ) : applications.length === 0 ? (
              <div className="admin-empty">
                <strong>No pending applications</strong>
                <p>New vendor applications will appear here.</p>
              </div>
            ) : (
              <div className="application-list">
                {applications.map((application) => (
                  <article
                    className="application-card"
                    key={application.id}
                  >
                    <div className="application-card-top">
                      <div>
                        <h3>{application.vendor.businessName}</h3>
                        <p>{application.vendor.slug}</p>
                      </div>

                      <span className="application-status">
                        Pending review
                      </span>
                    </div>

                    <div className="application-details">
                      <div>
                        <span>Applicant</span>
                        <strong>{application.vendor.user.fullName}</strong>
                      </div>

                      <div>
                        <span>Email</span>
                        <strong>{application.vendor.user.email}</strong>
                      </div>

                      <div>
                        <span>Phone</span>
                        <strong>{application.vendor.user.phone}</strong>
                      </div>

                      <div>
                        <span>WhatsApp</span>
                        <strong>
                          {application.vendor.whatsappNumber || 'Not provided'}
                        </strong>
                      </div>

                      <div>
                        <span>Submitted</span>
                        <strong>{formatDate(application.submittedAt)}</strong>
                      </div>
                    </div>

                    <div className="application-actions">
                      <button
                        className="approve-button"
                        disabled={activeAction !== ''}
                        onClick={() =>
                          reviewApplication(application.id, 'approve')
                        }
                      >
                        {activeAction === application.id
                          ? 'Processing...'
                          : 'Approve application'}
                      </button>

                      <button
                        className="reject-button"
                        disabled={activeAction !== ''}
                        onClick={() =>
                          reviewApplication(application.id, 'reject')
                        }
                      >
                        Reject
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* MEMBERSHIP SETTINGS */}
          {showMembership && (
            <section className="admin-section" id="membership">
              <div className="section-heading">
                <div>
                  <h2>Membership settings</h2>
                  <p>
                    Configure the one-time activation fee charged to
                    approved vendors.
                  </p>
                </div>
              </div>

              <form
                className="membership-form"
                onSubmit={updateMembership}
              >
                <label className="field">
                  <span>Activation fee (NGN)</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={fee}
                    onChange={(event) => setFee(event.target.value)}
                    placeholder="e.g. 5000"
                    required
                  />
                </label>

                <label className="field">
                  <span>Terms version</span>
                  <input
                    value={termsVersion}
                    onChange={(event) => setTermsVersion(event.target.value)}
                    required
                  />
                </label>

                <button className="button" disabled={saving}>
                  {saving ? 'Saving...' : 'Save membership settings'}
                </button>
              </form>

              <p className="membership-note">
                Saving creates a new active settings record and deactivates
                the previous one. Existing historical records are preserved.
              </p>
            </section>
          )}
        </div>
      </section>
    </main>
  );
}
