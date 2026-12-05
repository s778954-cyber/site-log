-- ---------- 2026-12-05：機具、查驗／試驗、日報修改紀錄、公司資料、天氣座標、材料使用工種 ----------
alter table public.daily_logs add column if not exists equipment jsonb default '[]'::jsonb;   -- 機具 [{name, count}]
alter table public.daily_logs add column if not exists headcount_manual jsonb;                  -- 只存「手動改過」的工種人數
alter table public.daily_logs add column if not exists snapshot jsonb;                          -- 確認日報當下的摘要，用來比對修改
alter table public.daily_logs add column if not exists todo text;

alter table public.projects add column if not exists company_name text;
alter table public.projects add column if not exists logo_path text;
alter table public.projects add column if not exists place_name text;   -- 天氣用的地點名稱
alter table public.projects add column if not exists lat double precision;
alter table public.projects add column if not exists lon double precision;

alter table public.materials add column if not exists trade_id uuid references public.trades(id) on delete set null;  -- 主要使用工種（算人均用量）

-- 日報修改紀錄：誰、什麼時候、做了什麼
create table if not exists public.daily_log_revisions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  log_date date not null,
  action text not null check (action in ('confirm','unlock','reconfirm')),
  summary text,
  by_user uuid default auth.uid(),
  by_name text,
  at timestamptz default now()
);
create index if not exists idx_rev_date on public.daily_log_revisions(project_id, log_date);

-- 查驗／試驗紀錄
create table if not exists public.inspections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  log_date date not null,
  kind text not null default 'inspect' check (kind in ('inspect','test')),
  item text not null,
  building_id uuid references public.buildings(id) on delete set null,
  floor text,
  by_whom text,
  result text not null default 'pending' check (result in ('pass','fail','pending')),
  value text,
  due_date date,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists idx_insp_date on public.inspections(project_id, log_date);

do $$
declare t text;
begin
  foreach t in array array['daily_log_revisions','inspections']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s_read" on public.%I', t, t);
    execute format('drop policy if exists "%s_write" on public.%I', t, t);
    execute format('create policy "%s_read" on public.%I for select using (is_member(project_id))', t, t);
    execute format('create policy "%s_write" on public.%I for all using (can_edit(project_id)) with check (can_edit(project_id))', t, t);
  end loop;
end $$;
grant select, insert, update, delete on table public.daily_log_revisions, public.inspections to authenticated;
