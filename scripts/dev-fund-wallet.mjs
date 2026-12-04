import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const [email, amountArg, flag] = process.argv.slice(2);
const amountNaira = Number(amountArg);

if (flag !== '--yes-this-is-dev') throw new Error('Refusing: add --yes-this-is-dev (development databases only).');
if (process.env.NODE_ENV === 'production') throw new Error('Refusing: NODE_ENV is production.');
if (!email || !Number.isInteger(amountNaira) || amountNaira < 1 || amountNaira > 100000) {
  throw new Error('Usage: node scripts/dev-fund-wallet.mjs <vendor-email> <amountNaira 1-100000> --yes-this-is-dev');
}

const prisma = new PrismaClient();
const kobo = amountNaira * 100;

try {
  const user = await prisma.user.findUnique({ where: { email }, include: { vendorProfile: { include: { wallet: true } } } });
  const vendor = user && user.vendorProfile;
  if (!vendor || !vendor.wallet) throw new Error('No vendor wallet found for that email.');
  if (vendor.wallet.status !== 'ACTIVE') throw new Error('Wallet is not ACTIVE.');

  const result = await prisma.$transaction(async (tx) => {
    const walletCode = 'VENDOR_WALLET_' + vendor.id;
    const walletAccount = await tx.ledgerAccount.upsert({
      where: { code: walletCode }, update: {},
      create: { code: walletCode, name: 'Vendor wallet - ' + vendor.id, type: 'LIABILITY', currency: 'NGN' },
    });
    const devSource = await tx.ledgerAccount.upsert({
      where: { code: 'DEV_FUNDING_SOURCE' }, update: {},
      create: { code: 'DEV_FUNDING_SOURCE', name: 'Dev funding source (NOT REAL MONEY)', type: 'ASSET', currency: 'NGN' },
    });
    const ref = 'DEV-FUND-' + vendor.id + '-' + Date.now();
    const lt = await tx.ledgerTransaction.create({
      data: { reference: ref, description: 'Development wallet funding', sourceType: 'DEV_FUNDING', sourceId: ref },
    });
    await tx.ledgerEntry.createMany({ data: [
      { transactionId: lt.id, accountId: devSource.id, side: 'DEBIT', amountKobo: kobo },
      { transactionId: lt.id, accountId: walletAccount.id, side: 'CREDIT', amountKobo: kobo },
    ] });
    return tx.wallet.update({ where: { vendorId: vendor.id }, data: { availableBalanceKobo: { increment: kobo } } });
  });

  console.log('Funded. New wallet balance: NGN ' + (result.availableBalanceKobo / 100));
} finally {
  await prisma.$disconnect();
}