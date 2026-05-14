import { useEffect, useState } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import Stripe from "stripe";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

type ActionData =
  | { ok: true; configured: boolean; testMode: boolean }
  | { ok: false; error: string };

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const settings = await prisma.shopSettings.findUnique({
    where: { shop: session.shop },
  });
  return {
    shop: session.shop,
    appUrl: process.env.SHOPIFY_APP_URL ?? "",
    configured: settings?.configured ?? false,
    testMode: settings?.testMode ?? true,
    hasSecretKey: Boolean(settings?.stripeSecretKey),
    hasPublishableKey: Boolean(settings?.stripePublishableKey),
    hasWebhook: Boolean(settings?.stripeWebhookId),
    stripeAccountId: settings?.stripeAccountId ?? null,
    publishableKeyPreview: settings?.stripePublishableKey?.slice(0, 12) ?? "",
  };
};

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionData> => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const secretKey = String(form.get("secretKey") ?? "").trim();
  const publishableKey = String(form.get("publishableKey") ?? "").trim();

  if (!secretKey.startsWith("sk_") || !publishableKey.startsWith("pk_")) {
    return {
      ok: false,
      error: "Keys must start with sk_ and pk_. Make sure to copy from Stripe Dashboard.",
    };
  }

  const isTest = secretKey.startsWith("sk_test_");

  const stripe = new Stripe(secretKey, { apiVersion: "2025-04-30.basil" });

  let accountId: string;
  try {
    const account = await stripe.accounts.retrieve();
    accountId = account.id;
  } catch (err) {
    return {
      ok: false,
      error: `Invalid Stripe secret key: ${
        err instanceof Error ? err.message : "Unknown error"
      }`,
    };
  }

  const appUrl = process.env.SHOPIFY_APP_URL;
  if (!appUrl) {
    return { ok: false, error: "SHOPIFY_APP_URL not set on the server" };
  }
  const webhookUrl = `${appUrl}/webhooks/stripe/${session.shop}`;

  const existing = await prisma.shopSettings.findUnique({
    where: { shop: session.shop },
  });

  let webhookId = existing?.stripeWebhookId ?? null;
  let webhookSecret = existing?.stripeWebhookSecret ?? null;

  try {
    if (webhookId) {
      try {
        await stripe.webhookEndpoints.del(webhookId);
      } catch {
        // already deleted on Stripe side; safe to ignore
      }
    }
    const webhook = await stripe.webhookEndpoints.create({
      url: webhookUrl,
      enabled_events: [
        "checkout.session.completed",
        "checkout.session.expired",
        "checkout.session.async_payment_failed",
        "checkout.session.async_payment_succeeded",
        "payment_intent.succeeded",
      ],
    });
    webhookId = webhook.id;
    webhookSecret = webhook.secret ?? webhookSecret;
  } catch (err) {
    return {
      ok: false,
      error: `Could not create webhook in Stripe: ${
        err instanceof Error ? err.message : "Unknown error"
      }`,
    };
  }

  await prisma.shopSettings.upsert({
    where: { shop: session.shop },
    create: {
      shop: session.shop,
      stripeSecretKey: secretKey,
      stripePublishableKey: publishableKey,
      stripeWebhookId: webhookId,
      stripeWebhookSecret: webhookSecret,
      stripeAccountId: accountId,
      configured: true,
      testMode: isTest,
    },
    update: {
      stripeSecretKey: secretKey,
      stripePublishableKey: publishableKey,
      stripeWebhookId: webhookId,
      stripeWebhookSecret: webhookSecret,
      stripeAccountId: accountId,
      configured: true,
      testMode: isTest,
    },
  });

  return { ok: true, configured: true, testMode: isTest };
};

