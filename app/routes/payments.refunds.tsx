import type { ActionFunctionArgs } from "react-router";
import prisma from "../db.server";
import { getStripeForShop } from "../stripe.server";
import {
  verifyShopifyHmac,
  resolveRefundSession,
  rejectRefundSession,
} from "../payments.server";

type ShopifyRefundSession = {
  id: string;
  gid: string;
  payment_id: string;
  amount: string;
  currency: string;
  test: boolean;
  merchant_reason?: string;
  proposed_at: string;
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

  const body = JSON.parse(rawBody) as ShopifyRefundSession;

  const payment = await prisma.paymentSession.findUnique({
    where: { shopifySessionId: body.payment_id },
  });
  if (!payment?.stripePaymentIntent) {
    return new Response("Original payment not found", { status: 404 });
  }

  await prisma.refundSession.upsert({
    where: { shopifyRefundId: body.id },
    create: {
      shopifyRefundId: body.id,
      paymentSessionId: payment.id,
      amount: body.amount,
      currency: body.currency,
      status: "pending",
    },
    update: {},
  });

  try {
    const shopStripe = await getStripeForShop(shop);
    const refund = await shopStripe.refunds.create({
      payment_intent: payment.stripePaymentIntent,
      amount: Math.round(parseFloat(body.amount) * 100),
      metadata: { shopifyRefundId: body.id },
    });

    await prisma.refundSession.update({
      where: { shopifyRefundId: body.id },
      data: { stripeRefundId: refund.id, status: "succeeded" },
    });

    await resolveRefundSession(shop, body.gid);
    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    await prisma.refundSession.update({
      where: { shopifyRefundId: body.id },
      data: { status: "failed", failureReason: message },
    });
    await rejectRefundSession(shop, body.gid, "PROCESSING_ERROR", message);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
