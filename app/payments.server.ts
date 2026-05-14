import crypto from "node:crypto";
import prisma from "./db.server";

const PAYMENTS_API_VERSION = "2025-04";

export function verifyShopifyHmac(
  rawBody: string,
  hmacHeader: string | null,
  mockBypassHeader?: string | null,
) {
  // Dev-only bypass: a special header lets us send mock requests during local testing.
  // Never set DEV_MOCK_BYPASS_TOKEN in production.
  const bypassToken = process.env.DEV_MOCK_BYPASS_TOKEN;
  if (bypassToken && mockBypassHeader === bypassToken) {
    return true;
  }

  if (!hmacHeader) return false;
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("base64");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected),
      Buffer.from(hmacHeader),
    );
  } catch {
    return false;
  }
}

async function getShopAccessToken(shop: string) {
  const session = await prisma.session.findFirst({
    where: { shop, isOnline: false },
  });
  if (!session?.accessToken) {
    throw new Error(`No offline access token for shop ${shop}`);
  }
  return session.accessToken;
}

async function callPaymentsGraphQL(
  shop: string,
  query: string,
  variables: Record<string, unknown>,
) {
  const accessToken = await getShopAccessToken(shop);
  const url = `https://${shop}/payments_apps/api/${PAYMENTS_API_VERSION}/graphql.json`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": accessToken,
    },
    body: JSON.stringify({ query, variables }),
  });

  const data = (await res.json()) as {
    data?: Record<string, unknown>;
    errors?: Array<{ message: string }>;
  };

  if (data.errors?.length) {
    throw new Error(
      `Shopify Payments GraphQL error: ${data.errors.map((e) => e.message).join(", ")}`,
    );
  }

  return data.data;
}

export async function resolvePaymentSession(
  shop: string,
  gid: string,
) {
  const query = `
    mutation PaymentSessionResolve($id: ID!) {
      paymentSessionResolve(id: $id) {
        paymentSession { id status { code } }
        userErrors { field message }
      }
    }
  `;
  return callPaymentsGraphQL(shop, query, { id: gid });
}

export async function rejectPaymentSession(
  shop: string,
  gid: string,
  reason: "PROCESSING_ERROR" | "RISKY" | "AUTHENTICATION_FAILURE",
  merchantMessage?: string,
) {
  const query = `
    mutation PaymentSessionReject($id: ID!, $reason: PaymentSessionRejectionReasonInput!) {
      paymentSessionReject(id: $id, reason: $reason) {
        paymentSession { id status { code } }
        userErrors { field message }
      }
    }
  `;
  return callPaymentsGraphQL(shop, query, {
    id: gid,
    reason: { code: reason, merchantMessage: merchantMessage ?? "Payment failed" },
  });
}

export async function resolveRefundSession(shop: string, gid: string) {
  const query = `
    mutation RefundSessionResolve($id: ID!) {
      refundSessionResolve(id: $id) {
        refundSession { id status { code } }
        userErrors { field message }
      }
    }
  `;
  return callPaymentsGraphQL(shop, query, { id: gid });
}

export async function rejectRefundSession(
  shop: string,
  gid: string,
  reason: "PROCESSING_ERROR",
  merchantMessage?: string,
) {
  const query = `
    mutation RefundSessionReject($id: ID!, $reason: RefundSessionRejectionReasonInput!) {
      refundSessionReject(id: $id, reason: $reason) {
        refundSession { id status { code } }
        userErrors { field message }
      }
    }
  `;
  return callPaymentsGraphQL(shop, query, {
    id: gid,
    reason: { code: reason, merchantMessage: merchantMessage ?? "Refund failed" },
  });
}

export async function resolveCaptureSession(shop: string, gid: string) {
  const query = `
    mutation CaptureSessionResolve($id: ID!) {
      captureSessionResolve(id: $id) {
        captureSession { id status { code } }
        userErrors { field message }
      }
    }
  `;
  return callPaymentsGraphQL(shop, query, { id: gid });
}

export async function resolveVoidSession(shop: string, gid: string) {
  const query = `
    mutation VoidSessionResolve($id: ID!) {
      voidSessionResolve(id: $id) {
        voidSession { id status { code } }
        userErrors { field message }
      }
    }
  `;
  return callPaymentsGraphQL(shop, query, { id: gid });
}
