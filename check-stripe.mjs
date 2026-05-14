import Stripe from "stripe";
import fs from "node:fs";

const envContent = fs.readFileSync(".env", "utf8");
for (const line of envContent.split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const eq = trimmed.indexOf("=");
  if (eq === -1) continue;
  const key = trimmed.slice(0, eq).trim();
  const value = trimmed.slice(eq + 1).trim();
  if (!process.env[key]) process.env[key] = value;
}

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const sessionId =
  "cs_test_a1Snx0tbgUM8Y4xOcVVXo20fixK49pVQEnIZfaWam4P24dmw2fgWtdy4lO";

const session = await stripe.checkout.sessions.retrieve(sessionId);
console.log("\n=== Stripe Checkout Session ===");
console.log(`ID:               ${session.id}`);
console.log(`Status:           ${session.status}`);
console.log(`Payment status:   ${session.payment_status}`);
console.log(`Amount total:     ${session.amount_total} ${session.currency}`);
console.log(`Customer email:   ${session.customer_email}`);
console.log(`Payment intent:   ${session.payment_intent}`);
console.log(`Metadata:`, session.metadata);
