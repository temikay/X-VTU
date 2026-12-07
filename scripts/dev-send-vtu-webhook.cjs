// Usage: node scripts/dev-send-vtu-webhook.cjs <XV-reference> <completed|failed|refunded> --yes-this-is-dev
// Sends a correctly SIGNED test event to your own local API for a SANDBOX transaction.
// Use it to prove the handler works for a transaction VTU.ng never delivered a webhook for.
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
const [reference, outcome, flag] = process.argv.slice(2);

async function main() {
  if (flag !== '--yes-this-is-dev') throw new Error('Add --yes-this-is-dev (development databases only).');
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing: NODE_ENV is production.');
  if (!['completed', 'failed', 'refunded'].includes(outcome)) throw new Error('Outcome must be completed, failed or refunded.');
  const secret = process.env.VTU_WEBHOOK_SECRET;
  if (!secret) throw new Error('VTU_WEBHOOK_SECRET is not set in .env.');

  const tx = await prisma.vtuTransaction.findUnique({ where: { reference } });
  if (!tx) throw new Error('No transaction with that reference.');
  if (!tx.providerReference || !tx.providerReference.startsWith('SBX')) {
    throw new Error('Refusing: this is not a sandbox transaction (provider reference does not start with SBX).');
  }

  const body = JSON.stringify({
    id: 'evt_local_' + crypto.randomBytes(8).toString('hex'),
    event: 'transaction.' + outcome,
    created_at: new Date().toISOString(),
    data: {
      object: 'transaction',
      id: crypto.randomUUID(),
      reference: tx.providerReference,
      idempotency_key: tx.providerRequestId,
      type: 'bill_payment',
      status: outcome,
    },
  });
  const signature = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
  const url = `http://localhost:${process.env.API_PORT || 4000}/api/vtu/webhook`;

  console.log(`Before: ${tx.status}`);
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-vtu-signature-256': signature }, body });
  console.log(`Server answered HTTP ${res.status}: ${await res.text()}`);

  const after = await prisma.vtuTransaction.findUnique({ where: { reference } });
  console.log(`After:  ${after.status}${after.reversedAt ? '  (wallet reversed ' + after.reversedAt.toISOString() + ')' : ''}`);
}

main().catch((e) => { console.error('\nERROR: ' + e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());