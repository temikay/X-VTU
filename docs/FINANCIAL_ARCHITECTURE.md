# X-VTU Financial Architecture

## Separate financial domains
1. Membership revenue: one-time activation fee paid to X-VTU.
2. Vendor wallet liability: prefunded purchasing value owed to the vendor until consumed.
3. Provider liquidity: X-VTU funds held with the VTU aggregator.

Membership payments must never credit vendor wallet balances. Wallet deposits must never be counted as platform revenue. Customer retail payments are collected by vendors outside X-VTU in the MVP.

## Membership fee configuration
Store fee in integer kobo. Create a new effective configuration when the fee changes; do not mutate historical payments. Snapshot `amountKobo`, currency, provider and terms version on each payment.

## Ledger
Use immutable `LedgerTransaction` and `LedgerEntry` records. Every journal transaction must balance total debits and credits. Account balances should be derived/reconciled from the ledger; a cached wallet balance is only a performance optimisation. Enforce the balancing invariant in a database transaction/service layer before posting.

## Refunds
A refund is a separate transaction linked to the original membership payment. Require reason, reviewer, decision, amount, destination/reference and status. Do not delete or rewrite the original payment. Partial refunds should be explicitly supported or disallowed by policy; the initial schema supports an amount field.

## Payment security
- Verify gateway signatures server-side.
- Verify payment amount, currency, reference, merchant account and successful final status.
- Process provider event IDs idempotently.
- Never trust browser redirect/query parameters as proof of payment.
- Activate membership only after trusted server-side verification.
- Store minimal provider payloads and protect secrets.
