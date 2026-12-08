-- ============================================================
-- 施工日誌 Site Log ─ Supabase 資料表（第一版）
-- 使用方式：Supabase 後台 → SQL Editor → 貼上全部 → Run
-- ============================================================

create extension if not exists "pgcrypto";

-- ---------- 案場與成員 ----------
create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date,
  end_date date,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz default now()
);

create table if not exists project_members (
  project_id uuid references projects(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  role text not null default 'editor' check (role in ('owner','editor','viewer')),
  primary key (project_id, user_id)
);

-- 是否為案場成員（給 RLS 用）
create or replace function is_member(p uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from project_members where project_id = p and user_id = auth.uid());
$$;

create or replace function can_edit(p uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from project_members where project_id = p and user_id = auth.uid() and role in ('owner','editor'));
$$;

-- 建立案場時，建立者自動成為 owner
create or replace function add_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into project_members(project_id, user_id, role) values (new.id, auth.uid(), 'owner');
  return new;
end $$;
drop trigger if exists trg_add_owner on projects;
create trigger trg_add_owner after insert on projects for each row execute function add_owner();

-- 用 Email 邀請已註冊的人加入案場
create or replace function add_member(p uuid, member_email text, member_role text default 'editor') returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not exists (select 1 from project_members where project_id = p and user_id = auth.uid() and role = 'owner') then
    return '只有案場建立者可以邀請成員';
  end if;
  select id into uid from auth.users where lower(email) = lower(member_email);
  if uid is null then return '找不到這個帳號，請對方先註冊'; end if;
  insert into project_members(project_id, user_id, role) values (p, uid, member_role)
  on conflict (project_id, user_id) do update set role = excluded.role;
  return 'ok';
end $$;

-- 列出成員 Email（給設定頁用）
create or replace function list_members(p uuid) returns table(user_id uuid, email text, role text)
language sql security definer stable set search_path = public as $$
  select m.user_id, u.email::text, m.role from project_members m join auth.users u on u.id = m.user_id
  where m.project_id = p and is_member(p);
$$;

-- ---------- 案場設定 ----------
create table if not exists buildings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  basement int not null default 0,      -- 地下幾層（3 = B3～B1）
  floors int not null default 1,        -- 地上幾層（15 = 1F～15F）
  roof text not null default 'RF',      -- 屋突層，用逗號分隔，例如 R1,RF
  sort int default 0
);

create table if not exists trades (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  sort int default 0
);

create table if not exists materials (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  unit text not null default '個',
  safety_stock numeric
);

create table if not exists vendors (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null
);

-- 施工階段與每層要做的工作
create table if not exists stages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  is_current boolean default false,
  sort int default 0
);

create table if not exists stage_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  stage_id uuid not null references stages(id) on delete cascade,
  name text not null,
  floors text,          -- 哪幾層要做，例如 "1F~15F" 或 "RF"；空白 = 全部樓層
  sort int default 0
);

create table if not exists progress (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  building_id uuid not null references buildings(id) on delete cascade,
  floor text not null,
  task_id uuid not null references stage_tasks(id) on delete cascade,
  status text not null default 'todo' check (status in ('todo','doing','done')),
  updated_at timestamptz default now(),
  unique (building_id, floor, task_id)
);

-- ---------- 每日記錄 ----------
create table if not exists daily_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  log_date date not null,
  weather_am text,
  weather_pm text,
  notes text,
  headcount jsonb,              -- 確認後的人數 {"水電":12,"泥作":5}
  safety jsonb,                 -- 勞安勾選
  locked boolean default false,
  updated_at timestamptz default now(),
  unique (project_id, log_date)
);

-- 巡場記錄（出工＋缺失）。id 由手機產生，離線時也能先存
create table if not exists entries (
  id uuid primary key,
  project_id uuid not null references projects(id) on delete cascade,
  log_date date not null,
  kind text not null default 'work' check (kind in ('work','issue')),
  building_id uuid references buildings(id) on delete set null,
  floor text,
  trade_id uuid references trades(id) on delete set null,
  headcount int,
  content text,
  moved_period text,            -- 轉往其他位置：時段（下午）
  moved_building_id uuid references buildings(id) on delete set null,
  moved_floor text,
  issue_status text check (issue_status in ('open','fixing','done')),
  resolved_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

create table if not exists material_ins (
  id uuid primary key,
  project_id uuid not null references projects(id) on delete cascade,
  log_date date not null,
  material_id uuid references materials(id) on delete set null,
  qty numeric not null,
  vendor_id uuid references vendors(id) on delete set null,
  location text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);

-- 盤點：某天現場還剩多少
create table if not exists stock_counts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  material_id uuid not null references materials(id) on delete cascade,
  count_date date not null,
  qty numeric not null,
  unique (material_id, count_date)
);

