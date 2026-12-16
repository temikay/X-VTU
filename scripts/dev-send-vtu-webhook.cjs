// Resolve a SANDBOX transaction by sending a correctly SIGNED test event to an X-VTU API.
//
// Usage:
//   node scripts/dev-send-vtu-webhook.cjs <reference | providerRequestId | id> <completed|failed|refunded> --yes-this-is-dev [--sandbox-no-ref]
//
// Targets your LOCAL api by default. To fix a transaction on Render, set these for this one command:
//   DATABASE_URL   Render "External Database URL" (add ?sslmode=require if missing)
//   VTU_WEBHOOK_SECRET   the same value as in Render's environment
//   WEBHOOK_URL    https://<your-service>.onrender.com/api/vtu/webhook
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const args = process.argv.slice(2);
const [lookup, outcome] = args;
const flags = new Set(args.slice(2));

async function main() {
  if (!flags.has('--yes-this-is-dev')) throw new Error('Add --yes-this-is-dev (sandbox transactions only).');
  if (!['completed', 'failed', 'refunded'].includes(outcome)) throw new Error('Outcome must be completed, failed or refunded.');
  if (!lookup) throw new Error('Give a reference, providerRequestId or id.');
  const secret = process.env.VTU_WEBHOOK_SECRET;
  if (!secret) throw new Error('VTU_WEBHOOK_SECRET is not set.');

  const tx = await prisma.vtuTransaction.findFirst({
    where: { OR: [{ reference: lookup }, { providerRequestId: lookup }, { id: lookup }] },
  });
  if (!tx) throw new Error('No transaction matches that value in this database.');

  const sandboxRef = tx.providerReference && tx.providerReference.startsWith('SBX');
  if (!sandboxRef && !(flags.has('--sandbox-no-ref') && !tx.providerReference)) {
    throw new Error(
      tx.providerReference
        ? 'Refusing: provider reference does not start with SBX, so this is not a sandbox transaction.'
        : 'This transaction has no provider reference yet. If you are SURE it is a sandbox transaction, add --sandbox-no-ref.',
    );
  }

  const body = JSON.stringify({
    id: 'evt_local_' + crypto.randomBytes(8).toString('hex'),
    event: 'transaction.' + outcome,
    created_at: new Date().toISOString(),
    data: {
      object: 'transaction',
      id: crypto.randomUUID(),
      reference: tx.providerReference || undefined,
      idempotency_key: tx.providerRequestId,
      type: 'bill_payment',
      status: outcome,
    },
  });
  const signature = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
  const url = process.env.WEBHOOK_URL || `http://localhost:${process.env.API_PORT || 4000}/api/vtu/webhook`;

  console.log(`Transaction ${tx.reference}  (${tx.serviceType}, ${tx.recipient})`);
  console.log(`Before: ${tx.status}`);
  console.log(`Sending ${outcome} to ${url}`);
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-vtu-signature-256': signature }, body });
  console.log(`Server answered HTTP ${res.status}: ${await res.text()}`);

  const after = await prisma.vtuTransaction.findUnique({ where: { id: tx.id } });
  console.log(`After:  ${after.status}${after.reversedAt ? '  (wallet reversed ' + after.reversedAt.toISOString() + ')' : ''}`);
}

main().catch((e) => { console.error('\nERROR: ' + e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());