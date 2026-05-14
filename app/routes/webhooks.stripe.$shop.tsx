import type { ActionFunctionArgs } from "react-router";
import type Stripe from "stripe";
import prisma from "../db.server";
import { verifyWebhookSignatureForShop } from "../stripe.server";
import { resolvePaymentSession, rejectPaymentSession } from "../payments.server";

export async function action({ request, params }: ActionFunctionArgs) {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const shop = params.shop;
  if (!shop) {
    return new Response("Missing shop in URL", { status: 400 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return new Response("Missing signature", { status: 400 });
  }

  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    event = await verifyWebhookSignatureForShop(shop, rawBody, signature);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return new Response(`Webhook verification failed: ${message}`, {
      status: 400,
    });
  }

  switch (event.type) {
    case "checkout.session.completed":
      await handleCheckoutCompleted(event.data.object);
      break;
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed":
      await handleCheckoutFailed(event.data.object);
      break;
    case "payment_intent.succeeded":
      await handlePaymentIntentSucceeded(event.data.object);
      break;
    default:
      break;
  }

  return new Response("ok", { status: 200 });
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const shopifySessionId = session.metadata?.shopifySessionId;
  if (!shopifySessionId) return;

  const payment = await prisma.paymentSession.findUnique({
    where: { shopifySessionId },
  });
  if (!payment) return;

  await prisma.paymentSession.update({
    where: { id: payment.id },
    data: {
      status: "succeeded",
      stripePaymentIntent:
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : payment.stripePaymentIntent,
    },
  });

  await resolvePaymentSession(payment.shop, payment.gid);
}

async function handleCheckoutFailed(session: Stripe.Checkout.Session) {
  const shopifySessionId = session.metadata?.shopifySessionId;
  if (!shopifySessionId) return;

  const payment = await prisma.paymentSession.findUnique({
    where: { shopifySessionId },
  });
  if (!payment) return;

  await prisma.paymentSession.update({
    where: { id: payment.id },
    data: { status: "failed", failureReason: "Checkout session expired or failed" },
  });

  await rejectPaymentSession(
    payment.shop,
    payment.gid,
    "PROCESSING_ERROR",
    "Stripe checkout did not complete successfully",
  );
}

async function handlePaymentIntentSucceeded(intent: Stripe.PaymentIntent) {
  const shopifySessionId = intent.metadata?.shopifySessionId;
  if (!shopifySessionId) return;

  await prisma.paymentSession.updateMany({
    where: { shopifySessionId, status: "pending" },
    data: { status: "succeeded", stripePaymentIntent: intent.id },
  });
}
