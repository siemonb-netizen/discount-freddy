-- Discount Freddy: database-schema voor Supabase
-- Plak dit in Supabase > SQL Editor en klik "Run".

create table if not exists supermarkets (
  id          bigint generated always as identity primary key,
  name        text not null unique,
  website     text,
  color       text default '#444444'
);

create table if not exists promotions (
  id              bigint generated always as identity primary key,
  supermarket_id  bigint not null references supermarkets(id) on delete cascade,
  product         text not null,
  category        text,
  promo_type      text,                 -- bv. '1+1 gratis', '-30%', '2de aan halve prijs'
  regular_price   numeric(10,2) not null check (regular_price > 0),
  promo_price     numeric(10,2) not null check (promo_price >= 0),
  unit            text,                 -- bv. 'per kg', 'per stuk'
  valid_from      date not null default current_date,
  valid_until     date not null,
  url             text,
  external_id     text,                 -- id van de bron, voor dagelijkse upsert
  source          text not null default 'manual',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (supermarket_id, external_id)
);

-- Logboek van de dagelijkse update, één rij per bron per run
create table if not exists scrape_runs (
  id          bigint generated always as identity primary key,
  source      text not null,
  started_at  timestamptz not null default now(),
  ok          boolean not null,
  found       int not null default 0,
  error       text
);

create index if not exists promotions_valid_idx on promotions (valid_until);

-- Ranking: alle promoties met korting %; de website filtert op de gekozen dag
create or replace view promotion_ranking
with (security_invoker = true) as
select
  p.id,
  p.product,
  p.category,
  p.promo_type,
  p.regular_price,
  p.promo_price,
  p.unit,
  p.valid_from,
  p.valid_until,
  p.url,
  s.name  as supermarket,
  s.color as supermarket_color,
  round((1 - p.promo_price / p.regular_price) * 100, 1) as discount_pct,
  (p.regular_price - p.promo_price)                      as savings
from promotions p
join supermarkets s on s.id = p.supermarket_id
order by discount_pct desc, savings desc;

-- Iedereen mag lezen; schrijven alleen via het Supabase-dashboard (service role)
alter table supermarkets enable row level security;
alter table promotions   enable row level security;
alter table scrape_runs  enable row level security;  -- geen publieke policy: enkel service role

drop policy if exists "public read supermarkets" on supermarkets;
create policy "public read supermarkets" on supermarkets for select using (true);

drop policy if exists "public read promotions" on promotions;
create policy "public read promotions" on promotions for select using (true);

-- Rechten (expliciet, ook als Supabase dat niet automatisch doet)
grant usage on schema public to anon, authenticated, service_role;
grant select on supermarkets, promotions, promotion_ranking to anon, authenticated;
grant all on supermarkets, promotions, scrape_runs to service_role;
grant select on promotion_ranking to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Supermarkten
insert into supermarkets (name, website, color) values
  ('Colruyt',      'https://www.colruyt.be',      '#e2001a'),
  ('Delhaize',     'https://www.delhaize.be',     '#d2232a'),
  ('Aldi',         'https://www.aldi.be',         '#00205b'),
  ('Lidl',         'https://www.lidl.be',         '#0050aa'),
  ('Carrefour',    'https://www.carrefour.be',    '#004e9f'),
  ('Albert Heijn', 'https://www.ah.be',           '#00a0e2')
on conflict (name) do nothing;
