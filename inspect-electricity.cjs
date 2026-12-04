const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const tx = await prisma.vtuTransaction.findUnique({
    where: { reference: "XV-MX90BIPY-8E3B9AF6" }
  });

  console.log(JSON.stringify(tx, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