create table if not exists photos (
  id uuid primary key,
  project_id uuid not null references projects(id) on delete cascade,
  entry_id uuid references entries(id) on delete cascade,
  material_in_id uuid references material_ins(id) on delete cascade,
  is_after boolean default false,   -- 缺失改善後照片
  path text not null,
  log_date date not null,
  in_report boolean default true,
  created_at timestamptz default now()
);

create index if not exists idx_entries_date on entries(project_id, log_date);
create index if not exists idx_photos_date on photos(project_id, log_date);
create index if not exists idx_matin_date on material_ins(project_id, log_date);

-- ---------- 權限（RLS）：只有案場成員看得到、編輯者才能改 ----------
do $$
declare t text;
begin
  foreach t in array array['buildings','trades','materials','vendors','stages','stage_tasks','progress',
                           'daily_logs','entries','material_ins','stock_counts','photos']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "%s_read" on %I', t, t);
    execute format('drop policy if exists "%s_write" on %I', t, t);
    execute format('create policy "%s_read" on %I for select using (is_member(project_id))', t, t);
    execute format('create policy "%s_write" on %I for all using (can_edit(project_id)) with check (can_edit(project_id))', t, t);
  end loop;
end $$;

alter table projects enable row level security;
drop policy if exists projects_read on projects;
drop policy if exists projects_insert on projects;
drop policy if exists projects_update on projects;
create policy projects_read on projects for select using (is_member(id) or created_by = auth.uid());
create policy projects_insert on projects for insert with check (auth.uid() is not null);
create policy projects_update on projects for update using (can_edit(id));

alter table project_members enable row level security;
drop policy if exists members_read on project_members;
create policy members_read on project_members for select using (is_member(project_id));

-- ---------- 照片儲存空間 ----------
insert into storage.buckets (id, name, public) values ('photos', 'photos', false)
on conflict (id) do nothing;

drop policy if exists photos_obj_read on storage.objects;
drop policy if exists photos_obj_write on storage.objects;
drop policy if exists photos_obj_delete on storage.objects;
create policy photos_obj_read on storage.objects for select
  using (bucket_id = 'photos' and is_member(((storage.foldername(name))[1])::uuid));
create policy photos_obj_write on storage.objects for insert
  with check (bucket_id = 'photos' and can_edit(((storage.foldername(name))[1])::uuid));
create policy photos_obj_delete on storage.objects for delete
  using (bucket_id = 'photos' and can_edit(((storage.foldername(name))[1])::uuid));

-- ---------- 函式權限：沒登入的人不能呼叫 ----------
revoke execute on function public.is_member(uuid), public.can_edit(uuid), public.add_owner(), public.add_member(uuid, text, text), public.list_members(uuid) from public, anon;
revoke execute on function public.add_owner() from authenticated;
grant execute on function public.is_member(uuid), public.can_edit(uuid), public.add_member(uuid, text, text), public.list_members(uuid) to authenticated;

-- ---------- 資料表權限：登入的人才能讀寫（實際能看到哪些資料由上面的 RLS 決定）----------
grant select, insert, update, delete on table
  public.projects, public.project_members, public.buildings, public.trades, public.materials, public.vendors,
  public.stages, public.stage_tasks, public.progress, public.daily_logs, public.entries, public.material_ins,
  public.stock_counts, public.photos
to authenticated;

-- ---------- 帳號密碼登入（不需要 Email）與系統管理者 ----------
-- 註冊和重設密碼由 Edge Function「site-auth」處理（supabase/functions/site-auth）
create table if not exists public.app_admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.app_admins enable row level security;
revoke all on table public.app_admins from anon, authenticated;
-- 把自己設成系統管理者：insert into public.app_admins(user_id) values ('你的 user id');

create or replace function public.is_app_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from app_admins where user_id = auth.uid());
$$;
revoke execute on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

drop function if exists public.list_members(uuid);
create function public.list_members(p uuid) returns table(user_id uuid, email text, role text)
language sql security definer stable set search_path = public as $$
  select m.user_id, coalesce(u.raw_user_meta_data->>'username', u.email)::text, m.role
  from project_members m join auth.users u on u.id = m.user_id
  where m.project_id = p and is_member(p);
$$;
revoke execute on function public.list_members(uuid) from public, anon;
grant execute on function public.list_members(uuid) to authenticated;

