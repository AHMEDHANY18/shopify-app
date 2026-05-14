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

console.log("=== Stripe webhook endpoints ===");
const endpoints = await stripe.webhookEndpoints.list();
for (const ep of endpoints.data) {
  console.log(`\nID: ${ep.id}`);
  console.log(`URL: ${ep.url}`);
  console.log(`Status: ${ep.status}`);
  console.log(`Events: ${ep.enabled_events.join(", ")}`);
}

console.log("\n\n=== Recent events related to mock_session_2 ===");
const events = await stripe.events.list({ limit: 20 });
for (const ev of events.data) {
  const obj = ev.data.object;
  const meta = obj.metadata;
  const sessionId = obj.id;
  if (
    meta?.shopifySessionId === "mock_session_2" ||
    sessionId?.includes("cs_test_a1Snx0tbgUM8Y4xOcVVXo20fixK49pVQEnIZfaWam4P24dmw2fgWtdy4lO") ||
    sessionId === "pi_3TWdpoIHeoi5o4Ua1DI0XSf6"
  ) {
    console.log(`\n${ev.type}`);
    console.log(`  Created:  ${new Date(ev.created * 1000).toISOString()}`);
    console.log(`  Event ID: ${ev.id}`);
    console.log(`  Pending:  ${ev.pending_webhooks > 0 ? "yes" : "no"}`);
  }
}
