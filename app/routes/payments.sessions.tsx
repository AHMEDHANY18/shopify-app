import type { ActionFunctionArgs } from "react-router";
import prisma from "../db.server";
import { createCheckoutSession, getStripeForShop } from "../stripe.server";
import { verifyShopifyHmac } from "../payments.server";

type ShopifyPaymentSession = {
  id: string;
  gid: string;
  group: string;
  amount: string;
  currency: string;
  test: boolean;
  kind: "sale" | "authorization";
  customer?: { email?: string };
  cancel_url: string;
  proposed_at: string;
  payment_method: {
    type: string;
    data: Record<string, unknown>;
  };
};

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const rawBody = await request.text();
  const hmac = request.headers.get("Shopify-Hmac-Sha256");
  const shop = request.headers.get("Shopify-Shop-Domain");

  if (!verifyShopifyHmac(rawBody, hmac, request.headers.get("X-Dev-Mock-Bypass"))) {
    return new Response("Invalid signature", { status: 401 });
  }
  if (!shop) {
    return new Response("Missing shop header", { status: 400 });
  }

  const body = JSON.parse(rawBody) as ShopifyPaymentSession;

  const existing = await prisma.paymentSession.findUnique({
    where: { shopifySessionId: body.id },
  });
  if (existing?.stripeSessionId) {
    return Response.json({
      redirect_url: await stripeSessionUrl(shop, existing.stripeSessionId),
    });
  }

  const appUrl = process.env.SHOPIFY_APP_URL!;
  const successUrl = `${appUrl}/payments/confirm?session_id={CHECKOUT_SESSION_ID}&shopify_session=${body.id}`;
  const cancelUrl = body.cancel_url;

  const checkout = await createCheckoutSession({
    shop,
    amount: body.amount,
    currency: body.currency,
    customerEmail: body.customer?.email,
    shopifySessionId: body.id,
    successUrl,
    cancelUrl,
    kind: body.kind,
  });

  await prisma.paymentSession.upsert({
    where: { shopifySessionId: body.id },
    create: {
      shopifySessionId: body.id,
      shop,
      gid: body.gid,
      amount: body.amount,
      currency: body.currency,
      test: body.test,
      kind: body.kind,
      customerEmail: body.customer?.email,
      stripeSessionId: checkout.id,
      stripePaymentIntent:
        typeof checkout.payment_intent === "string"
          ? checkout.payment_intent
          : null,
      status: "pending",
    },
    update: {
      stripeSessionId: checkout.id,
      stripePaymentIntent:
        typeof checkout.payment_intent === "string"
          ? checkout.payment_intent
          : null,
    },
  });

  return Response.json({ redirect_url: checkout.url });
}

async function stripeSessionUrl(shop: string, stripeSessionId: string) {
  const shopStripe = await getStripeForShop(shop);
  const session = await shopStripe.checkout.sessions.retrieve(stripeSessionId);
  return session.url;
}