export default function SettingsPage() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();

  const [secretKey, setSecretKey] = useState("");
  const [publishableKey, setPublishableKey] = useState("");

  const submitting = fetcher.state === "submitting";
  const result = fetcher.data;

  useEffect(() => {
    if (result?.ok) {
      shopify.toast.show("Stripe credentials saved");
      setSecretKey("");
      setPublishableKey("");
    } else if (result && !result.ok) {
      shopify.toast.show(result.error, { isError: true });
    }
  }, [result, shopify]);

  return (
    <s-page heading="Stripe Settings">
      <s-section heading="Connect your Stripe account">
        <s-paragraph>
          Enter your Stripe API keys below. Funds from customers will be deposited
          directly into your Stripe account. Qumra acts as a bridge between Shopify
          and Stripe — we never store card details.
        </s-paragraph>

        {data.configured && (
          <s-banner tone="success">
            <s-paragraph>
              ✅ Your Stripe account <code>{data.stripeAccountId}</code> is connected
              {data.testMode ? " (test mode)" : " (live mode)"}.
              {data.hasWebhook && " Webhook is active."}
            </s-paragraph>
            {data.publishableKeyPreview && (
              <s-paragraph>
                Publishable key: <code>{data.publishableKeyPreview}...</code>
              </s-paragraph>
            )}
          </s-banner>
        )}

        {!data.configured && (
          <s-banner tone="warning">
            <s-paragraph>
              Stripe is not connected yet. Add your keys below to start accepting
              payments.
            </s-paragraph>
          </s-banner>
        )}

        <s-stack direction="block" gap="base">
          <s-text-field
            label="Stripe Secret Key"
            name="secretKey"
            type="password"
            placeholder="sk_test_... or sk_live_..."
            value={secretKey}
            onChange={(e: any) =>
              setSecretKey(e.target?.value ?? e.detail?.value ?? "")
            }
            onInput={(e: any) =>
              setSecretKey(e.target?.value ?? e.detail?.value ?? "")
            }
            helpText="Found at dashboard.stripe.com/apikeys. Never share this key."
          />
          <s-text-field
            label="Stripe Publishable Key"
            name="publishableKey"
            placeholder="pk_test_... or pk_live_..."
            value={publishableKey}
            onChange={(e: any) =>
              setPublishableKey(e.target?.value ?? e.detail?.value ?? "")
            }
            onInput={(e: any) =>
              setPublishableKey(e.target?.value ?? e.detail?.value ?? "")
            }
            helpText="The publishable key is safe to expose to customers."
          />
          <s-stack direction="inline" gap="base">
            <s-button
              variant="primary"
              onClick={() => {
                if (!secretKey || !publishableKey) {
                  shopify.toast.show("Both keys are required", { isError: true });
                  return;
                }
                fetcher.submit(
                  { secretKey, publishableKey },
                  { method: "POST" },
                );
              }}
              {...(submitting ? { loading: true } : {})}
            >
              {data.configured ? "Update credentials" : "Connect Stripe"}
            </s-button>
            <s-link
              href="https://dashboard.stripe.com/apikeys"
              target="_blank"
            >
              Open Stripe Dashboard
            </s-link>
          </s-stack>
        </s-stack>
      </s-section>

      <s-section heading="What happens when you save">
        <s-unordered-list>
          <s-list-item>
            We verify your secret key by calling Stripe&apos;s <code>accounts.retrieve</code>.
          </s-list-item>
          <s-list-item>
            We automatically create a webhook in your Stripe account pointing to{" "}
            <code>
              {data.appUrl}/webhooks/stripe/{data.shop}
            </code>
            .
          </s-list-item>
          <s-list-item>
            Your keys are stored in our database and used to process payments for
            your store only.
          </s-list-item>
          <s-list-item>
            All payments will appear in your own Stripe Dashboard.
          </s-list-item>
        </s-unordered-list>
      </s-section>

      <s-section slot="aside" heading="Where to find your keys">
        <s-paragraph>
          1. Go to{" "}
          <s-link href="https://dashboard.stripe.com/apikeys" target="_blank">
            dashboard.stripe.com/apikeys
          </s-link>
          .
        </s-paragraph>
        <s-paragraph>
          2. Copy the <b>Publishable key</b> (starts with <code>pk_</code>).
        </s-paragraph>
        <s-paragraph>
          3. Click <b>Reveal test key</b> next to the Secret key, then copy it
          (starts with <code>sk_</code>).
        </s-paragraph>
        <s-paragraph>
          4. Use test keys (<code>sk_test_</code>) until you&apos;re ready to go
          live.
        </s-paragraph>
      </s-section>

      <s-section slot="aside" heading="Security">
        <s-paragraph>
          🔒 Qumra never sees the card details — customers enter them directly into
          a Stripe-hosted page.
        </s-paragraph>
        <s-paragraph>
          🔑 Your secret key is encrypted in transit and stored in our database
          tied to your shop only.
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
