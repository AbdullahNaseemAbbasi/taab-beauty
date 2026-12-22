-- Emergency undo for 20261223000001_cash_on_delivery.sql. Not a migration: run it by hand only if needed.
-- New orders ask for the 50% advance again and the FAQs get their earlier text (saved from the live store
-- on 23 December 2026). Orders are not touched. The database functions stay: with cod_enabled off they
-- follow the advance rules as before.
begin;
update public.settings set value = value || '{"cod_enabled": false, "advance_percent": 50}'::jsonb where key = 'payments';
update public.faqs set question = 'Do you offer cash on delivery?', answer = 'Not for the full amount. You pay {advancePercent} in advance to confirm the order and the remaining {balancePercent} to the courier when it arrives.', active = true where question = 'Do you offer cash on delivery?';
update public.faqs set question = 'How do I pay the advance?', answer = 'Place your order, then send the advance by one of the methods shown at checkout ({methods}) to the account on your order page, and share the receipt on WhatsApp with your order number. Your order is confirmed as soon as we see the payment.', active = true where question = 'Can I pay online instead?';
update public.faqs set question = 'What if I do not pay the advance?', answer = 'We hold your items for {holdHours}. If the advance has not arrived by then, the order is cancelled automatically and nothing is owed.', active = true where question = 'What if I do not pay the advance?';
update public.faqs set question = 'Will I get my advance back if I cancel?', answer = 'Yes. If you cancel before the order is dispatched, the advance is refunded in full within 3 working days. The Payment policy explains what happens after dispatch.', active = true where question = 'What if I paid online and then cancel?';
update public.faqs set question = 'Is it safe to pay in advance?', answer = 'Pay only into the account shown on this website, and keep your receipt. We never ask for a card PIN, a one-time password or your wallet password.', active = true where question = 'Is it safe to pay online?';
update public.faqs set question = 'How long does delivery take?', answer = 'Orders are dispatched once the advance is received: the same day if it arrives before 2pm, otherwise the next working day. Karachi deliveries arrive the next business day. Lahore, Islamabad and other major cities take 2 to 3 business days; remote areas can take up to 5.', active = true where question = 'How long does delivery take?';
commit;
