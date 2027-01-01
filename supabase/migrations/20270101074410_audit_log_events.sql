-- Slice P.1.1 (docs/phases/phase-pivot.md sections 6 and 7): the audit log, product
-- events, the helpdesk and staff role checks, and the daily cleanup's new job.

-- ── 1. Role checks for the helpdesk ──────────────────────────────────────────
-- As app.is_admin(): the role, a verified second factor and no pending session task.
create function app.is_helpdesk()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.has_role('helpdesk')
    and app.second_factor_verified()
    and app.session_active()
$$;

-- Helpdesk or admin.
create function app.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_helpdesk() or app.is_admin()
$$;

-- Policies run them as the querying role.
revoke all on function app.is_helpdesk(), app.is_staff() from public, anon;
grant execute on function app.is_helpdesk(), app.is_staff() to authenticated;

-- ── 2. audit_log: who changed what, append-only ──────────────────────────────
-- Written only by the database: the generic trigger below (field names, and values
-- of allow-listed non-personal fields only) and, from P.2 on, security definer
-- functions for named actions (document_opened, verified, …) through
-- app.write_audit(). No role of the Data API may read or write it: no grants at all,
-- and RLS on with no policy. The admin's Reports page (P.9) reads it through a
-- definer function. Limit: the database owner (dashboard, migrations) could still
-- disable a trigger; the dashboard stays with the user and every migration is
-- reviewed in a PR.
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  -- No foreign keys: the log outlives the accounts it names.
  actor_user_id uuid,
  actor_role text,
  -- app: a signed-in request; admin_ai: the admin AI (P.11); system: the secret key
  -- (the daily cleanup, the admin bootstrap script, e2e setup); migration: the
  -- database owner with no request (a migration, or the dashboard's SQL editor).
  via text not null,
  -- insert, update, delete, or a named action.
  action text not null,
  table_name text not null,
  record_id text,
  -- Names only, never values.
  changed_fields text[] not null default '{}',
  -- Values of the table's allow-listed fields only (statuses, roles, booleans, ids,
  -- dates): never ID or phone numbers, names, message or review text, notes.
  old_values jsonb,
  new_values jsonb,
  reason_code text,
  constraint audit_log_via_check check (via in ('app', 'admin_ai', 'system', 'migration')),
  constraint audit_log_action_check check (action ~ '^[a-z][a-z_]{0,39}$'),
  constraint audit_log_reason_code_check check (reason_code ~ '^[a-z][a-z_]{0,39}$')
);

