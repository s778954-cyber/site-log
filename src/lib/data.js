import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase';

export const ProjectCtx = createContext(null);
export const useProject = () => useContext(ProjectCtx);

const cacheKey = (pid) => `cfg:${pid}`;

// 讀取案場設定（棟別、工種、材料、廠商、階段、工作），並快取在手機裡，離線也能用下拉選單
export function useProjectConfig(pid) {
  const [cfg, setCfg] = useState(() => {
    try { return JSON.parse(localStorage.getItem(cacheKey(pid))) || null; } catch { return null; }
  });
  const [error, setError] = useState('');
  // 換案場時，先換成新案場的快取，不要短暫顯示上一個案場的棟別、工種
  const [cfgPid, setCfgPid] = useState(pid);
  if (cfgPid !== pid) {
    setCfgPid(pid);
    try { setCfg(JSON.parse(localStorage.getItem(cacheKey(pid))) || null); } catch { setCfg(null); }
  }

  const reload = useCallback(async () => {
    if (!navigator.onLine) return;
    const q = (t, order = 'sort') => supabase.from(t).select('*').eq('project_id', pid).order(order);
    const [p, b, tr, m, v, s, tk, me] = await Promise.all([
      supabase.from('projects').select('*').eq('id', pid).single(),
      q('buildings'), q('trades'), q('materials').order('name'), q('vendors').order('name'), q('stages'), q('stage_tasks'),
      supabase.from('project_members').select('role').eq('project_id', pid).eq('user_id', (await supabase.auth.getUser()).data.user?.id).maybeSingle()
    ]);
    const err = [p, b, tr, m, v, s, tk].find((r) => r.error);
    if (err) { setError(err.error.message); return; }
    const next = {
      project: p.data, buildings: b.data, trades: tr.data, materials: m.data, vendors: v.data,
      stages: s.data, tasks: tk.data, role: me.data?.role || 'viewer'
    };
    localStorage.setItem(cacheKey(pid), JSON.stringify(next));
    setCfg(next);
  }, [pid]);

  useEffect(() => { reload(); }, [reload]);
  return { cfg, reload, error };
}

// 在下拉選單快速新增一個項目（工種、材料、廠商）
export async function addItem(table, row) {
  const { data, error } = await supabase.from(table).insert(row).select().single();
  if (error) throw error;
  return data;
}

export function byId(list) {
  const m = {};
  (list || []).forEach((x) => { m[x.id] = x; });
  return m;
}

// 記住使用者最近打過的工作內容，下次直接點選
export function recentContents(pid) {
  try { return JSON.parse(localStorage.getItem(`recent:${pid}`)) || []; } catch { return []; }
}
export function pushRecent(pid, text) {
  if (!text) return;
  const list = [text, ...recentContents(pid).filter((t) => t !== text)].slice(0, 8);
  localStorage.setItem(`recent:${pid}`, JSON.stringify(list));
}

// 缺失位置文字：「C 棟 3F-1」（有戶號才加 -戶號）
export function issueLoc(e, B) {
  const base = `${B[e.building_id]?.name || ''} ${e.floor || ''}`.trim();
  return e.unit ? `${base}-${e.unit}` : base;
}

// 搜尋用：同時比對「C 棟 3F-1」和現場常寫的「C3-1」
export function issueSearchText(e, B, T, V = {}) {
  const bn = (B[e.building_id]?.name || '').replace(/棟|\s/g, '');
  const fl = (e.floor || '').replace(/F$/i, '');
  const short = `${bn}${fl}${e.unit ? `-${e.unit}` : ''}`;
  return `${issueLoc(e, B)} ${short} ${e.content || ''} ${T[e.trade_id]?.name || ''} ${V[e.vendor_id]?.name || ''}`.toLowerCase();
}
