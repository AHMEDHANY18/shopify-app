# Qumra Payment App — Setup Guide

## What was built

A Shopify Payment App that processes payments through Stripe (offsite flow).

### File layout

```
app/
├── stripe.server.ts          # Stripe SDK init + helpers
├── payments.server.ts        # Shopify Payments GraphQL + HMAC verification
└── routes/
    ├── payments.sessions.tsx  # POST /payments/sessions  — create Stripe Checkout
    ├── payments.refunds.tsx   # POST /payments/refunds   — process refund
    ├── payments.captures.tsx  # POST /payments/captures  — capture authorized payment
    ├── payments.voids.tsx     # POST /payments/voids     — void authorized payment
    ├── payments.confirm.tsx   # GET  /payments/confirm   — return URL from Stripe
    └── webhooks.stripe.tsx    # POST /webhooks/stripe    — Stripe webhook receiver

extensions/qumra-offsite/
├── shopify.extension.toml     # Payments App Extension config
└── locales/
    ├── en.default.json
    └── ar.json

prisma/schema.prisma          # PaymentSession + RefundSession models
```

## Commands to run (in order)

```powershell
cd C:\PC\shopify-app\payment

# 1. Apply the new Prisma models
npx prisma migrate dev --name add_payment_models

# 2. Start the dev server (gets a public tunnel URL)
shopify app dev
```

## Stripe webhook setup

After `shopify app dev` shows your tunnel URL (something like `https://xxx.trycloudflare.com`):

1. Go to https://dashboard.stripe.com/test/webhooks
2. Click "Add endpoint"
3. URL: `https://YOUR-TUNNEL-URL/webhooks/stripe`
4. Events to send:
   - `checkout.session.completed`
   - `checkout.session.expired`
   - `checkout.session.async_payment_failed`
   - `payment_intent.succeeded`
5. Click "Add endpoint"
6. Click on the new endpoint → "Reveal" signing secret
7. Copy `whsec_...` into `.env` as `STRIPE_WEBHOOK_SECRET`
8. Restart `shopify app dev`

## Flow diagram

```
Customer at Shopify checkout
        ↓
Picks "Qumra" payment method
        ↓
Shopify POST /payments/sessions  ──→  Your app creates Stripe Checkout Session
        ↓                                     ↓
Returns { redirect_url }  ←──────────────────┘
        ↓
Customer redirected to Stripe Checkout
        ↓
Customer pays
        ↓
Stripe POST /webhooks/stripe (checkout.session.completed)
        ↓
Your app calls paymentSessionResolve mutation on Shopify
        ↓
Order is marked paid
        ↓
Customer redirected to /payments/confirm → Shopify thank-you page
```

## Important reminders

- **Stripe key rotation**: The test secret key shared in chat earlier should be rolled at https://dashboard.stripe.com/test/apikeys
- **Partner approval required**: This app cannot be installed on a real merchant as a payment provider until approved in the Shopify Payments Partner Program: https://shopify.dev/docs/apps/build/payments
- **Local testing without Partner approval**: You can POST mock Shopify payloads to `/payments/sessions` using Postman/curl to verify the Stripe Checkout creation flow works. See "Mock testing" below.

## Mock testing (without Shopify Partner approval)

Once `shopify app dev` is running, you can simulate a Shopify payment request:

```bash
curl -X POST https://YOUR-TUNNEL.trycloudflare.com/payments/sessions \
  -H "Content-Type: application/json" \
  -H "Shopify-Shop-Domain: your-dev-store.myshopify.com" \
  -H "Shopify-Hmac-Sha256: <computed-hmac>" \
  -d '{
    "id": "test_session_1",
    "gid": "gid://shopify/PaymentSession/test_1",
    "group": "test_group",
    "amount": "10.00",
    "currency": "USD",
    "test": true,
    "kind": "sale",
    "customer": { "email": "test@example.com" },
    "cancel_url": "https://example.com/cancel",
    "proposed_at": "2026-05-13T12:00:00Z",
    "payment_method": { "type": "card", "data": {} }
  }'
```

The HMAC must be computed using your app's `SHOPIFY_API_SECRET`. You'll get back a `redirect_url` pointing to Stripe Checkout.

Test cards (from Stripe docs):
- Success:        `4242 4242 4242 4242`
- Requires auth:  `4000 0025 0000 3155`
- Decline:        `4000 0000 0000 0002`
- Any future date for expiry, any 3 digits for CVC.
