import { supabase } from './supabase';

// 日報修改紀錄：確認、解鎖、重新確認，記下誰、什麼時候、改了什麼
export async function myName() {
  const { data } = await supabase.auth.getUser();
  const u = data.user;
  return u?.user_metadata?.username || (u?.email || '').split('@')[0] || '';
}

export async function logRevision(pid, date, action, summary = '') {
  try {
    await supabase.from('daily_log_revisions').insert({ project_id: pid, log_date: date, action, summary, by_name: await myName() });
  } catch { /* 紀錄失敗不影響主要動作 */ }
}

export async function listRevisions(pid, date) {
  const { data } = await supabase.from('daily_log_revisions').select('*').eq('project_id', pid).eq('log_date', date).order('at');
  return data || [];
}

// 確認日報當下的摘要，下次重新確認時拿來比對
export function makeSnapshot(day, headcount) {
  const total = Object.values(headcount || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  return {
    workers: total,
    entries: day.entries.filter((e) => e.kind === 'work').length,
    issues: day.entries.filter((e) => e.kind === 'issue').length,
    photos: day.photos.filter((p) => p.in_report).length,
    materials: day.ins.length + day.uses.length,
    headcount: headcount || {}
  };
}

export function diffSnapshot(a, b) {
  if (!a) return '';
  const out = [];
  const add = (label, x, y, unit) => { if ((x || 0) !== (y || 0)) out.push(`${label} ${x || 0}→${y || 0}${unit}`); };
  add('出工', a.workers, b.workers, ' 人');
  add('出工記錄', a.entries, b.entries, ' 筆');
  add('缺失', a.issues, b.issues, ' 筆');
  add('日報照片', a.photos, b.photos, ' 張');
  add('材料記錄', a.materials, b.materials, ' 筆');
  const trades = new Set([...Object.keys(a.headcount || {}), ...Object.keys(b.headcount || {})]);
  const tchg = [...trades].filter((k) => (a.headcount?.[k] || 0) !== (b.headcount?.[k] || 0)).map((k) => `${k} ${a.headcount?.[k] || 0}→${b.headcount?.[k] || 0}`);
  if (tchg.length && tchg.length <= 4) out.push(`（${tchg.join('、')}）`);
  return out.length ? out.join('、') : '內容沒有變動';
}

export const ACTION_LABEL = { confirm: '確認日報', unlock: '解鎖修改', reconfirm: '重新確認' };
