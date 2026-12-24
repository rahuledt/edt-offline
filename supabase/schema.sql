-- ============================================================
-- EDT Display — database setup
-- Paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run again (it only creates what's missing).
-- ============================================================

-- ---------- who may use the dashboard ----------
create table if not exists public.staff (
  email text primary key,
  created_at timestamptz not null default now()
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------- stores ----------
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- uploaded videos & images ----------
create table if not exists public.media (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('video', 'image')),
  url text not null,
  storage_path text,
  size bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- products (Shopify + your edits) ----------
-- sh_* columns are overwritten by "Sync from Shopify".
-- title / tagline / price / image_url / description are YOUR overrides:
-- leave them empty to use the Shopify value.
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'shopify' check (source in ('shopify', 'manual')),
  shopify_id bigint unique,
  handle text,
  sh_title text,
  sh_price numeric,
  sh_compare_at numeric,
  sh_image text,
  sh_images jsonb not null default '[]',
  sh_description text,
  sh_synced_at timestamptz,
  title text,
  tagline text,
  price numeric,
  image_url text,
  description text,
  bullets jsonb not null default '[]',
  video_id uuid references public.media(id) on delete set null,
  active boolean not null default false,
  sort int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- devices (TVs and tablets) ----------
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  secret_hash text not null,
  channel_key text not null default replace(gen_random_uuid()::text, '-', ''),
  booth_key text not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  pair_code text unique,
  claimed boolean not null default false,
  name text,
  role text check (role in ('tv', 'tablet')),
  store_id uuid references public.stores(id) on delete set null,
  linked_tv_id uuid references public.devices(id) on delete set null,
  config jsonb not null default '{}',
  status jsonb not null default '{}',
  app_version text,
  user_agent text,
  last_seen timestamptz,
  config_rev timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists devices_store_idx on public.devices(store_id);

-- ---------- anime portraits ----------
create table if not exists public.portraits (
  id uuid primary key default gen_random_uuid(),
  tv_id uuid references public.devices(id) on delete cascade,
  store_id uuid references public.stores(id) on delete set null,
  source text not null default 'tablet' check (source in ('tablet', 'phone')),
  url text not null,
  storage_path text,
  created_at timestamptz not null default now()
);
create index if not exists portraits_tv_idx on public.portraits(tv_id, created_at desc);

-- ---------- timestamps ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Devices: bump config_rev only when something the device must reload changes
-- (not on every heartbeat).
create or replace function public.devices_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if (new.name, new.role, new.store_id, new.linked_tv_id, new.config, new.claimed, new.booth_key)
     is distinct from
     (old.name, old.role, old.store_id, old.linked_tv_id, old.config, old.claimed, old.booth_key) then
    new.config_rev := now();
  end if;
  return new;
end $$;

drop trigger if exists stores_touch on public.stores;
create trigger stores_touch before update on public.stores for each row execute function public.touch_updated_at();
drop trigger if exists media_touch on public.media;
create trigger media_touch before update on public.media for each row execute function public.touch_updated_at();
drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products for each row execute function public.touch_updated_at();
drop trigger if exists devices_touch on public.devices;
create trigger devices_touch before update on public.devices for each row execute function public.devices_touch();

-- ---------- security: staff only ----------
-- Devices never read the database directly; they go through the Vercel API,
-- which checks each device's secret.
alter table public.staff enable row level security;
alter table public.stores enable row level security;
alter table public.media enable row level security;
alter table public.products enable row level security;
alter table public.devices enable row level security;
alter table public.portraits enable row level security;

drop policy if exists staff_self on public.staff;
create policy staff_self on public.staff for select to authenticated using (public.is_staff());

drop policy if exists staff_all on public.stores;
create policy staff_all on public.stores for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists staff_all on public.media;
create policy staff_all on public.media for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists staff_all on public.products;
create policy staff_all on public.products for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists staff_all on public.devices;
create policy staff_all on public.devices for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists staff_all on public.portraits;
create policy staff_all on public.portraits for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- ---------- file storage ----------
insert into storage.buckets (id, name, public) values ('media', 'media', true) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('portraits', 'portraits', true) on conflict (id) do nothing;

drop policy if exists media_staff_write on storage.objects;
create policy media_staff_write on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_staff());
drop policy if exists media_staff_update on storage.objects;
create policy media_staff_update on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.is_staff());
drop policy if exists media_staff_delete on storage.objects;
create policy media_staff_delete on storage.objects for delete to authenticated
  using (bucket_id in ('media', 'portraits') and public.is_staff());

