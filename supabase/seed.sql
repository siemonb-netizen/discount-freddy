-- OPTIONEEL: fictieve testpromoties. Niet gebruiken op de echte site.

insert into promotions (supermarket_id, product, category, promo_type, regular_price, promo_price, unit, valid_from, valid_until)
select s.id, v.product, v.category, v.promo_type, v.regular, v.promo, v.unit, current_date, current_date + 6
from (values
  ('Colruyt',      'Koffiebonen 1 kg',          'Ontbijt',   '-40%',              14.99,  8.99, 'per kg'),
  ('Delhaize',     'Kipfilet',                  'Vlees',     '2de aan halve prijs', 11.98, 8.99, 'per 2 x 500 g'),
  ('Aldi',         'Halfvolle melk 6 x 1 L',    'Zuivel',    'Weekpromo',          6.54,  4.99, 'per pak'),
  ('Lidl',         'Aardbeien 500 g',           'Fruit',     '-50%',               3.99,  1.99, 'per doos'),
  ('Carrefour',    'Waspoeder 40 wasbeurten',   'Huishouden','1+1 gratis',        25.98, 12.99, 'per 2 stuks'),
  ('Albert Heijn', 'Pindakaas 600 g',           'Ontbijt',   '-25%',               3.79,  2.84, 'per pot'),
  ('Colruyt',      'Frisdrank cola 6 x 1,5 L',  'Dranken',   '3+3 gratis',        11.94,  5.97, 'per pak'),
  ('Lidl',         'Gemalen rundsvlees 1 kg',   'Vlees',     '-30%',               9.99,  6.99, 'per kg'),
  ('Delhaize',     'Gouda jong belegen 500 g',  'Zuivel',    '-20%',               6.49,  5.19, 'per stuk'),
  ('Aldi',         'Bananen 1 kg',              'Fruit',     'Prijsdaler',         1.89,  1.49, 'per kg')
) as v(store, product, category, promo_type, regular, promo, unit)
join supermarkets s on s.name = v.store;
