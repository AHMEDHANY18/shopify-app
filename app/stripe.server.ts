import Stripe from "stripe";
import prisma from "./db.server";

const STRIPE_API_VERSION = "2025-04-30.basil";

function makeClient(secretKey: string) {
  return new Stripe(secretKey, {
    apiVersion: STRIPE_API_VERSION,
    typescript: true,
  });
}

const fallbackKey = process.env.STRIPE_SECRET_KEY;
const fallbackStripe = fallbackKey ? makeClient(fallbackKey) : null;

export const stripe =
  fallbackStripe ??
  new Proxy({} as Stripe, {
    get() {
      throw new Error("STRIPE_SECRET_KEY not set and no per-shop key requested");
    },
  });

export async function getStripeForShop(shop: string): Promise<Stripe> {
  const settings = await prisma.shopSettings.findUnique({ where: { shop } });
  if (settings?.stripeSecretKey) {
    return makeClient(settings.stripeSecretKey);
  }
  if (fallbackStripe) return fallbackStripe;
  throw new Error(`No Stripe credentials configured for shop ${shop}`);
}

type CreateCheckoutInput = {
  shop: string;
  amount: string;
  currency: string;
  customerEmail?: string;
  shopifySessionId: string;
  successUrl: string;
  cancelUrl: string;
  kind: "sale" | "authorization";
};

export async function createCheckoutSession(input: CreateCheckoutInput) {
  const shopStripe = await getStripeForShop(input.shop);
  const amountInSmallestUnit = Math.round(parseFloat(input.amount) * 100);

  return shopStripe.checkout.sessions.create({
    mode: "payment",
    payment_method_types: ["card"],
    line_items: [
      {
        price_data: {
          currency: input.currency.toLowerCase(),
          product_data: { name: "Order payment" },
          unit_amount: amountInSmallestUnit,
        },
        quantity: 1,
      },
    ],
    customer_email: input.customerEmail,
    payment_intent_data: {
      capture_method: input.kind === "authorization" ? "manual" : "automatic",
      metadata: {
        shopifySessionId: input.shopifySessionId,
        shop: input.shop,
      },
    },
    metadata: {
      shopifySessionId: input.shopifySessionId,
      shop: input.shop,
    },
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
  });
}

export async function verifyWebhookSignatureForShop(
  shop: string,
  payload: string | Buffer,
  signature: string,
) {
  const settings = await prisma.shopSettings.findUnique({ where: { shop } });
  const secret = settings?.stripeWebhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error(`No webhook secret configured for shop ${shop}`);
  }
  const shopStripe = await getStripeForShop(shop);
  return shopStripe.webhooks.constructEvent(payload, signature, secret);
}
