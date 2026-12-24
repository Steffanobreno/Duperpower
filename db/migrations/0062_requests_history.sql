-- Booking requests keep their answer, and a first-time requester is not a client until accepted.

-- When the request was answered, and how. Filled by the trigger below, once, whatever screen the
-- answer came from. Requests answered before this migration stay empty: their date was never kept.
alter table appointments add column if not exists decided_at timestamptz;
alter table appointments add column if not exists decision text
  check (decision in ('accepted', 'declined', 'withdrawn')); -- withdrawn: the client cancelled it first

-- True from a new person's online request until one of their visits is accepted or booked. Kept out
-- of Clients, counts and marketing meanwhile. Existing clients stay as they are.
alter table clients add column if not exists provisional boolean not null default false;

create or replace function app_record_decision() returns trigger
language plpgsql as $$
begin
  new.decided_at := now();
  new.decision := case when new.status = 'declined' then 'declined'
                       when new.status in ('cancelled', 'no_show') then 'withdrawn'
                       else 'accepted' end;
  return new;
end
$$;
drop trigger if exists record_decision on appointments;
create trigger record_decision before update of status on appointments
  for each row when (old.status = 'requested' and new.status <> 'requested' and old.decided_at is null)
  execute function app_record_decision();

-- A visit that is really on makes its client an active one: a first-time requester joins the
-- clients, and an inactive client comes back when their online request is accepted (not when it's
-- only asked for: declining must leave them as they were).
create or replace function app_activate_client() returns trigger
language plpgsql as $$
declare
  asked boolean := new.source = 'online' and (tg_op = 'INSERT' or old.status = 'requested');
begin
  update clients set provisional = false,
                     archived_at = case when asked then null else archived_at end
  where id = new.client_id and (provisional or (asked and archived_at is not null));
  return null;
end
$$;
drop trigger if exists activate_client on appointments;
create trigger activate_client after insert or update of status on appointments
  for each row when (new.status in ('unconfirmed', 'confirmed', 'en_route', 'in_progress', 'completed'))
  execute function app_activate_client();
