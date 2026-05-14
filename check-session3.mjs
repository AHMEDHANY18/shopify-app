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

console.log("Using key prefix:", process.env.STRIPE_SECRET_KEY.slice(0, 20));

try {
  const s = await stripe.checkout.sessions.retrieve(
    "cs_test_a1MXqr2kUVnr1xFnjzysKVsdaikdvXeKMCzsB8nAVkG3EZssAUa4jEPQOQ",
  );
  console.log("\n✅ Session FOUND on this account");
  console.log("Status:", s.status, "/ Payment status:", s.payment_status);
  console.log("Metadata:", s.metadata);
} catch (err) {
  console.log("\n❌ Session NOT FOUND on this account:", err.message);
}
