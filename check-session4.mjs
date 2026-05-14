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

try {
  const s = await stripe.checkout.sessions.retrieve(
    "cs_test_a19r6HqG4jRounNnvFp1QfnBjr6z0Hh8qeOQ7YCB9Vha75ByBU3Dzjaeh7",
  );
  console.log("✅ Session created on the CORRECT account");
  console.log("Status:", s.status, "/ Payment status:", s.payment_status);
  console.log("Metadata:", s.metadata);
} catch (err) {
  console.log("❌", err.message);
}
