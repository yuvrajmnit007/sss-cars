begin;
create extension if not exists btree_gist;
create table if not exists users(id uuid primary key default gen_random_uuid(),name text not null,email text unique not null,password text not null,admin boolean default false);
create table if not exists cars(id uuid primary key default gen_random_uuid(),name text unique not null,kind text,fuel text,gear text,seats int,price int,deposit int,state text default 'available',images text[]);
create table if not exists photos(id uuid primary key default gen_random_uuid(),data bytea);
create table if not exists bookings(
 id uuid primary key default gen_random_uuid(), customer uuid references users, car uuid references cars,
 start_at timestamptz,end_at timestamptz,expires timestamptz default now()+interval '15 minutes',
 status text default 'requested', rent int, notes text
);
alter table cars add column if not exists units integer not null default 1 check(units between 1 and 50);
alter table bookings add column if not exists unit integer not null default 1;
alter table bookings add column if not exists phone text;
alter table bookings add column if not exists requested_at timestamptz;
update bookings set requested_at=expires-interval '15 minutes' where requested_at is null;
alter table bookings alter column requested_at set default now();
alter table bookings alter column status set default 'requested';
do $$
declare legacy text;
begin
 if not exists(select 1 from pg_constraint where conrelid='bookings'::regclass and conname='unit_calendar') then
  select conname into legacy from pg_constraint where conrelid='bookings'::regclass and contype='x';
  if legacy is not null then execute format('alter table bookings drop constraint %I',legacy); end if;
  drop index if exists single_trip;
  alter table bookings add constraint unit_calendar exclude using gist(car with =,unit with =,tstzrange(start_at,end_at) with &&) where(status in ('paid','approved','active'));
 end if;
end $$;
create unique index if not exists single_unit_trip on bookings(car,unit) where status='active';
create table if not exists chat(id bigserial primary key,booking uuid not null references bookings, sender uuid not null references users, body text not null,created timestamptz default now(),seen boolean default false);
create index if not exists threads on chat(booking,id);
create index if not exists mine on bookings(customer);
create table if not exists documents(booking uuid references bookings,kind text,data bytea,primary key(booking,kind));
create table if not exists outbox(id bigserial primary key,booking uuid,customer uuid,status text,sent boolean default false,created timestamptz default now());
create table if not exists inbox(id bigint primary key,customer uuid,booking uuid,status text,created timestamptz,emailed boolean default false);
create or replace function enqueue() returns trigger language plpgsql as $$
begin
 if new.status is distinct from old.status then
 insert into outbox(booking,customer,status) values(new.id,new.customer,new.status);
 end if;
 return new;
end $$;
create or replace trigger booking_event after insert or update on bookings for each row execute function enqueue();

alter table users add column if not exists phone text;
alter table inbox add column if not exists sms_sent boolean default false;
alter table inbox add column if not exists sms_attempt timestamptz;
alter table inbox add column if not exists email_attempt timestamptz;
create index if not exists pending_events on outbox(id) where not sent;
create index if not exists customer_messages on inbox(customer,id);
commit;
