import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);

  const [settings, totals] = await Promise.all([
    prisma.shopSettings.findUnique({ where: { shop: session.shop } }),
    prisma.paymentSession.groupBy({
      by: ["status"],
      where: { shop: session.shop },
      _count: true,
    }),
  ]);

  const byStatus = Object.fromEntries(
    totals.map((t) => [t.status, t._count]),
  );

  return {
    shop: session.shop,
    configured: settings?.configured ?? false,
    testMode: settings?.testMode ?? true,
    stripeAccountId: settings?.stripeAccountId ?? null,
    succeeded: byStatus.succeeded ?? 0,
    pending: byStatus.pending ?? 0,
    failed: byStatus.failed ?? 0,
  };
};

export default function Index() {
  const data = useLoaderData<typeof loader>();

  return (
    <s-page heading="Qumra Payments">
      <s-section heading="Status">
        {data.configured ? (
          <s-banner tone="success">
            <s-paragraph>
              ✅ Connected to Stripe account <code>{data.stripeAccountId}</code>{" "}
              {data.testMode ? "(test mode)" : "(live mode)"}.
            </s-paragraph>
          </s-banner>
        ) : (
          <s-banner tone="warning">
            <s-paragraph>
              You haven&apos;t connected Stripe yet.{" "}
              <s-link href="/app/settings">Go to settings</s-link> to add your
              Stripe API keys.
            </s-paragraph>
          </s-banner>
        )}
      </s-section>

      <s-section heading="Summary">
        <s-stack direction="inline" gap="base">
          <s-box
            padding="base"
            borderWidth="base"
            borderRadius="base"
            background="subdued"
          >
            <s-text variant="subdued">Succeeded</s-text>
            <s-heading>{data.succeeded}</s-heading>
          </s-box>
          <s-box
            padding="base"
            borderWidth="base"
            borderRadius="base"
            background="subdued"
          >
            <s-text variant="subdued">Pending</s-text>
            <s-heading>{data.pending}</s-heading>
          </s-box>
          <s-box
            padding="base"
            borderWidth="base"
            borderRadius="base"
            background="subdued"
          >
            <s-text variant="subdued">Failed</s-text>
            <s-heading>{data.failed.count}</s-heading>
          </s-box>
        </s-stack>
      </s-section>

      <s-section heading="How it works">
        <s-unordered-list>
          <s-list-item>
            <s-link href="/app/settings">Add your Stripe credentials</s-link> in
            settings.
          </s-list-item>
          <s-list-item>
            Qumra creates a webhook in your Stripe account automatically.
          </s-list-item>
          <s-list-item>
            When customers check out using Qumra, they will be redirected to a
            secure Stripe Checkout page.
          </s-list-item>
          <s-list-item>
            Funds are deposited directly into your Stripe account.
          </s-list-item>
          <s-list-item>
            View every transaction under{" "}
            <s-link href="/app/transactions">Transactions</s-link>.
          </s-list-item>
        </s-unordered-list>
      </s-section>

      <s-section slot="aside" heading="Quick links">
        <s-paragraph>
          <s-link href="/app/settings">Settings</s-link>
        </s-paragraph>
        <s-paragraph>
          <s-link href="/app/transactions">Transactions</s-link>
        </s-paragraph>
        <s-paragraph>
          <s-link href="https://dashboard.stripe.com" target="_blank">
            Stripe Dashboard
          </s-link>
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
