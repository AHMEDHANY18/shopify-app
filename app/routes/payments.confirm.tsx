import type { LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";
import prisma from "../db.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const shopifySessionId = url.searchParams.get("shopify_session");

  if (!shopifySessionId) {
    return new Response("Missing shopify_session", { status: 400 });
  }

  const payment = await prisma.paymentSession.findUnique({
    where: { shopifySessionId },
  });

  if (!payment) {
    return new Response("Payment session not found", { status: 404 });
  }

  return redirect(
    `https://${payment.shop}/checkouts/${payment.shopifySessionId}/thank_you`,
  );
}
