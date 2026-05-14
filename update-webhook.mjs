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

const NEW_URL =
  "https://reasonably-inclusive-millions-norman.trycloudflare.com/webhooks/stripe";

const endpoints = await stripe.webhookEndpoints.list();
for (const ep of endpoints.data) {
  console.log(`Updating ${ep.id}`);
  console.log(`  Old: ${ep.url}`);
  const updated = await stripe.webhookEndpoints.update(ep.id, { url: NEW_URL });
  console.log(`  New: ${updated.url}`);
  console.log(`  Status: ${updated.status}`);
}
