# X-VTU

Development scaffold for a multi-vendor Nigerian VTU platform.

## Stack
- Web: Next.js + TypeScript
- API: NestJS + TypeScript
- Database: PostgreSQL + Prisma
- Financial amounts: integer kobo

## Current scaffold includes
- Initial monorepo structure.
- Prisma models for users, vendor applications, one-time membership, payments, refunds, wallets, ledger and audit logs.
- Vendor application registration endpoint.
- Admin application review and activation-fee configuration service.
- Public landing page and vendor registration page.
- Product and financial architecture documents.

## Not production-ready yet
Authentication/session management, authorization guards, email verification, payment gateway SDK integration, signed webhook verification, complete refund execution, ledger posting/balance enforcement, wallet funding, VTU aggregator integration, rate limiting, monitoring and automated tests still need implementation. Admin routes are intentionally scaffold-only and MUST NOT be exposed publicly until authentication and role guards are added.

## Setup
1. Install Node.js 20+ and PostgreSQL.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and secrets.
3. Install workspace dependencies with `npm install`.
4. Generate Prisma client: `npm run db:generate`.
5. Create/apply initial migration: `npm run db:migrate`.
6. Start API and web in separate terminals: `npm run dev:api` and `npm run dev:web`.

The web registration page expects the API at `http://localhost:4000/api` by default. Set `NEXT_PUBLIC_API_URL` for another API origin.

## Important implementation notes
- Configure an activation fee in the admin service before offering payment initiation.
- Do not add a membership expiry date; one-time membership has no automatic expiry.
- Do not activate a vendor based on client-side payment redirects.
- Add authentication and ADMIN role guards before enabling admin endpoints.