create index audit_log_at_idx on public.audit_log (at);
create index audit_log_actor_idx on public.audit_log (actor_user_id);
create index audit_log_record_idx on public.audit_log (table_name, record_id);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from public, anon, authenticated, service_role;
-- Its id sequence too (Supabase's defaults give service_role rights on it): a setval
-- backwards would make log inserts collide and every audited write fail.
revoke all on sequence public.audit_log_id_seq from public, anon, authenticated, service_role;

-- Append-only: any update, delete or truncate fails, whoever runs it. Statement
-- triggers, so even a statement that matches no row fails.
create function app.refuse_audit_log_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end
$$;

create trigger audit_log_no_update_or_delete
  before update or delete on public.audit_log
  for each statement execute function app.refuse_audit_log_change();
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function app.refuse_audit_log_change();

-- One row of the log, with the actor and channel worked out here, so no caller can
-- name someone else. Not callable by any Data API role: only the owner's trigger and
-- definer functions reach it.
create function app.write_audit(
  p_action text,
  p_table_name text,
  p_record_id text,
  p_changed_fields text[] default '{}',
  p_old_values jsonb default null,
  p_new_values jsonb default null,
  p_reason_code text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  claims jsonb := auth.jwt();
  actor uuid := app.current_user_id();
begin
  insert into public.audit_log
    (actor_user_id, actor_role, via, action, table_name, record_id, changed_fields, old_values, new_values, reason_code)
  values (
    actor,
    -- The actor's highest role, ranked here (not by enum order, so a role added later
    -- with `alter type … add value` can't outrank admin by accident).
    (select r.role::text from public.user_roles r where r.user_id = actor
     order by case r.role when 'admin' then 4 when 'helpdesk' then 3 when 'worker' then 2 else 1 end desc
     limit 1),
    -- Any request carries claims (a visitor's say role anon); only the owner with no
    -- request at all (a migration, the SQL editor) has none.
    case
      when claims ->> 'role' = 'service_role' then 'system'
      when claims is not null then 'app'
      else 'migration'
    end,
    p_action, p_table_name, p_record_id, coalesce(p_changed_fields, '{}'), p_old_values, p_new_values, p_reason_code
  );
end
$$;

revoke all on function app.write_audit(text, text, text, text[], jsonb, jsonb, text)
  from public, anon, authenticated, service_role;

-- The generic row trigger. Arguments: the key column, then the fields whose values
-- may be kept. An update records the names of the fields that changed (none changed:
-- no row); an insert, the fields it set; a delete, none.
create function app.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  key_column text := tg_argv[0];
  value_fields text[] := coalesce(tg_argv[1:tg_nargs - 1], '{}');
  old_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  new_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  changed text[] := '{}';
  kept text[];
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}') into changed
      from jsonb_object_keys(new_row) k
      where new_row -> k is distinct from old_row -> k;
    if cardinality(changed) = 0 then
      return null;
    end if;
  elsif tg_op = 'INSERT' then
    select coalesce(array_agg(k order by k), '{}') into changed
      from jsonb_each(new_row) e (k, v)
      where v <> 'null'::jsonb;
  end if;

  -- The allow-listed values: those that changed, or all of them on a delete.
  kept := case when tg_op = 'DELETE' then value_fields
               else array(select unnest(changed) intersect select unnest(value_fields)) end;

  perform app.write_audit(
    lower(tg_op),
    tg_table_name,
    coalesce(new_row, old_row) ->> key_column,
    changed,
    (select jsonb_object_agg(k, old_row -> k) from unnest(kept) k where old_row is not null),
    (select jsonb_object_agg(k, new_row -> k) from unnest(kept) k where new_row is not null)
  );
  return null;
end
$$;

revoke all on function app.audit_row() from public, anon, authenticated, service_role;

-- The audited tables that exist today (plan section 7); each later audited table gets
-- its trigger in the migration that creates it. users.display_name is a name: its
-- changes are logged by name only.
create trigger users_audit
  after insert or update or delete on public.users
  for each row execute function app.audit_row('id', 'status', 'created_at');
create trigger user_roles_audit
  after insert or update or delete on public.user_roles
  for each row execute function app.audit_row('id', 'user_id', 'role', 'granted_by', 'granted_at');
create trigger barangays_audit
  after insert or update or delete on public.barangays
  for each row execute function app.audit_row('id', 'city_id', 'psgc_code', 'is_test');

-- ── 3. events: product counts for Reports ────────────────────────────────────
-- No user ids, no text. Only 'search' will come from the app, through a
-- record_event() that arrives with its caller (P.6's search); every other kind is
-- written by triggers and definer functions. Nobody writes it directly: no insert,
-- update or delete grant to any Data API role. Kept 13 months (cleanup_daily()).
create table public.events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  role public.app_role,
  barangay_id uuid references public.barangays (id),
  skill_slug text,
  count integer not null default 1,
  constraint events_kind_check check (kind in
    ('sign_up', 'search', 'conversation_started', 'review_posted', 'application_sent', 'verified')),
  constraint events_skill_slug_check check (skill_slug ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  constraint events_count_check check (count >= 0)
);

create index events_at_idx on public.events (at);
create index events_kind_at_idx on public.events (kind, at);
create index events_barangay_id_idx on public.events (barangay_id);

alter table public.events enable row level security;
revoke all on public.events from public, anon, authenticated, service_role;
revoke all on sequence public.events_id_seq from public, anon, authenticated, service_role;
grant select on public.events to authenticated;

create policy "events: admins read" on public.events
  for select to authenticated
  using ((select app.is_admin()));

-- ── 4. The daily cleanup ─────────────────────────────────────────────────────
-- Until P.3 brings worker documents (and the Storage step back), the daily job only
-- deletes events older than 13 months. Returns how many it deleted.
create function public.cleanup_daily()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted integer;
begin
  delete from public.events e where e.at < now() - interval '13 months';
  get diagnostics deleted = row_count;
  return deleted;
end
$$;

revoke all on function public.cleanup_daily() from public, anon, authenticated;
grant execute on function public.cleanup_daily() to service_role;
