# X-VTU Product Requirements Document

## Product
X-VTU is a centralized multi-vendor Nigerian VTU platform. Independent vendors use X-VTU to purchase airtime and mobile data from an external VTU aggregator. Customers do not create accounts or place orders directly in the MVP; they contact vendors outside the platform.

## Commercial model
- Vendors control their retail prices within platform pricing constraints.
- Vendor wholesale purchases are funded by prefunded vendor wallets. No credit or overdrafts.
- Vendors collect customer payments independently.
- X-VTU may earn through the one-time vendor activation fee and configured transaction margins/fees.
- The membership fee and wallet funding are separate financial flows.

## Membership decisions (confirmed)
- One-time activation membership.
- Fee is configurable by platform administrators; no fixed default is assumed.
- No automatic expiry or recurring renewal.
- Refunds are handled case-by-case through an auditable review process.
- Admin approval is required before the activation fee becomes payable.
- Vendor access is enabled only after server-side payment verification.
- Existing members are not charged again when the activation fee changes.
- Membership can be suspended or closed under published platform rules.

## Vendor onboarding
1. Vendor submits registration details.
2. Application enters `PENDING_REVIEW`.
3. Administrator approves or rejects.
4. Approved vendor enters `AWAITING_PAYMENT`.
5. Vendor pays the currently configured activation fee.
6. Payment is verified by the backend/provider webhook.
7. Membership becomes `ACTIVE`; vendor account access is enabled.
8. Vendor separately funds the VTU wallet before transactions.

Application and membership statuses are separate. Application: `PENDING_REVIEW`, `APPROVED`, `REJECTED`. Membership: `NOT_REQUIRED`, `AWAITING_PAYMENT`, `PAYMENT_PENDING`, `ACTIVE`, `SUSPENDED`, `CLOSED`.

## Core modules
- Authentication, vendor applications and account management.
- Vendor dashboard, airtime and data purchases.
- Vendor wallet funding, immutable ledger and reconciliation.
- Vendor pricing, customers, transactions and reports.
- Admin vendor review, membership settings/payments/refunds.
- VTU provider integration, payment gateway integration, webhook and reconciliation.

## Transaction correctness
- Provider timeouts are not treated as confirmed failures; retain pending/reconciliation status.
- Use idempotency keys and provider references.
- Reserve/debit wallet funds atomically; reverse only after confirmed failure.
- Financial values are integer kobo; never use floating-point arithmetic.
- All financial journal entries are immutable and balanced.
