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
begin;
alter table chat add column if not exists introduction boolean default false;
alter table bookings add column if not exists handed_at timestamptz;
alter table bookings add column if not exists breakdown jsonb;
alter table cars add column if not exists hourly int;
alter table cars add column if not exists daytime int;
alter table cars add column if not exists nightly int;
update cars set hourly=ceil(price*.10),daytime=ceil(price*.65),nightly=ceil(price*.55) where hourly is null;
create table if not exists alerts(
 id bigserial primary key, recipient uuid not null references users, booking uuid references bookings,
 kind text not null, message_id bigint references chat, created timestamptz default now(), seen boolean default false
);
create index if not exists recipient_alerts on alerts(recipient,id desc);
create or replace function push_alert() returns trigger language plpgsql as $$
begin
 perform pg_notify('sss_alerts',new.id::text);
 return new;
end $$;
create or replace trigger alert_event after insert on alerts for each row execute function push_alert();
create or replace function booking_alert() returns trigger language plpgsql as $$
begin
 if new.status is distinct from old.status then
  if new.status in ('requested','cancelled','expired') then
   insert into alerts(recipient,booking,kind) select id,new.id,new.status from users where admin;
  end if;
  if new.status<>'requested' then
   insert into alerts(recipient,booking,kind) values(new.customer,new.id,new.status);
  end if;
 end if;
 return new;
end $$;
create or replace trigger booking_alert_event after insert or update on bookings for each row execute function booking_alert();
create or replace function chat_alert() returns trigger language plpgsql as $$
declare owner_id uuid;
begin
 select customer into owner_id from bookings where id=new.booking;
 if new.sender=owner_id then
  insert into alerts(recipient,booking,kind,message_id) select id,new.booking,'message',new.id from users where admin;
 else
  insert into alerts(recipient,booking,kind,message_id) values(owner_id,new.booking,'reply',new.id);
 end if;
 return new;
end $$;
create or replace trigger chat_alert_event after insert on chat for each row when (not new.introduction) execute function chat_alert();
create or replace function doc_alert() returns trigger language plpgsql as $$
begin
 insert into alerts(recipient,booking,kind) select id,new.booking,'documents' from users where admin;
 return new;
end $$;
create or replace trigger doc_alert_event after insert or update on documents for each row when (new.kind='identity') execute function doc_alert();
commit;
