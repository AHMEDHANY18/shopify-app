import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const payments = await prisma.paymentSession.findMany({
  orderBy: { createdAt: "desc" },
});

console.log("\n=== PaymentSession records ===");
console.log(`Total: ${payments.length}\n`);
for (const p of payments) {
  console.log(`ID:                  ${p.id}`);
  console.log(`Shopify Session ID:  ${p.shopifySessionId}`);
  console.log(`Shop:                ${p.shop}`);
  console.log(`Amount:              ${p.amount} ${p.currency}`);
  console.log(`Kind:                ${p.kind}`);
  console.log(`Status:              ${p.status}`);
  console.log(`Stripe Session ID:   ${p.stripeSessionId}`);
  console.log(`Stripe PaymentIntent:${p.stripePaymentIntent}`);
  console.log(`Customer email:      ${p.customerEmail}`);
  console.log(`Created:             ${p.createdAt.toISOString()}`);
  console.log(`Updated:             ${p.updatedAt.toISOString()}`);
  console.log("---");
}

await prisma.$disconnect();
