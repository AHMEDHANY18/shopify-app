import type { ActionFunctionArgs } from "react-router";
import prisma from "../db.server";
import { getStripeForShop } from "../stripe.server";
import { verifyShopifyHmac, resolveCaptureSession } from "../payments.server";

type ShopifyCaptureSession = {
  id: string;
  gid: string;
  payment_id: string;
  amount: string;
  currency: string;
  test: boolean;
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

  const body = JSON.parse(rawBody) as ShopifyCaptureSession;

  const payment = await prisma.paymentSession.findUnique({
    where: { shopifySessionId: body.payment_id },
  });
  if (!payment?.stripePaymentIntent) {
    return new Response("Original payment not found", { status: 404 });
  }

  const shopStripe = await getStripeForShop(shop);
  await shopStripe.paymentIntents.capture(payment.stripePaymentIntent, {
    amount_to_capture: Math.round(parseFloat(body.amount) * 100),
  });

  await prisma.paymentSession.update({
    where: { id: payment.id },
    data: { status: "captured" },
  });

  await resolveCaptureSession(shop, body.gid);
  return Response.json({ ok: true });
}
