-- Cuadra. Pegar en el editor SQL de Supabase, una sola vez.
-- Aísla cada empresa con RLS. El webhook usa la service role y no pasa por estas políticas.

create extension if not exists pgcrypto;

do $$ begin
  create type public.member_role as enum ('admin', 'supervisor', 'empleado');
exception when duplicate_object then null;
end $$;

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  nit text,
  timezone text not null default 'America/Bogota',
  max_weekly_hours integer not null default 48 check (max_weekly_hours between 1 and 84),
  min_rest_hours integer not null default 12 check (min_rest_hours between 8 and 24),
  min_rest_days integer not null default 1 check (min_rest_days between 1 and 3),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  full_name text not null,
  role_name text not null,
  area text,
  document_id text,
  phone_e164 text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  role public.member_role not null,
  full_name text not null,
  area text,
  employee_id uuid references public.employees (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.shift_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  code text not null,
  name text not null,
  start_time time not null,
  end_time time not null,
  hours integer not null check (hours between 1 and 16),
  night boolean not null default false,
  active boolean not null default true,
  unique (company_id, code)
);

create table if not exists public.demand_rules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  role_name text not null,
  shift_template_id uuid not null references public.shift_templates (id) on delete cascade,
  required integer not null check (required between 0 and 300),
  unique (company_id, role_name, shift_template_id)
);

create table if not exists public.availability_blocks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  work_date date not null,
  kind text not null check (kind in ('vacaciones', 'incapacidad', 'permiso', 'ausencia')),
  unique (employee_id, work_date)
);

create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  work_date date not null,
  shift_template_id uuid not null references public.shift_templates (id),
  pinned boolean not null default false,
  source text not null default 'solver',
  updated_at timestamptz not null default now(),
  unique (employee_id, work_date)
);

create table if not exists public.incidents_log (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  employee_id uuid references public.employees (id) on delete set null,
  phone_e164 text,
  channel text not null check (channel in ('whatsapp', 'web')),
  raw_message text not null,
  parsed jsonb not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'aprobado', 'rechazado', 'consultado')),
  proposal jsonb,
  wa_message_id text,
  created_at timestamptz not null default now()
);

create unique index if not exists employees_phone_uidx
  on public.employees (phone_e164)
  where phone_e164 is not null and active;

create index if not exists employees_company_idx on public.employees (company_id, role_name, active);
create index if not exists employees_area_idx on public.employees (company_id, area);
create index if not exists schedules_company_day_idx on public.schedules (company_id, work_date);
create index if not exists schedules_employee_day_idx on public.schedules (employee_id, work_date);
create index if not exists incidents_feed_idx on public.incidents_log (company_id, created_at desc);
create unique index if not exists incidents_wa_uidx on public.incidents_log (wa_message_id) where wa_message_id is not null;
create index if not exists blocks_employee_idx on public.availability_blocks (employee_id, work_date);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists schedules_touch on public.schedules;
create trigger schedules_touch before update on public.schedules
for each row execute function public.touch_updated_at();

create or replace function public.my_company()
returns uuid language sql stable security definer set search_path = public as $$
  select company_id from public.profiles where id = auth.uid()
$$;

create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role::text from public.profiles where id = auth.uid()
$$;

create or replace function public.my_area()
returns text language sql stable security definer set search_path = public as $$
  select area from public.profiles where id = auth.uid()
$$;

create or replace function public.my_employee()
returns uuid language sql stable security definer set search_path = public as $$
  select employee_id from public.profiles where id = auth.uid()
$$;

alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.employees enable row level security;
alter table public.shift_templates enable row level security;
alter table public.demand_rules enable row level security;
alter table public.availability_blocks enable row level security;
alter table public.schedules enable row level security;
alter table public.incidents_log enable row level security;

drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies for select to authenticated
using (id = public.my_company() or created_by = auth.uid());

drop policy if exists companies_insert on public.companies;
create policy companies_insert on public.companies for insert to authenticated
with check (created_by = auth.uid());

drop policy if exists companies_update on public.companies;
create policy companies_update on public.companies for update to authenticated
using (id = public.my_company() and public.my_role() = 'admin')
with check (id = public.my_company() and public.my_role() = 'admin');

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
using (id = auth.uid() or company_id = public.my_company());

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
using (id = auth.uid() or (company_id = public.my_company() and public.my_role() = 'admin'))
with check (company_id = public.my_company());

drop policy if exists employees_select on public.employees;
create policy employees_select on public.employees for select to authenticated
using (
  company_id = public.my_company()
  and (
    public.my_role() = 'admin'
    or (public.my_role() = 'supervisor' and (area is null or area = public.my_area() or public.my_area() is null))
    or id = public.my_employee()
  )
);

drop policy if exists employees_write on public.employees;
create policy employees_write on public.employees for all to authenticated
using (company_id = public.my_company() and public.my_role() in ('admin', 'supervisor'))
with check (company_id = public.my_company() and public.my_role() in ('admin', 'supervisor'));

drop policy if exists shifts_rw on public.shift_templates;
create policy shifts_rw on public.shift_templates for all to authenticated
using (company_id = public.my_company())
with check (company_id = public.my_company() and public.my_role() in ('admin', 'supervisor'));

drop policy if exists demand_rw on public.demand_rules;
create policy demand_rw on public.demand_rules for all to authenticated
using (company_id = public.my_company())
with check (company_id = public.my_company() and public.my_role() in ('admin', 'supervisor'));

drop policy if exists blocks_select on public.availability_blocks;
create policy blocks_select on public.availability_blocks for select to authenticated
using (
  company_id = public.my_company()
  and (public.my_role() in ('admin', 'supervisor') or employee_id = public.my_employee())
);

drop policy if exists blocks_write on public.availability_blocks;
create policy blocks_write on public.availability_blocks for all to authenticated
using (company_id = public.my_company() and public.my_role() in ('admin', 'supervisor'))
with check (company_id = public.my_company() and public.my_role() in ('admin', 'supervisor'));

drop policy if exists schedules_select on public.schedules;
create policy schedules_select on public.schedules for select to authenticated
using (
  company_id = public.my_company()
  and (public.my_role() in ('admin', 'supervisor') or employee_id = public.my_employee())
);

drop policy if exists schedules_write on public.schedules;
create policy schedules_write on public.schedules for all to authenticated
using (company_id = public.my_company() and public.my_role() in ('admin', 'supervisor'))
with check (company_id = public.my_company() and public.my_role() in ('admin', 'supervisor'));

drop policy if exists incidents_select on public.incidents_log;
create policy incidents_select on public.incidents_log for select to authenticated
using (
  company_id = public.my_company()
  and (public.my_role() in ('admin', 'supervisor') or employee_id = public.my_employee())
);

drop policy if exists incidents_insert on public.incidents_log;
create policy incidents_insert on public.incidents_log for insert to authenticated
with check (
  company_id = public.my_company()
  and (public.my_role() in ('admin', 'supervisor') or employee_id = public.my_employee())
);

drop policy if exists incidents_update on public.incidents_log;
create policy incidents_update on public.incidents_log for update to authenticated
using (company_id = public.my_company() and public.my_role() in ('admin', 'supervisor'))
with check (company_id = public.my_company() and public.my_role() in ('admin', 'supervisor'));

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter table public.schedules replica identity full;
alter table public.incidents_log replica identity full;

do $$ begin
  alter publication supabase_realtime add table public.schedules;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter publication supabase_realtime add table public.incidents_log;
exception when duplicate_object then null;
end $$;