-- ---------- live dashboard ----------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'devices') then
    alter publication supabase_realtime add table public.devices;
  end if;
end $$;

-- ---------- add yourself as staff ----------
-- Change the email, then run this line (once per person who should use the dashboard):
-- insert into public.staff (email) values ('you@edtworld.com') on conflict do nothing;

-- ---------- change detector for devices (products/media edits) ----------
create or replace function public.content_rev() returns text
language sql stable as $$
  select coalesce((select max(updated_at)::text || '#' || count(*)::text from public.products), '-')
      || '|' ||
         coalesce((select max(updated_at)::text || '#' || count(*)::text from public.media), '-');
$$;

-- ---------- lock down helper functions ----------
revoke execute on function public.is_staff() from anon, public;
grant execute on function public.is_staff() to authenticated;
revoke execute on function public.content_rev() from anon, authenticated, public;

-- ============================================================
-- v2 · video library, loops, SUKI hair tests
-- ============================================================
alter table public.media add column if not exists source text not null default 'upload';
alter table public.media drop constraint if exists media_source_check;
alter table public.media add constraint media_source_check check (source in ('upload', 'instagram', 'website', 'link'));
alter table public.media add column if not exists external_id text;
alter table public.media add column if not exists thumb_url text;
alter table public.media add column if not exists credit text;
alter table public.media add column if not exists caption text;
alter table public.media add column if not exists permalink text;
alter table public.media add column if not exists duration numeric;
alter table public.media add column if not exists width int;
alter table public.media add column if not exists height int;
alter table public.media add column if not exists product_ids uuid[] not null default '{}';
alter table public.media add column if not exists hidden boolean not null default false;
create unique index if not exists media_external_idx on public.media(external_id) where external_id is not null;
create index if not exists media_products_idx on public.media using gin(product_ids);

create table if not exists public.loops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mode text not null default 'curated' check (mode in ('curated', 'assorted')),
  video_ids uuid[] not null default '{}',
  product_ids uuid[] not null default '{}',
  per_product int not null default 3 check (per_product between 1 and 50),
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists loops_touch on public.loops;
create trigger loops_touch before update on public.loops for each row execute function public.touch_updated_at();
alter table public.loops enable row level security;
drop policy if exists staff_all on public.loops;
create policy staff_all on public.loops for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

