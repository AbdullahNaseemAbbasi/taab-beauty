-- Electronics were saved under the brand "3Q Beauty". This gives each one the brand printed on its
-- own packaging. Names, prices, stock, photos and descriptions are not touched, and only products
-- still marked "3Q Beauty" change, so running it twice or after a manual correction is harmless.
begin;

insert into public.brands (id, name) values
  ('faster', 'FASTER'), ('login', 'LOGIN'), ('airox', 'AIROX'), ('apz', 'APZ'), ('apple', 'Apple')
on conflict (id) do nothing;

update public.products
   set brand_id = lower(split_part(name, ' ', 1))
 where brand_id = '3q-beauty' and category_id = 'electronics'
   and split_part(name, ' ', 1) in ('FASTER', 'LOGIN', 'AIROX', 'APZ', 'Apple');

-- The box of the P9 Pro Max headphones shows no brand, so none is claimed.
update public.products
   set brand_id = null
 where sku = 'NZ-0511' and brand_id = '3q-beauty' and category_id = 'electronics';

commit;
