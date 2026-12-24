# WhatsApp order message templates (Meta, category: Utility, language: English `en`)

Create each one in WhatsApp Manager → Message templates. The name must match exactly, because
`supabase/functions/whatsapp-notify` sends `nz_<event>`. The `{{n}}` order matches `public.wa_params()`.

## nz_order_received
Assalam-o-Alaikum {{1}}!

Thank you for shopping with NAZ & CO.

Your order has been successfully received.

Order ID: {{2}}
Products: {{3}}
Quantity: {{4}}
Subtotal: Rs. {{5}}
Delivery Charges: Rs. {{6}}
Total Amount: Rs. {{7}}
Payment Method: {{8}}
Delivery Address: {{9}}

Please reply YES to confirm your order or contact us if any details need correction.

Thank you for choosing NAZ & CO.

## nz_order_confirmed
Dear {{1}},

Your order #{{2}} has been confirmed successfully. Our team is preparing your parcel.

Estimated delivery: 2–4 business days.

Thank you for shopping with NAZ & CO.

## nz_order_packed
Dear {{1}},

Good news! Your order #{{2}} has been packed and is ready for dispatch.

We will share your tracking details once your parcel is dispatched.

## nz_order_dispatched
Dear {{1}},

Your NAZ & CO order has been dispatched.

Order ID: {{2}}
Courier: {{3}}
Tracking Number: {{4}}
Tracking Link: https://nazandco.netlify.app/track-order
COD Amount: Rs. {{5}}

Please keep the payable amount ready and remain available on your contact number.

## nz_out_for_delivery
Dear {{1}},

Your order #{{2}} is out for delivery.

Payable Amount: Rs. {{3}}

Please keep your phone available for the courier rider.

## nz_order_delivered
Dear {{1}},

Your order #{{2}} has been delivered.

Thank you for trusting NAZ & CO. We hope you love your purchase.

We would appreciate your feedback. If you need any assistance, please contact us.

## nz_order_cancelled
Dear {{1}},

Your order #{{2}} has been cancelled.

Reason: {{3}}

If you need assistance or wish to place another order, please contact us.

## nz_delivery_failed  (sent by hand from the order page)
Dear {{1}},

The courier could not deliver your order #{{2}}.

Please contact us to confirm your availability and delivery details so we can assist with another delivery attempt.

## nz_return_received  (sent by hand from the order page)
Dear {{1}},

We have received your return request for order #{{2}}.

We will review your request according to our 7-day return policy and contact you with the next steps.

## nz_payment_received
Dear {{1}},

Your payment of Rs. {{2}} for order #{{3}} has been received and verified.

Thank you for shopping with NAZ & CO.

## nz_owner_new_order  (to the owner number in whatsapp_config)
New NAZ & CO order received!

Order ID: {{1}}
Customer: {{2}}
Contact: {{3}}
Products: {{4}}
Quantity: {{5}}
Total: Rs. {{6}}
Payment Method: {{7}}
Delivery City: {{8}}

Open the admin dashboard to process this order.

Notes
- The tracking link is fixed text because the courier is chosen per order; the tracking number is a parameter.
- "Payable / COD Amount" is what is still owed: 0 if paid, total minus advance if the advance is paid.
- Meta asks for sample values for each `{{n}}` when submitting.

## Switching it on (after the templates are approved)
1. `npx supabase db push` (applies `20261224000001_whatsapp_notifications.sql`; nothing is sent while disabled).
2. `npx supabase secrets set WA_TOKEN=... WA_PHONE_NUMBER_ID=... HOOK_SECRET=... WA_VERIFY_TOKEN=... WA_APP_SECRET=...`
3. `npx supabase functions deploy whatsapp-notify`
4. Meta app → WhatsApp → Configuration → Webhook: `https://<ref>.supabase.co/functions/v1/whatsapp-notify`, the same verify token, subscribe to `messages`.
5. In the SQL editor, as the owner:
   `update public.whatsapp_config set function_url = 'https://<ref>.supabase.co/functions/v1/whatsapp-notify', hook_secret = '<HOOK_SECRET>', enabled = true where id = 1;`
6. Test with one order from an authorised test number, then check Admin → Orders → the order → "Automatic WhatsApp messages".
Only orders placed or updated after step 5 get messages; older customers are never messaged automatically.
