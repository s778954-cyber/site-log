import { signedUrls, supabase } from './supabase';
import { buildingFloors, taskFloorsFor } from './floors';
import { byId } from './data';

// 依工種加總人數（「轉往其他位置」不重複計算）
export function headcountByTrade(entries, trades) {
  const T = byId(trades);
  const out = {};
  entries.filter((e) => e.kind === 'work').forEach((e) => {
    const name = T[e.trade_id]?.name || '未分類';
    out[name] = (out[name] || 0) + (e.headcount || 0);
  });
  return out;
}

export function sumObj(o) { return Object.values(o || {}).reduce((a, b) => a + (Number(b) || 0), 0); }

export async function loadDay(pid, date) {
  const [e, l, m, p, u] = await Promise.all([
    supabase.from('entries').select('*').eq('project_id', pid).eq('log_date', date).order('created_at'),
    supabase.from('daily_logs').select('*').eq('project_id', pid).eq('log_date', date).maybeSingle(),
    supabase.from('material_ins').select('*').eq('project_id', pid).eq('log_date', date).order('created_at'),
    supabase.from('photos').select('*').eq('project_id', pid).eq('log_date', date).order('created_at'),
    supabase.from('material_uses').select('*').eq('project_id', pid).eq('log_date', date).order('created_at')
  ]);
  const photos = p.data || [];
  const urls = await signedUrls(photos.map((x) => x.path));
  return {
    entries: e.data || [], log: l.data || null, ins: m.data || [], uses: u.data || [],
    photos: photos.map((x) => ({ ...x, url: urls[x.path] })),
    error: e.error?.message || l.error?.message || ''
  };
}

export async function saveLog(pid, date, patch) {
  const { data, error } = await supabase.from('daily_logs')
    .upsert({ project_id: pid, log_date: date, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'project_id,log_date' })
    .select().single();
  if (error) throw error;
  return data;
}

// 進度：只算「這層要做」的工作；施工中算一半
export function progressStats(cfg, rows, stageId) {
  const stage = stageId || cfg.stages.find((s) => s.is_current)?.id || cfg.stages[0]?.id;
  const tasks = cfg.tasks.filter((t) => t.stage_id === stage);
  const status = {};
  (rows || []).forEach((r) => { status[`${r.building_id}|${r.floor}|${r.task_id}`] = r.status; });
  let tot = 0; let got = 0;
  const perBuilding = {};
  cfg.buildings.forEach((b) => {
    const floors = buildingFloors(b);
    let bt = 0; let bg = 0;
    tasks.forEach((t) => {
      const scope = taskFloorsFor(t, b);
      floors.forEach((f) => {
        if (!scope.has(f)) return;
        const s = status[`${b.id}|${f}|${t.id}`];
        bt += 1; bg += s === 'done' ? 1 : s === 'doing' ? 0.5 : 0;
      });
    });
    perBuilding[b.id] = bt ? Math.round((bg / bt) * 100) : 0;
    tot += bt; got += bg;
  });
  return { stageId: stage, tasks, status, total: tot ? Math.round((got / tot) * 100) : 0, perBuilding };
}

// 下載 Word：把報表的 HTML 存成 .doc，Word 可以直接打開
export function downloadWord(el, filename) {
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>
    body{font-family:"Microsoft JhengHei",sans-serif;font-size:11pt;color:#0F172A}
    table{border-collapse:collapse;width:100%} td,th{border:1px solid #CBD5E1;padding:4pt 6pt;text-align:left}
    th{background:#F1F5F9} h3{color:#1E3A5F;font-size:13pt} img{width:180px;height:auto}
  </style></head><body>${el.innerHTML}</body></html>`;
  const blob = new Blob(['﻿', html], { type: 'application/msword' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