create table if not exists public.hair_tests (
  id uuid primary key default gen_random_uuid(),
  store_id uuid references public.stores(id) on delete set null,
  device_id uuid references public.devices(id) on delete set null,
  answers jsonb not null default '{}',
  readings jsonb not null default '{}',
  routine jsonb not null default '{}',
  image_paths text[] not null default '{}',
  images_deleted boolean not null default false,
  name text,
  phone text,
  consent boolean not null default false,
  lead_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists hair_tests_store_idx on public.hair_tests(store_id, created_at desc);
create index if not exists hair_tests_device_idx on public.hair_tests(device_id);
alter table public.hair_tests enable row level security;
drop policy if exists staff_read on public.hair_tests;
create policy staff_read on public.hair_tests for select to authenticated using ((select public.is_staff()));
drop policy if exists staff_delete on public.hair_tests;
create policy staff_delete on public.hair_tests for delete to authenticated using ((select public.is_staff()));

insert into storage.buckets (id, name, public) values ('hairtests', 'hairtests', false) on conflict (id) do nothing;

create or replace function public.content_rev() returns text
language sql stable set search_path = public as $$
  select coalesce((select max(updated_at)::text || '#' || count(*)::text from public.products), '-')
      || '|' ||
         coalesce((select max(updated_at)::text || '#' || count(*)::text from public.media), '-')
      || '|' ||
         coalesce((select max(updated_at)::text || '#' || count(*)::text from public.loops), '-');
$$;
revoke execute on function public.content_rev() from anon, authenticated, public;

-- ============================================================
-- v3 · look & text, product photos, videos per store, team attendance
-- ============================================================
alter table public.stores add column if not exists appearance jsonb not null default '{}';
create table if not exists public.app_settings (
  id int primary key default 1 check (id = 1),
  appearance jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict do nothing;
drop trigger if exists app_settings_touch on public.app_settings;
create trigger app_settings_touch before update on public.app_settings for each row execute function public.touch_updated_at();
alter table public.app_settings enable row level security;
drop policy if exists staff_all on public.app_settings;
create policy staff_all on public.app_settings for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
alter table public.products add column if not exists gallery jsonb not null default '[]';
alter table public.media add column if not exists store_ids uuid[] not null default '{}';

create table if not exists public.promoters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  store_id uuid references public.stores(id) on delete set null,
  pin_hash text not null,
  shift_start text,
  active boolean not null default true,
  failed_pins int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists promoters_store_idx on public.promoters(store_id);
drop trigger if exists promoters_touch on public.promoters;
create trigger promoters_touch before update on public.promoters for each row execute function public.touch_updated_at();
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  promoter_id uuid not null references public.promoters(id) on delete cascade,
  store_id uuid references public.stores(id) on delete set null,
  device_id uuid references public.devices(id) on delete set null,
  kind text not null check (kind in ('in', 'out')),
  photo_path text,
  created_at timestamptz not null default now()
);
create index if not exists attendance_promoter_idx on public.attendance(promoter_id, created_at desc);
create index if not exists attendance_store_idx on public.attendance(store_id, created_at desc);
create index if not exists attendance_device_idx on public.attendance(device_id);
alter table public.promoters enable row level security;
alter table public.attendance enable row level security;
drop policy if exists staff_all on public.promoters;
create policy staff_all on public.promoters for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
drop policy if exists staff_all on public.attendance;
create policy staff_all on public.attendance for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
insert into storage.buckets (id, name, public) values ('attendance', 'attendance', false) on conflict (id) do nothing;
drop policy if exists attendance_staff_read on storage.objects;
create policy attendance_staff_read on storage.objects for select to authenticated using (bucket_id = 'attendance' and (select public.is_staff()));
drop policy if exists attendance_staff_delete on storage.objects;
create policy attendance_staff_delete on storage.objects for delete to authenticated using (bucket_id = 'attendance' and (select public.is_staff()));

create or replace function public.content_rev() returns text
language sql stable set search_path = public as $$
  select coalesce((select max(updated_at)::text || '#' || count(*)::text from public.products), '-')
      || '|' || coalesce((select max(updated_at)::text || '#' || count(*)::text from public.media), '-')
      || '|' || coalesce((select max(updated_at)::text || '#' || count(*)::text from public.loops), '-')
      || '|' || coalesce((select max(updated_at)::text from public.stores), '-')
      || '|' || coalesce((select updated_at::text from public.app_settings where id = 1), '-');
$$;
revoke execute on function public.content_rev() from anon, authenticated, public;

-- v3.1 · test reports per product: [{id,title,lab,date,pdf,pages[]}]
alter table public.products add column if not exists reports jsonb not null default '[]';

-- ============================================================
-- v4 · insights, offers, send-to-phone leads, compare, reviews
-- ============================================================
alter table public.products
  add column if not exists sh_rating numeric,
  add column if not exists sh_review_count int,
  add column if not exists sh_reviews jsonb not null default '[]',
  add column if not exists hidden_reviews text[] not null default '{}',
  add column if not exists specs jsonb not null default '[]',
  add column if not exists compare_label text;
-- (offers, leads, events tables, content_rev() with offers, and insights() — see migration insights_offers_compare_reviews)

-- ============================================================
-- v5 · promoter targets, daily sales reports, leave / week off, store transfers, check-in location
-- (full SQL: migration promoter_sales_leave_transfers)
-- ============================================================
alter table public.promoters add column if not exists target_type text not null default 'units', add column if not exists target_value numeric;
alter table public.attendance add column if not exists lat double precision, add column if not exists lng double precision, add column if not exists accuracy_m int;
-- tables: daily_reports (one per promoter per day), leave_requests, promoter_transfers — staff-only RLS

-- v5.1 · a promoter's target for one month (migration promoter_targets_per_month): promoter_targets(promoter_id, month 'YYYY-MM', target_type, target_value)

-- ---------------------------------------------------------------------------
-- Change history: who changed what in the dashboard (Dashboard → Change history)
-- Direct edits by a signed-in person are logged by triggers; server actions
-- (screen commands, Shopify sync) are logged by api/admin.js.
create table if not exists public.change_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor text,
  table_name text not null,
  row_id text,
  row_label text,
  action text not null,
  changes jsonb
);
create index if not exists change_log_at on public.change_log (at desc);
create index if not exists change_log_row on public.change_log (table_name, row_id);
alter table public.change_log enable row level security;
create policy staff_read on public.change_log for select using ((select is_staff()));

create or replace function public.short_val(v jsonb) returns jsonb language sql immutable as $$
  select case when v is null then null
              when length(v::text) > 300 then to_jsonb(left(v::text, 297) || '…')
              else v end
$$;

create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  email text := lower(nullif(coalesce(auth.jwt() ->> 'email', ''), ''));
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  diff jsonb := '{}'::jsonb;
  k text; sk text;
  skip text[] := array['updated_at','created_at','last_seen','status','app_version','channel_key','secret_hash','device_secret','booth_key','pair_code','rev'];
