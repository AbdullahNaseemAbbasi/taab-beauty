-- Removes "100% original" style claims from the three Apple accessories, because the store has no proof
-- of authenticity on file, and makes the warranty FAQ follow each product's own warranty text.
-- Prices, stock, photos, SKUs and product addresses are not touched. Safe to run twice.
begin;

update public.products set
  name = 'Apple 35W USB-C Power Adapter',
  description = 'A compact 35W USB-C power adapter in its retail box. It fast-charges compatible iPhone models, and also charges iPad, AirPods and Apple Watch with the right USB-C cable (cable not included).',
  benefits = array['35W USB-C Power Delivery fast charging', 'Works with iPhone, iPad, AirPods and Apple Watch (with the right USB-C cable)', 'Compact, lightweight design'],
  tags = array['apple 35w charger', 'apple adapter', 'iphone fast charger', 'usb-c power adapter', 'iphone 16 charger', 'apple charger pakistan'],
  size = '1 x 35W USB-C Power Adapter (retail box)'
where sku = 'NZ-0512' and name like 'Apple 35W%';

update public.products set
  name = 'Apple 20W USB-C Power Adapter, UK 3-Pin',
  description = 'A 20W USB-C power adapter with a UK 3-pin folding plug, in its retail box. It fast-charges iPhone 8 and later and works with iPad, AirPods and Apple Watch using the right USB-C cable (cable not included). The folding pins make it slim and easy to carry in a bag or pocket.',
  benefits = array['20W USB-C Power Delivery fast charging', 'UK 3-pin plug with folding pins, fits Pakistani 3-pin sockets', 'Works with iPhone 8 and later, iPad, AirPods and Apple Watch (with the right USB-C cable)'],
  tags = array['apple 20w charger', 'apple adapter', 'iphone fast charger', 'usb-c power adapter', '3 pin apple charger', 'apple charger pakistan'],
  size = '1 x 20W USB-C Power Adapter (retail box)'
where sku = 'NZ-0513' and name like 'Apple 20W%';

update public.products set
  name = 'Apple USB-C to Lightning Cable 1m',
  description = 'A 1 metre USB-C to Lightning cable in its retail box. Connect an iPhone, iPad or AirPods with a Lightning port to a USB-C power adapter to charge, or to a USB-C Mac or PC to sync.',
  benefits = array['Supports iPhone fast charging with a USB-C power adapter (18W or higher)', 'Charge and sync iPhone, iPad and AirPods with Lightning port', '1 metre length', 'Works with Mac and PC USB-C ports for syncing'],
  tags = array['apple cable', 'usb-c to lightning', 'iphone fast charging cable', 'apple lightning cable', 'iphone charger cable pakistan'],
  size = '1 x USB-C to Lightning Cable, 1 m (retail box)'
where sku = 'NZ-0514' and name like 'Apple USB-C to Lightning%';

update public.faqs set
  answer = 'Only where the product page says so. If a product has a warranty, its period and terms are written on that page. If an item with a warranty develops a fault within that period, message us on WhatsApp with your order number and a short video of the problem.'
where question = 'Do appliances and gadgets come with a warranty?';

commit;