-- ---------- 第二版：每棟樓層範圍、材料換算、排序、邀請連結 ----------
alter table public.stage_tasks add column if not exists scope jsonb;      -- 每棟要做哪幾層
alter table public.materials add column if not exists sub_unit text;      -- 小單位（片）
alter table public.materials add column if not exists per_unit numeric;   -- 1 箱約幾片
alter table public.materials add column if not exists sort int default 0;
alter table public.vendors add column if not exists sort int default 0;
alter table public.material_ins add column if not exists per_unit numeric; -- 這批實際每箱幾片

create table if not exists public.project_invites (
  token text primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  role text not null default 'editor' check (role in ('editor','viewer')),
  created_by uuid default auth.uid(),
  created_at timestamptz default now(),
  expires_at timestamptz default now() + interval '14 days'
);
alter table public.project_invites enable row level security;
revoke all on table public.project_invites from anon, authenticated;

create or replace function public.create_invite(p uuid, invite_role text default 'editor') returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not exists (select 1 from project_members where project_id = p and user_id = auth.uid() and role = 'owner') then
    raise exception '只有案場建立者可以產生邀請連結';
  end if;
  delete from project_invites where project_id = p and role = invite_role;
  t := replace(gen_random_uuid()::text, '-', '');
  insert into project_invites(token, project_id, role) values (t, p, invite_role);
  return t;
end $$;

create or replace function public.invite_info(t text) returns table(project_name text, role text, expired boolean)
language sql security definer stable set search_path = public as $$
  select pr.name, i.role, i.expires_at < now() from project_invites i join projects pr on pr.id = i.project_id where i.token = t;
$$;

create or replace function public.join_project(t text) returns uuid
language plpgsql security definer set search_path = public as $$
declare inv project_invites;
begin
  if auth.uid() is null then raise exception '請先登入'; end if;
  select * into inv from project_invites where token = t;
  if inv is null then raise exception '邀請連結無效，請向案場建立者要新的連結'; end if;
  if inv.expires_at < now() then raise exception '邀請連結已過期，請向案場建立者要新的連結'; end if;
  insert into project_members(project_id, user_id, role) values (inv.project_id, auth.uid(), inv.role)
  on conflict (project_id, user_id) do nothing;
  return inv.project_id;
end $$;

revoke execute on function public.create_invite(uuid, text), public.invite_info(text), public.join_project(text) from public, anon;
grant execute on function public.create_invite(uuid, text), public.invite_info(text), public.join_project(text) to authenticated;

-- ---------- 第三版：材料類型（一般／整箱裝／混凝土）與使用記錄 ----------
alter table public.materials add column if not exists kind text not null default 'simple' check (kind in ('simple','pack','concrete'));
alter table public.materials add column if not exists specs text;        -- 混凝土常用磅數
alter table public.material_ins add column if not exists spec text;      -- 這車的磅數

create table if not exists public.material_uses (
  id uuid primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  log_date date not null,
  material_id uuid references public.materials(id) on delete cascade,
  qty numeric not null,
  building_id uuid references public.buildings(id) on delete set null,
  floor text,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists idx_matuse_date on public.material_uses(project_id, log_date);
alter table public.material_uses enable row level security;
drop policy if exists material_uses_read on public.material_uses;
drop policy if exists material_uses_write on public.material_uses;
create policy material_uses_read on public.material_uses for select using (is_member(project_id));
create policy material_uses_write on public.material_uses for all using (can_edit(project_id)) with check (can_edit(project_id));
grant select, insert, update, delete on table public.material_uses to authenticated;


-- ---------- 刪除整個案場（2026-12-04 新增）----------
-- 只有建立者可以刪，而且要傳入確認字「刪除」
create or replace function public.delete_project(p uuid, confirm_text text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if confirm_text is distinct from '刪除' then
    return '確認文字不正確，沒有刪除';
  end if;
  if not exists (select 1 from project_members where project_id = p and user_id = auth.uid() and role = 'owner') then
    return '只有案場建立者可以刪除案場';
  end if;
  delete from projects where id = p;
  return 'ok';
end $$;
revoke execute on function public.delete_project(uuid, text) from public, anon;
grant execute on function public.delete_project(uuid, text) to authenticated;

-- ---------- 日報：明日待辦事項（2026-12-05 新增）----------
alter table public.daily_logs add column if not exists todo text;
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

-- ---------- 缺失戶號（2026-12-08 新增）----------
alter table public.entries add column if not exists unit text;

-- ---------- 廠商掛在工種底下、記錄可以指定廠商（2026-12-08 新增）----------
alter table public.vendors add column if not exists trade_id uuid references public.trades(id) on delete set null;
alter table public.entries add column if not exists vendor_id uuid references public.vendors(id) on delete set null;
create index if not exists idx_entries_vendor on public.entries(vendor_id);