begin
  if email is null then return null; end if;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      continue when k = any(skip);
      if (o -> k) is distinct from (n -> k) then
        if jsonb_typeof(o -> k) = 'object' and jsonb_typeof(n -> k) = 'object' then
          for sk in select jsonb_object_keys((o -> k) || (n -> k)) loop
            if (o -> k -> sk) is distinct from (n -> k -> sk) then
              diff := diff || jsonb_build_object(k || '.' || sk, jsonb_build_object('from', short_val(o -> k -> sk), 'to', short_val(n -> k -> sk)));
            end if;
          end loop;
        else
          diff := diff || jsonb_build_object(k, jsonb_build_object('from', short_val(o -> k), 'to', short_val(n -> k)));
        end if;
      end if;
    end loop;
    if diff = '{}'::jsonb then return null; end if;
  end if;
  insert into change_log (actor, table_name, row_id, row_label, action, changes)
  values (email, tg_table_name, r ->> 'id',
          coalesce(r ->> 'name', r ->> 'title', r ->> 'label', r ->> 'email', r ->> 'key'),
          lower(tg_op), case when tg_op = 'UPDATE' then diff end);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['products','offers','loops','media','stores','devices','app_settings','staff','promoters','promoter_targets','promoter_transfers','leave_requests'] loop
    execute format('drop trigger if exists log_change on public.%I', t);
    execute format('create trigger log_change after insert or update or delete on public.%I for each row execute function public.log_change()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Promoter sign-ins (migration promoter_logins): who, on which tablet or phone, where.
-- Signing in at another store moves the promoter there (promoter_transfers, moved_by 'Automatic').
create table if not exists public.promoter_logins (
  id uuid primary key default gen_random_uuid(),
  promoter_id uuid not null references public.promoters(id) on delete cascade,
  store_id uuid references public.stores(id) on delete set null,
  device_id uuid references public.devices(id) on delete set null,
  via text not null check (via in ('tablet','phone')),
  lat double precision, lng double precision, accuracy_m int,
  created_at timestamptz not null default now()
);
create index if not exists promoter_logins_at on public.promoter_logins (created_at desc);
create index if not exists promoter_logins_who on public.promoter_logins (promoter_id, created_at desc);
alter table public.promoter_logins enable row level security;
revoke all on public.promoter_logins from anon, authenticated;
grant select on public.promoter_logins to authenticated;
create policy staff_read on public.promoter_logins for select to authenticated using ((select is_staff()));
-- where each tablet is (saved when a promoter signs in or checks in on it)
alter table public.devices add column if not exists lat double precision, add column if not exists lng double precision, add column if not exists accuracy_m int, add column if not exists located_at timestamptz;

-- Store chains (migration store_chains): a store is a location (area) of a chain, or standalone (chain null).
-- stores.name is the full name shown everywhere: chain + area (or chain + city).
alter table public.stores add column if not exists chain text, add column if not exists area text;

-- ---------------------------------------------------------------------------
-- Alerts, crash reports, releases (migration alerts_releases_errors)
alter table public.stores add column if not exists open_at text not null default '11:00', add column if not exists close_at text not null default '22:00';
-- test_first: this screen gets website updates before the others. alerts: tell staff when it goes offline.
alter table public.devices add column if not exists test_first boolean not null default false, add column if not exists alerts boolean not null default true;
create table if not exists public.device_errors (
  id uuid primary key default gen_random_uuid(), device_id uuid references public.devices(id) on delete cascade,
  kind text not null, message text not null default '', stack text, build text, view text, created_at timestamptz not null default now());
create table if not exists public.device_alerts (
  id uuid primary key default gen_random_uuid(), device_id uuid not null references public.devices(id) on delete cascade,
  since timestamptz not null, notified_at timestamptz, resolved_at timestamptz, created_at timestamptz not null default now());
create unique index if not exists device_alerts_open on public.device_alerts (device_id) where resolved_at is null;
-- server only: browsers that get notifications, the notification keys and the release in use, finished scheduled jobs
create table if not exists public.push_subs (
  id uuid primary key default gen_random_uuid(), email text not null, endpoint text not null unique, keys jsonb not null,
  offline boolean not null default true, summary boolean not null default true, created_at timestamptz not null default now());
create table if not exists public.private_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.job_runs (job text not null, key text not null, at timestamptz not null default now(), primary key (job, key));
-- all with row level security on; staff can read device_errors and device_alerts, nothing else is open
