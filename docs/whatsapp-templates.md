# WhatsApp order message templates (Meta, category: Utility, language: English `en`)

WhatsApp Business Account: "NAZ & co" (ID 1376650414627942), sender +92 316 7381889 (phone number ID 1365300939999251).
Create each in WhatsApp Manager → Message templates. Names must match exactly (`nz_<event>`); the `{{n}}`
order matches `public.wa_params()` in `supabase/migrations/20261224000001_whatsapp_notifications.sql`.

## nz_order_received  — new order (customer)
Assalam-o-Alaikum {{1}}!

Thank you for shopping with NAZ & CO. Your order has been successfully received.

Order ID: {{2}}
Products: {{3}}
Quantity: {{4}}
Subtotal: Rs. {{5}}
Delivery Charges: Rs. {{6}}
Total Amount: Rs. {{7}}
Payment Method: {{8}}

Please reply YES to confirm your order or contact us if any details need correction.

Thank you for choosing NAZ & CO.

## nz_order_confirmed  — status → confirmed
Dear {{1}},

Your NAZ & CO order #{{2}} has been confirmed successfully. We are preparing your parcel.

Estimated delivery: 2–4 business days.

Thank you for shopping with us.

## nz_order_packed  — status → packed
Dear {{1}},

Your order #{{2}} has been carefully packed and is ready for dispatch.

We will share your tracking details once your parcel has been dispatched.

## nz_order_dispatched  — status → shipped
Dear {{1}},

Your NAZ & CO order has been dispatched.

Order ID: {{2}}
Courier: {{3}}
Tracking Number: {{4}}
Tracking Link: {{5}}
Remaining Payable Amount: Rs. {{6}}

Please remain available on your contact number.

## nz_out_for_delivery  — status → out_for_delivery
Dear {{1}},

Your order #{{2}} is out for delivery.

Remaining Payable Amount: Rs. {{3}}

Please keep your phone available for the courier rider.

## nz_order_delivered  — status → delivered
Dear {{1}},

Your NAZ & CO order #{{2}} has been delivered.

Thank you for shopping with us. We hope you love your purchase.

If you need any assistance, please contact us.

## nz_order_cancelled  — status → cancelled (reason = the note typed when cancelling)
Dear {{1}},

Your order #{{2}} has been cancelled.

Reason: {{3}}

Please contact us if you need further assistance.

## nz_delivery_failed  — sent by an admin from the order page after the courier reports it
Dear {{1}},

The courier could not deliver your order #{{2}}.

Please contact us to confirm your availability so we can assist with another delivery attempt.

## nz_return_received  — sent by an admin from the order page after a return request
Dear {{1}},

We have received your return request for order #{{2}}.

We will review your request according to our return policy and contact you with the next steps.

## nz_payment_received  — payment → advance_paid / paid on an online-payment order
Dear {{1}},

Your payment of Rs. {{2}} for order #{{3}} has been received and verified.

Thank you for shopping with NAZ & CO.

## nz_owner_new_order  — new order (to whatsapp_config.owner_phone, a different number from the sender)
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

## Rules built in
- Customer messages only for orders whose customer ticked the WhatsApp updates box at checkout (`customer.whatsappUpdates`). Older orders never get messages.
- Remaining payable = 0 if paid, total − advance if the advance is verified, otherwise the total.
- One message per order + event + number (database unique key). Up to 3 tries, then it stays "failed" for a manual Resend.
- pg_cron wakes the sender every 5 minutes on the server, so it works with every PC and browser closed.
- The ntfy push to the owner's phone is unchanged.

## Switching it on (after the templates are approved)
1. Apply the migration (SQL editor or `npx supabase db push`). Nothing is sent while `enabled = false`.
2. Edge Function secrets (Supabase → Edge Functions → Secrets), typed by the owner: `WA_TOKEN` (System User token with whatsapp_business_messaging), `WA_PHONE_NUMBER_ID=1365300939999251`, `WA_VERIFY_TOKEN`, `WA_APP_SECRET`.
3. Deploy `supabase/functions/whatsapp-notify` (JWT verification off, see `supabase/config.toml`).
4. Meta app → WhatsApp → Configuration → Webhook: `https://xtvpowixbcfvqihygbxi.supabase.co/functions/v1/whatsapp-notify`, same verify token, subscribe to `messages`.
5. `update public.whatsapp_config set function_url = 'https://xtvpowixbcfvqihygbxi.supabase.co/functions/v1/whatsapp-notify', owner_phone = '<owner's second number>' where id = 1;`
6. Test with an authorised test order, then on approval: `update public.whatsapp_config set enabled = true where id = 1;`
