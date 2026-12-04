-- A monthly expense remembers the last month it was copied to, so the daily job only adds new
-- months: a copy the owner deleted (a skipped month) or moved doesn't come back.
alter table expenses add column if not exists repeat_through date;
update expenses e set repeat_through = (
  select max(date_trunc('month', c.day))::date from expenses c where c.series_id = e.id)
where e.repeat_monthly and e.series_id = e.id;
