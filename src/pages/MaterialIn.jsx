import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { fmtShort, fmtTime, today } from '../lib/dates';
import { compressPhoto } from '../lib/photo';
import { onPendingChange, pendingRows, saveOffline, uuid } from '../lib/offline';
import { MobileShell, PendingBanner } from '../components/Shell';
import SelectWithAdd from '../components/SelectWithAdd';
import { fmtQty } from '../lib/units';

export default function MaterialIn() {
  const { pid, cfg, reload } = useProject();
  const date = today();
  const M = byId(cfg.materials); const V = byId(cfg.vendors);
  const [mat, setMat] = useState('');
  const [qty, setQty] = useState('');
  const [per, setPer] = useState('');
  const [vendor, setVendor] = useState('');
  const [loc, setLoc] = useState(() => localStorage.getItem(`mat-loc:${pid}`) || '');
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const load = async () => {
      let server = [];
      if (navigator.onLine) {
        const { data } = await supabase.from('material_ins').select('*').eq('project_id', pid).eq('log_date', date).order('created_at', { ascending: false });
        server = data || [];
      }
      const pend = await pendingRows('material_ins', pid, date);
      const ids = new Set(pend.map((p) => p.id));
      setRows([...pend, ...server.filter((s) => !ids.has(s.id))]);
    };
    load();
    return onPendingChange(load);
  }, [pid, date]);

  const save = async () => {
    if (!mat || !qty) { setMsg('請選材料並輸入數量'); return; }
    setBusy(true); setMsg('');
    const id = uuid();
    const row = { id, project_id: pid, log_date: date, material_id: mat, qty: Number(qty), per_unit: M[mat]?.sub_unit && per ? Number(per) : null, vendor_id: vendor || null, location: loc.trim() || null, created_at: new Date().toISOString() };
    const photos = [];
    if (file) {
      const blob = await compressPhoto(file, `${M[mat]?.name || ''} 進場`);
      const phId = uuid(); const path = `${pid}/${date}/${phId}.jpg`;
      photos.push({ id: phId, path, blob, row: { id: phId, project_id: pid, material_in_id: id, path, log_date: date, in_report: false } });
    }
    localStorage.setItem(`mat-loc:${pid}`, loc);
    await saveOffline('material_ins', row, photos);
    setQty(''); setFile(null); setMsg('已儲存');
    setBusy(false);
  };

  return (
    <MobileShell title="材料進場" sub={`${fmtShort(date)} ・ ${cfg.project.name}`}>
      <PendingBanner />
      <div className="card pad stack">
        <SelectWithAdd label="材料" value={mat} onChange={(v) => { setMat(v); setPer(M[v]?.per_unit ?? ''); }} options={cfg.materials} table="materials" projectId={pid} onAdded={reload} withUnit />
        <div className="row">
          <label className="label grow">數量<input className="input" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d.]/g, ''))} style={{ fontWeight: 700, fontSize: 17 }} /></label>
          <div className="label" style={{ width: 90 }}>單位<div className="input" style={{ display: 'flex', alignItems: 'center', background: 'var(--soft2)' }}>{M[mat]?.unit || '—'}</div></div>
        </div>
        {M[mat]?.sub_unit && (
          <div className="row">
            <label className="label grow">這批 1 {M[mat].unit}有幾{M[mat].sub_unit}？
              <input className="input" inputMode="decimal" value={per} onChange={(e) => setPer(e.target.value.replace(/[^\d.]/g, ''))} />
            </label>
            <div className="small muted" style={{ paddingTop: 22 }}>{qty && per ? `共約 ${Number(qty) * Number(per)} ${M[mat].sub_unit}` : ''}</div>
          </div>
        )}
        <SelectWithAdd label="廠商" value={vendor} onChange={setVendor} options={cfg.vendors} table="vendors" projectId={pid} onAdded={reload} allowEmpty placeholder="（不填）" />
        <label className="label">卸貨位置（選填）<input className="input" placeholder="例如：B 棟 1F 堆置區" value={loc} onChange={(e) => setLoc(e.target.value)} /></label>
        <label className="btn dashed" style={{ position: 'relative' }}>
          {file ? `已選送貨單照片（點此更換）` : '拍送貨單'}
          <input type="file" accept="image/*" capture="environment" style={{ position: 'absolute', inset: 0, opacity: 0 }} onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
      </div>
      {msg && <div className={msg === '已儲存' ? 'banner' : 'error'}>{msg}</div>}
      <button className="btn primary big" disabled={busy} onClick={save}>儲存進場記錄</button>

      <div className="row between" style={{ padding: '4px 4px 0' }}>
        <div className="bold">今日已進場</div><div className="small muted">{rows.length} 筆</div>
      </div>
      {!rows.length && <div className="empty">今天還沒有材料進場</div>}
      {rows.map((r) => (
        <div key={r.id} className="entry" style={{ cursor: 'default' }}>
          <div className="grow">
            <div style={{ fontWeight: 500 }}>{M[r.material_id]?.name || '材料'} {fmtQty(r.qty, M[r.material_id], r.per_unit)}</div>
            <div className="small muted">{[V[r.vendor_id]?.name, r.location].filter(Boolean).join(' ・ ') || '—'}</div>
          </div>
          <div className="tiny muted" style={{ textAlign: 'right' }}>{r.created_at ? fmtTime(r.created_at) : ''}{r._pending && <div className="tag amber">待上傳</div>}</div>
        </div>
      ))}
    </MobileShell>
  );
}
