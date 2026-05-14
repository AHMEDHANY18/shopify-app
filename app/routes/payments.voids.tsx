import type { ActionFunctionArgs } from "react-router";
import prisma from "../db.server";
import { getStripeForShop } from "../stripe.server";
import { verifyShopifyHmac, resolveVoidSession } from "../payments.server";

type ShopifyVoidSession = {
  id: string;
  gid: string;
  payment_id: string;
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

  const body = JSON.parse(rawBody) as ShopifyVoidSession;

  const payment = await prisma.paymentSession.findUnique({
    where: { shopifySessionId: body.payment_id },
  });
  if (!payment?.stripePaymentIntent) {
    return new Response("Original payment not found", { status: 404 });
  }

  const shopStripe = await getStripeForShop(shop);
  await shopStripe.paymentIntents.cancel(payment.stripePaymentIntent);

  await prisma.paymentSession.update({
    where: { id: payment.id },
    data: { status: "voided" },
  });

  await resolveVoidSession(shop, body.gid);
  return Response.json({ ok: true });
}
