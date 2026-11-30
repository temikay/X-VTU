# Implementation status — first scaffold

## Included
- Workspace layout for web, API, database and docs.
- Prisma schema for vendor identity/application, membership settings, membership payments/refunds, wallets, ledger entries, payment webhook idempotency and audit logs.
- Public vendor registration API with Argon2id password hashing.
- Vendor registration page connected to the API.
- Admin application review and membership-fee configuration service methods.
- Fail-closed admin guard placeholder: administrative HTTP routes return service unavailable until real authentication and role authorization are implemented.
- Product and financial architecture documents.

## Not yet implemented
- Login, session lifecycle, email verification and password reset.
- Real ADMIN/SUPER_ADMIN authentication and authorization.
- Payment initialization, gateway SDK integration, signature verification and verified webhook processing.
- Atomic membership activation transaction after verified payment.
- Refund execution through payment provider.
- Ledger posting rules, balanced-entry enforcement and wallet funding.
- VTU provider adapter, purchase state machine, idempotency/reconciliation worker.
- Automated unit, integration and end-to-end tests.

## Before deployment
Do not deploy this scaffold as a live financial platform. Complete the missing controls, configure a real payment provider, add rate limiting and monitoring, run migrations and security tests, and obtain legal/accounting review of the membership and refund terms.
