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
  // 照片屬於「其他天」的記錄（例如匯入的舊缺失，今天才補改善前／後照片），另外抓回來對名稱
  const dayIds = new Set((e.data || []).map((x) => x.id));
  const otherIds = [...new Set(photos.map((x) => x.entry_id).filter((id) => id && !dayIds.has(id)))];
  let refs = [];
  if (otherIds.length) {
    const r = await supabase.from('entries').select('*').in('id', otherIds);
    refs = r.data || [];
  }
  return {
    entries: e.data || [], refs, log: l.data || null, ins: m.data || [], uses: u.data || [],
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

// 下載 Word：照片直接包進檔案裡（MHTML 格式），之後打開、轉寄給別人照片都還在
async function toBase64(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('照片下載失敗');
  const blob = await res.blob();
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return { type: blob.type || 'image/jpeg', data: btoa(bin) };
}
const b64utf8 = (str) => btoa(unescape(encodeURIComponent(str)));
const wrap76 = (s) => s.replace(/.{1,76}/g, '$&\r\n');

export async function downloadWord(el, filename) {
  const clone = el.cloneNode(true);
  const imgs = Array.from(clone.querySelectorAll('img'));
  const parts = [];
  for (let i = 0; i < imgs.length; i++) {
    const src = imgs[i].getAttribute('src');
    if (!src) { imgs[i].remove(); continue; }
    try {
      const { type, data } = await toBase64(src);
      const ext = type.includes('png') ? 'png' : 'jpg';
      const loc = `file:///C:/site-log/img${i}.${ext}`;
      imgs[i].setAttribute('src', loc);
      imgs[i].setAttribute('width', imgs[i].closest('.r-photos') ? '200' : (imgs[i].getAttribute('width') || '120'));
      imgs[i].removeAttribute('style');
      parts.push({ loc, type, data });
    } catch { imgs[i].remove(); }
  }
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>
    body{font-family:"Microsoft JhengHei",sans-serif;font-size:11pt;color:#1F2A2E}
    table{border-collapse:collapse;width:100%} td,th{border:1px solid #CDD0CA;padding:4pt 6pt;text-align:left;vertical-align:top}
    th{background:#EEEFEB} h3{color:#1F2A2E;font-size:13pt;border-left:4pt solid #F2B705;padding-left:6pt}
    .r-photos{display:block} figure{display:inline-block;margin:0 8pt 8pt 0;width:200px;vertical-align:top}
  </style></head><body>${clone.innerHTML}</body></html>`;
  const B = '----=_SiteLog_' + Date.now();
  let mht = `MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="${B}"; type="text/html"\r\n\r\n`;
  mht += `--${B}\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/site-log/report.htm\r\n\r\n${wrap76(b64utf8(html))}\r\n`;
  parts.forEach((p) => { mht += `--${B}\r\nContent-Type: ${p.type}\r\nContent-Transfer-Encoding: base64\r\nContent-Location: ${p.loc}\r\n\r\n${wrap76(p.data)}\r\n`; });
  mht += `--${B}--\r\n`;
  const blob = new Blob([mht], { type: 'application/msword' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// 各工種的廠商人數，例如 { 油漆: '甲油漆行 4、乙工程行 2' }；這個工種沒有記到廠商就不列
export function vendorBreakdown(entries, trades, vendors) {
  const T = Object.fromEntries(trades.map((t) => [t.id, t.name]));
  const V = Object.fromEntries(vendors.map((v) => [v.id, v.name]));
  const m = {};
  entries.filter((e) => e.kind === 'work' && e.trade_id).forEach((e) => {
    const t = T[e.trade_id]; if (!t) return;
    const k = e.vendor_id ? (V[e.vendor_id] || '其他') : '未指定';
    m[t] = m[t] || {}; m[t][k] = (m[t][k] || 0) + (Number(e.headcount) || 0);
  });
  const out = {};
  Object.entries(m).forEach(([t, obj]) => {
    const keys = Object.keys(obj);
    if (keys.length === 1 && keys[0] === '未指定') return;
    out[t] = Object.entries(obj).sort((a, b) => (a[0] === '未指定') - (b[0] === '未指定') || b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('、');
  });
  return out;
}

// 找照片對應的記錄：先找當天的，再找其他天的（舊缺失補拍）
export function photoEntry(day, p) {
  if (!p.entry_id) return null;
  return day.entries.find((x) => x.id === p.entry_id) || (day.refs || []).find((x) => x.id === p.entry_id) || null;
}
