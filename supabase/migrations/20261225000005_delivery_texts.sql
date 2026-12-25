-- Naz & CO · delivery texts kept in the database: no more free delivery (25 Dec 2026).
-- {fee} is filled in by the website from settings.shipping.shipping_fee.
begin;
update public.faqs
   set answer = 'Delivery is {fee} anywhere in Karachi, however many items you order. Out of Karachi, we will tell you the delivery charges when you share your address. We message or call you before we send your parcel.'
 where question = 'How much is delivery?';
update public.bundles set description = replace(description, ' Free delivery.', '') where description like '% Free delivery.';
commit;