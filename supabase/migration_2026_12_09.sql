-- ---------- 2026-12-09：每日保力達瓶數 ----------
alter table public.daily_logs add column if not exists bolida int not null default 0;
