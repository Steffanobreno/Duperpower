-- Reports dashboard: the monthly revenue goal, the business's expenses (with the invoice photo,
-- and monthly repeats such as insurance), how many times the booking page was opened each day
-- (a number per day, nothing about who), and the owner's list of expense categories.
create table if not exists business_goals (
  business_id uuid not null references businesses(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  revenue_cents int not null check (revenue_cents >= 0),
  primary key (business_id, month)
);
alter table business_goals enable row level security;

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  day date not null,
  amount_cents int not null check (amount_cents > 0),
  category text not null check (char_length(category) between 1 and 60),
  payee text check (char_length(payee) <= 80),
  note text check (char_length(note) <= 500),
  receipt bytea check (octet_length(receipt) <= 5000000),
  receipt_type text,
  repeat_monthly boolean not null default false,
  series_id uuid,
  created_by uuid references staff(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists expenses_business_day on expenses (business_id, day);
create unique index if not exists expenses_series_month on expenses (series_id, ((extract(year from day) * 12 + extract(month from day))::int)) where series_id is not null;
alter table expenses enable row level security;

create table if not exists booking_page_views (
  business_id uuid not null references businesses(id) on delete cascade,
  day date not null,
  views int not null default 0,
  primary key (business_id, day)
);
alter table booking_page_views enable row level security;

alter table option_lists drop constraint if exists option_lists_kind_check;
alter table option_lists add constraint option_lists_kind_check check (kind in
  ('client_tag','referral_source','coat_type','behavior','vaccine','breed','expense_category'));

insert into option_lists (business_id, kind, label, sort_order)
select b.id, 'expense_category', c.label, c.n
from businesses b
cross join (values ('Fuel', 0), ('Insurance', 1), ('Vehicle maintenance', 2), ('Supplies', 3), ('Phone & software', 4), ('Other', 5)) as c(label, n)
where not exists (select 1 from option_lists o where o.business_id = b.id and o.kind = 'expense_category')
on conflict do nothing;
