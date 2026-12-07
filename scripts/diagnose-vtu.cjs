// Usage (from the repo root):  node scripts/diagnose-vtu.cjs <XV-reference>
// Read-only. Explains why a VTU.ng purchase is still PROCESSING.
const fs = require('fs');
const path = require('path');

const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const reference = process.argv[2];

async function main() {
  if (!reference) throw new Error('Usage: node scripts/diagnose-vtu.cjs <XV-reference>');

  const tx = await prisma.vtuTransaction.findUnique({ where: { reference } });
  if (!tx) throw new Error('No transaction with that reference.');

  const ageMin = Math.round((Date.now() - tx.createdAt.getTime()) / 60000);
  const last4 = String(tx.recipient).slice(-4);

  console.log('\n=== TRANSACTION ===');
  console.log(`reference        ${tx.reference}`);
  console.log(`service          ${tx.serviceType}   (${tx.network ?? '-'} / ${tx.productCode ?? '-'})`);
  console.log(`recipient        ${tx.recipient}   (last 4 digits: ${last4})`);
  console.log(`status           ${tx.status}    providerStatus: ${tx.providerStatus ?? '-'}`);
  console.log(`providerRef      ${tx.providerReference ?? '(none yet)'}`);
  console.log(`created           ${tx.createdAt.toISOString()}  (${ageMin} min ago)`);

  const events = await prisma.paymentWebhookEvent.findMany({
    where: { provider: 'VTUNG' },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  const mine = events.filter(
    (e) =>
      (tx.providerRequestId && e.payload?.data?.idempotency_key === tx.providerRequestId) ||
      (tx.providerReference && e.payload?.data?.reference === tx.providerReference),
  );
  const after = events.filter((e) => e.createdAt >= tx.createdAt);

  console.log('\n=== WEBHOOKS FOR THIS TRANSACTION ===');
  if (mine.length === 0) console.log('none received');
  for (const e of mine) {
    console.log(`${e.createdAt.toISOString()}  ${e.eventType}  processed=${e.processedAt ? 'yes' : 'NO'}  error=${e.processingError ?? '-'}`);
  }

  console.log('\n=== ALL VTU.ng WEBHOOKS ===');
  console.log(`received since this purchase was created: ${after.length}`);
  console.log(`most recent ever: ${events[0] ? events[0].createdAt.toISOString() + '  ' + events[0].eventType : 'none'}`);

  console.log('\n=== DIAGNOSIS ===');
  if (['COMPLETED', 'SUCCESSFUL', 'REFUNDED', 'FAILED'].includes(tx.status)) {
    console.log(`This transaction is already final (${tx.status}). Nothing is stuck.`);
  } else if (last4 === '9999') {
    console.log('EXPECTED, NOT A BUG. The sandbox leaves any identifier ending in 9999 stuck on purpose and sends no webhook.');
    console.log('Retest with an identifier ending in 1234 (completes) or 0000 (refunds). Electricity: 12345671234 / 12345670000.');
  } else if (mine.length > 0) {
    const bad = mine.find((e) => e.processingError && !String(e.processingError).startsWith('IGNORED'));
    if (bad) console.log('A webhook arrived but FAILED to process: ' + bad.processingError + '\nSend me this output.');
    else console.log('A webhook arrived and was processed, yet the status did not change. Send me this whole output.');
  } else if (after.length === 0) {
    console.log('NO webhook of any kind has reached this server since the purchase. VTU.ng is not delivering, or the server is rejecting before storing.');
    console.log('Check, in this order:');
    console.log('  1. Is your tunnel running? Quick tunnels get a NEW url every restart. Compare it with the URL registered in the VTU.ng sandbox webhook settings (it must end in /api/vtu/webhook).');
    console.log('  2. Is the endpoint subscribed to transaction.completed, .failed, .refunded, .cancelled?');
    console.log('  3. Look at the API window for "VTU webhook REJECTED: signature mismatch". If present, VTU_WEBHOOK_SECRET in .env differs from the secret shown for that endpoint; update .env and restart the API.');
    console.log('  4. Was the API running when you bought? Missed deliveries are retried only for a limited time.');
  } else {
    console.log('Webhooks ARE arriving (' + after.length + ' since the purchase) but none belong to this transaction.');
    console.log('The provider may not have fired one for this purchase. Confirm the identifier you used and that the purchase response was HTTP 201.');
  }
  console.log('');
}

main().catch((e) => { console.error('\nERROR: ' + e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());