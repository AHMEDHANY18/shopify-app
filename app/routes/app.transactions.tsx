import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const payments = await prisma.paymentSession.findMany({
    where: { shop: session.shop },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { refunds: true },
  });
  return {
    payments: payments.map((p) => ({
      id: p.id,
      shopifySessionId: p.shopifySessionId,
      amount: p.amount,
      currency: p.currency,
      kind: p.kind,
      status: p.status,
      customerEmail: p.customerEmail,
      createdAt: p.createdAt.toISOString(),
      stripePaymentIntent: p.stripePaymentIntent,
      refundsCount: p.refunds.length,
      totalRefunded: p.refunds
        .filter((r) => r.status === "succeeded")
        .reduce((sum, r) => sum + parseFloat(r.amount), 0)
        .toFixed(2),
    })),
  };
};

function statusTone(status: string) {
  switch (status) {
    case "succeeded":
    case "captured":
      return "success";
    case "failed":
    case "voided":
      return "critical";
    case "pending":
      return "info";
    default:
      return "neutral";
  }
}

export default function TransactionsPage() {
  const { payments } = useLoaderData<typeof loader>();

  return (
    <s-page heading="Transactions">
      <s-section heading={`Recent payments (${payments.length})`}>
        {payments.length === 0 ? (
          <s-banner tone="info">
            <s-paragraph>
              No payment sessions yet. Once customers pay through your store using
              Qumra, they will appear here.
            </s-paragraph>
          </s-banner>
        ) : (
          <s-stack direction="block" gap="base">
            {payments.map((p) => (
              <s-box
                key={p.id}
                padding="base"
                borderWidth="base"
                borderRadius="base"
                background="subdued"
              >
                <s-stack direction="block" gap="tight">
                  <s-stack direction="inline" gap="base" alignItems="center">
                    <s-heading>
                      {p.currency.toUpperCase()} {p.amount}
                    </s-heading>
                    <s-badge tone={statusTone(p.status)}>{p.status}</s-badge>
                    <s-badge tone="neutral">{p.kind}</s-badge>
                  </s-stack>
                  <s-text>
                    <b>Shopify session:</b> <code>{p.shopifySessionId}</code>
                  </s-text>
                  {p.customerEmail && (
                    <s-text>
                      <b>Customer:</b> {p.customerEmail}
                    </s-text>
                  )}
                  {p.stripePaymentIntent && (
                    <s-text>
                      <b>Stripe PI:</b> <code>{p.stripePaymentIntent}</code>
                    </s-text>
                  )}
                  {p.refundsCount > 0 && (
                    <s-text>
                      <b>Refunds:</b> {p.refundsCount} ({p.currency.toUpperCase()}{" "}
                      {p.totalRefunded} refunded)
                    </s-text>
                  )}
                  <s-text variant="subdued">
                    {new Date(p.createdAt).toLocaleString()}
                  </s-text>
                </s-stack>
              </s-box>
            ))}
          </s-stack>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
