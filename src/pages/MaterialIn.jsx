import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { addDays, fmtShort, fmtTime, today } from '../lib/dates';
import { compressPhoto } from '../lib/photo';
import { onPendingChange, pendingRows, saveOffline, uuid } from '../lib/offline';
import { fmtQty, specList, stockAt, unitHint } from '../lib/units';
import SearchPicker from '../components/SearchPicker';
import MaterialForm from '../components/MaterialForm';
import { MobileShell, PendingBanner } from '../components/Shell';
import SelectWithAdd from '../components/SelectWithAdd';
import { usePosition } from './Patrol';

const num = (v) => v.replace(/[^\d.]/g, '');

export default function MaterialIn() {
  const { pid, cfg, reload } = useProject();
  const [date, setDate] = useState(today());
  const isToday = date === today();
  const M = byId(cfg.materials); const V = byId(cfg.vendors); const B = byId(cfg.buildings);
  const [tab, setTab] = useState('in');
  const [mat, setMat] = useState('');
  const [qty, setQty] = useState('');
  const [per, setPer] = useState('');
  const [spec, setSpec] = useState('');
  const [inPieces, setInPieces] = useState(false);
  const [vendor, setVendor] = useState('');
  const [loc, setLoc] = useState(() => localStorage.getItem(`mat-loc:${pid}`) || '');
  const [pos] = usePosition(pid, cfg.buildings);
  const [ub, setUb] = useState(pos.b); const [uf, setUf] = useState(pos.f);
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState([]);
  const [stock, setStock] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [creating, setCreating] = useState(null);
  const m = M[mat];

  useEffect(() => {
    const load = async () => {
      let ins = []; let uses = [];
      if (navigator.onLine) {
        const [a, b] = await Promise.all([
          supabase.from('material_ins').select('*').eq('project_id', pid).eq('log_date', date),
          supabase.from('material_uses').select('*').eq('project_id', pid).eq('log_date', date)
        ]);
        ins = a.data || []; uses = b.data || [];
      }
      const pi = await pendingRows('material_ins', pid, date); const pu = await pendingRows('material_uses', pid, date);
      const merge = (p, s, t) => { const ids = new Set(p.map((x) => x.id)); return [...p, ...s.filter((x) => !ids.has(x.id))].map((x) => ({ ...x, _t: t })); };
      setRows([...merge(pi, ins, 'in'), ...merge(pu, uses, 'use')].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')));
    };
    load();
    return onPendingChange(load);
  }, [pid, date]);

  // 選了材料就顯示目前庫存（有網路時）
  useEffect(() => {
    setStock(null);
    if (!m || m.kind === 'concrete' || !navigator.onLine) return;
    Promise.all([
      supabase.from('stock_counts').select('*').eq('material_id', m.id).order('count_date'),
      supabase.from('material_ins').select('material_id,qty,log_date').eq('material_id', m.id),
      supabase.from('material_uses').select('material_id,qty,log_date').eq('material_id', m.id)
    ]).then(([c, i, u]) => setStock(stockAt(m, today(), c.data || [], i.data || [], u.data || [])));
  }, [mat, rows.length]);

  const pick = (v) => { setMat(v); setPer(M[v]?.per_unit ?? ''); setSpec(specList(M[v])[1] || specList(M[v])[0] || ''); setInPieces(false); };

  const save = async () => {
    if (!m || !qty) { setMsg('請選材料並輸入數量'); return; }
    if (m.kind === 'concrete' && !spec) { setMsg('請選磅數'); return; }
    setBusy(true); setMsg('');
    const id = uuid(); const created_at = new Date().toISOString();
    if (tab === 'in') {
      const row = { id, project_id: pid, log_date: date, material_id: mat, qty: Number(qty), per_unit: m.kind === 'pack' && per ? Number(per) : null, spec: m.kind === 'concrete' ? spec : null, vendor_id: vendor || null, location: loc.trim() || null, created_at };
      const photos = [];
      if (file) {
        const blob = await compressPhoto(file, `${m.name} 進場`);
        const phId = uuid(); const path = `${pid}/${date}/${phId}.jpg`;
        photos.push({ id: phId, path, blob, row: { id: phId, project_id: pid, material_in_id: id, path, log_date: date, in_report: false } });
      }
      localStorage.setItem(`mat-loc:${pid}`, loc);
      await saveOffline('material_ins', row, photos);
    } else {
      const base = m.kind === 'pack' && inPieces && Number(m.per_unit) > 0 ? Number(qty) / Number(m.per_unit) : Number(qty);
      await saveOffline('material_uses', { id, project_id: pid, log_date: date, material_id: mat, qty: Math.round(base * 1000) / 1000, building_id: ub || null, floor: uf || null, note: note.trim() || null, created_at });
    }
    setQty(''); setFile(null); setNote(''); setMsg('已儲存');
    setBusy(false);
  };

  const unitLabel = !m ? '' : m.kind === 'concrete' ? '米' : m.kind === 'pack' && inPieces ? m.sub_unit : m.unit;

  return (
    <MobileShell title="材料" sub={cfg.project.name}>
      <PendingBanner />
      <div className="daybar">
        <button className="btn" aria-label="前一天" onClick={() => setDate(addDays(date, -1))}>‹</button>
        <label className="d">{isToday ? `今天 ${fmtShort(date)}` : `補登 ${fmtShort(date)}`}
          <input type="date" aria-label="選擇日期" value={date} max={today()} onChange={(e) => e.target.value && e.target.value <= today() && setDate(e.target.value)} />
        </label>
        <button className="btn" aria-label="後一天" disabled={isToday} onClick={() => setDate(addDays(date, 1))}>›</button>
        {!isToday && <button className="btn" style={{ width: 'auto', padding: '0 12px', fontSize: 14 }} onClick={() => setDate(today())}>今天</button>}
      </div>
      <div className="seg">
        <button className={tab === 'in' ? 'on' : ''} onClick={() => { setTab('in'); setMsg(''); }}>進場</button>
        <button className={tab === 'use' ? 'on' : ''} onClick={() => { setTab('use'); setMsg(''); }}>使用</button>
      </div>

      <div className="card pad stack">
        <SearchPicker label={tab === 'in' ? '材料' : '用了什麼材料'} items={cfg.materials.map((x) => ({ id: x.id, name: x.name, hint: unitHint(x) }))} value={mat} onChange={pick} recentKey={`recent-mat:${pid}`}
          onCreate={navigator.onLine ? (name) => setCreating({ name }) : null} />
        {creating && <MaterialForm pid={pid} initialName={creating.name} onCancel={() => setCreating(null)} onDone={async (id) => { setCreating(null); await reload(); if (id) setMat(id); }} />}
        {tab === 'use' && m?.kind === 'concrete' && <div className="banner">混凝土進場就澆置，請切到「進場」登記，系統會自動算成使用量。</div>}
        {stock !== null && <div className="small muted">目前庫存約 <b style={{ color: 'var(--ink)' }}>{fmtQty(stock, m)}</b></div>}

        {m?.kind === 'concrete' && (
          <div className="label">磅數
            <div className="row wrap">{specList(m).map((s) => <button key={s} type="button" className="chip" style={spec === s ? { background: 'var(--navy)', color: '#fff' } : null} onClick={() => setSpec(s)}>{s} 磅</button>)}</div>
          </div>
        )}

        <div className="row" style={{ alignItems: 'flex-end' }}>
          <label className="label grow">數量<input className="input" inputMode="decimal" value={qty} onChange={(e) => setQty(num(e.target.value))} style={{ fontWeight: 700, fontSize: 17 }} /></label>
          {tab === 'use' && m?.kind === 'pack' ? (
            <div className="seg" style={{ width: 120 }}>
              <button className={!inPieces ? 'on' : ''} onClick={() => setInPieces(false)}>{m.unit}</button>
              <button className={inPieces ? 'on' : ''} onClick={() => setInPieces(true)}>{m.sub_unit}</button>
            </div>
          ) : (
            <div className="input" style={{ width: 90, display: 'flex', alignItems: 'center', background: 'var(--soft2)' }}>{unitLabel || '—'}</div>
          )}
        </div>

        {tab === 'in' && m?.kind === 'pack' && (
          <div className="row" style={{ alignItems: 'center', fontSize: 15, flexWrap: 'wrap' }}>
            這批 1 {m.unit}有 <input aria-label="這批每箱數量" className="input sm" style={{ width: 70 }} inputMode="decimal" value={per} onChange={(e) => setPer(num(e.target.value))} /> {m.sub_unit}
            {qty && per && <span className="small muted">　共約 {Number(qty) * Number(per)} {m.sub_unit}</span>}
          </div>
        )}
        {tab === 'use' && m?.kind === 'pack' && qty && inPieces && Number(m.per_unit) > 0 && <div className="small muted">約 {(Number(qty) / Number(m.per_unit)).toFixed(1)} {m.unit}</div>}

        {tab === 'in' ? (
          <>
            <SelectWithAdd label="廠商" value={vendor} onChange={setVendor} options={cfg.vendors} table="vendors" projectId={pid} onAdded={reload} allowEmpty placeholder="（不填）" />
            <label className="label">卸貨位置（選填）<input className="input" placeholder="例如：B 棟 1F 堆置區" value={loc} onChange={(e) => setLoc(e.target.value)} /></label>
            <label className="btn dashed" style={{ position: 'relative' }}>
              {file ? '已選送貨單照片（點此更換）' : '拍送貨單'}
              <input type="file" accept="image/*" capture="environment" style={{ position: 'absolute', inset: 0, opacity: 0 }} onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
          </>
        ) : (
          <>
            <div className="label">用在哪裡（選填）
              <div className="row">
                <select aria-label="棟別" className="select grow" value={ub} onChange={(e) => { setUb(e.target.value); setUf(''); }}><option value="">不指定</option>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                <select aria-label="樓層" className="select grow" value={uf} onChange={(e) => setUf(e.target.value)}><option value="">樓層</option>{buildingFloors(B[ub]).map((f) => <option key={f}>{f}</option>)}</select>
              </div>
            </div>
            <label className="label">備註（選填）<input className="input" placeholder="例如：浴室貼磚" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          </>
        )}
      </div>
      {msg && <div className={msg === '已儲存' ? 'banner' : 'error'}>{msg}</div>}
      <button className="btn primary big" disabled={busy || (tab === 'use' && m?.kind === 'concrete')} onClick={save}>{tab === 'in' ? '儲存進場記錄' : '儲存使用記錄'}{isToday ? '' : `（${fmtShort(date)}）`}</button>

      <div className="row between" style={{ padding: '4px 4px 0' }}>
        <div className="bold">{isToday ? '今日材料記錄' : `${fmtShort(date)} 材料記錄`}</div><div className="small muted">{rows.length} 筆</div>
      </div>
      {!rows.length && <div className="empty">{isToday ? '今天還沒有材料記錄' : '這天沒有材料記錄'}</div>}
      {rows.map((r) => {
        const mm = M[r.material_id];
        const sub = r._t === 'in'
          ? [V[r.vendor_id]?.name, r.location].filter(Boolean).join('，')
          : [r.building_id && `${B[r.building_id]?.name || ''} ${r.floor || ''}`, r.note].filter(Boolean).join('，');
        return (
          <div key={r._t + r.id} className="entry" style={{ cursor: 'default' }}>
            <span className={`tag ${r._t === 'in' ? 'green' : 'amber'}`}>{r._t === 'in' ? '進場' : '使用'}</span>
            <div className="grow">
              <div style={{ fontWeight: 500 }}>{mm?.name || '材料'} {fmtQty(r.qty, mm, r.per_unit, r.spec)}</div>
              <div className="small muted">{sub || '—'}</div>
            </div>
            <div className="tiny muted" style={{ textAlign: 'right' }}>{r.created_at ? fmtTime(r.created_at) : ''}{r._pending && <div className="tag amber">待上傳</div>}</div>
          </div>
        );
      })}
    </MobileShell>
  );
}
