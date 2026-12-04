const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const events = await prisma.paymentWebhookEvent.findMany({
    where: { provider: "VTUNG" },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  console.log(JSON.stringify(events.map(e => ({
    eventId: e.eventId,
    eventType: e.eventType,
    processedAt: e.processedAt,
    processingError: e.processingError,
    providerReference: e.payload?.data?.reference,
    idempotencyKey: e.payload?.data?.idempotency_key,
    status: e.payload?.data?.status,
  })), null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
