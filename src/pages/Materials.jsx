import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { addDays, fmtShort, today, weekRange } from '../lib/dates';
import { uuid } from '../lib/offline';
import { fmtQty, stockAt } from '../lib/units';
import { DeskPage } from '../components/Shell';

export default function Materials() {
  const { pid, cfg } = useProject();
  const V = byId(cfg.vendors); const M = byId(cfg.materials); const B = byId(cfg.buildings);
  const [data, setData] = useState(null);
  const [count, setCount] = useState({});
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ mat: '', qty: '', pieces: false, b: '', f: '', note: '', date: today() });
  const d = today();
  const { start } = weekRange(d);

  const load = async () => {
    const [a, b, c] = await Promise.all([
      supabase.from('material_ins').select('*').eq('project_id', pid).order('log_date', { ascending: false }),
      supabase.from('material_uses').select('*').eq('project_id', pid).order('log_date', { ascending: false }),
      supabase.from('stock_counts').select('*').eq('project_id', pid).order('count_date')
    ]);
    setData({ ins: a.data || [], uses: b.data || [], counts: c.data || [] });
  };
  useEffect(() => { load(); }, [pid]);

  const saveCount = async (m) => {
    const qty = count[m.id];
    if (qty === undefined || qty === '') return;
    const { error } = await supabase.from('stock_counts').upsert({ project_id: pid, material_id: m.id, count_date: d, qty: Number(qty) }, { onConflict: 'material_id,count_date' });
    if (error) { setMsg(error.message); return; }
    setCount({ ...count, [m.id]: '' }); setMsg(`已記錄 ${m.name} 盤點，庫存以這次盤點為準重新計算`); load();
  };

  const fm = M[form.mat];
  const saveUse = async () => {
    if (!fm || !form.qty) { setMsg('請選材料並輸入用量'); return; }
    const qty = fm.kind === 'pack' && form.pieces && Number(fm.per_unit) > 0 ? Number(form.qty) / Number(fm.per_unit) : Number(form.qty);
    const { error } = await supabase.from('material_uses').insert({ id: uuid(), project_id: pid, log_date: form.date, material_id: fm.id, qty: Math.round(qty * 1000) / 1000, building_id: form.b || null, floor: form.f || null, note: form.note.trim() || null });
    if (error) { setMsg(error.message); return; }
    setMsg(`已記錄 ${fm.name} 使用 ${form.qty} ${form.pieces ? fm.sub_unit : fm.unit}`);
    setForm({ ...form, qty: '', note: '' }); load();
  };

  if (!data) return <DeskPage sub="物料" title="物料"><div className="spinner">讀取中…</div></DeskPage>;
  const { ins, uses, counts } = data;
  const sumW = (list, id) => list.filter((x) => x.material_id === id && x.log_date >= start).reduce((s, x) => s + Number(x.qty), 0);

  const normal = cfg.materials.filter((m) => m.kind !== 'concrete');
  const concrete = cfg.materials.filter((m) => m.kind === 'concrete');
  const concreteWeek = {};
  ins.filter((i) => M[i.material_id]?.kind === 'concrete' && i.log_date >= start).forEach((i) => { const k = i.spec || '未填'; concreteWeek[k] = (concreteWeek[k] || 0) + Number(i.qty); });
  const recent = [...ins.map((x) => ({ ...x, _t: 'in' })), ...uses.map((x) => ({ ...x, _t: 'use' }))]
    .filter((x) => x.log_date >= addDays(d, -30)).sort((a, b) => b.log_date.localeCompare(a.log_date) || (b.created_at || '').localeCompare(a.created_at || ''));

  return (
    <DeskPage sub="物料" title="物料：進場、使用、庫存">
      {msg && <div className="banner">{msg}</div>}

      <section className="card pad stack">
        <div className="title" style={{ fontSize: 16 }}>登記材料使用</div>
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <label className="label" style={{ width: 170 }}>材料<select className="select sm" value={form.mat} onChange={(e) => setForm({ ...form, mat: e.target.value, pieces: false })}><option value="">請選擇</option>{normal.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <label className="label" style={{ width: 110 }}>用量<input className="input sm" inputMode="decimal" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value.replace(/[^\d.]/g, '') })} /></label>
          {fm?.kind === 'pack'
            ? <div className="seg" style={{ width: 110 }}><button className={!form.pieces ? 'on' : ''} onClick={() => setForm({ ...form, pieces: false })}>{fm.unit}</button><button className={form.pieces ? 'on' : ''} onClick={() => setForm({ ...form, pieces: true })}>{fm.sub_unit}</button></div>
            : <span className="muted" style={{ paddingBottom: 10, width: 40 }}>{fm?.unit || ''}</span>}
          <label className="label" style={{ width: 120 }}>棟別<select className="select sm" value={form.b} onChange={(e) => setForm({ ...form, b: e.target.value, f: '' })}><option value="">不指定</option>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="label" style={{ width: 100 }}>樓層<select className="select sm" value={form.f} onChange={(e) => setForm({ ...form, f: e.target.value })}><option value="">—</option>{buildingFloors(B[form.b]).map((f) => <option key={f}>{f}</option>)}</select></label>
          <label className="label grow" style={{ minWidth: 140 }}>備註<input className="input sm" placeholder="例如：浴室貼磚" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          <label className="label" style={{ width: 150 }}>日期<input className="input sm" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          <button className="btn primary" style={{ height: 38 }} onClick={saveUse}>記錄</button>
        </div>
        <div className="tiny muted">現場也可以用手機的「材料 → 使用」登記。</div>
      </section>

      <section className="card">
        <div className="sec-head"><div><div className="title" style={{ fontSize: 16 }}>庫存</div><div className="tiny muted">庫存 = 最近一次盤點 ＋ 之後進場 － 之後使用。帳面和現場對不起來時，輸入「現場實際剩下」校正。</div></div></div>
        <div className="table-wrap">
          <table className="t" style={{ minWidth: 860 }}>
            <thead><tr><th>材料</th><th>本週進場</th><th>本週使用</th><th>目前庫存</th><th>提醒叫料</th><th>上次盤點</th><th>現場實際剩下</th></tr></thead>
            <tbody>
              {normal.map((m) => {
                const s = stockAt(m, d, counts, ins, uses);
                const low = s !== null && m.safety_stock != null && s < Number(m.safety_stock);
                const c = counts.filter((x) => x.material_id === m.id).pop();
                const wi = sumW(ins, m.id); const wu = sumW(uses, m.id);
                return (
                  <tr key={m.id}>
                    <td><b>{m.name}</b></td>
                    <td>{wi ? fmtQty(wi, m) : '—'}</td>
                    <td>{wu ? fmtQty(wu, m) : '—'}</td>
                    <td><b style={low ? { color: 'var(--red)' } : null}>{s !== null ? fmtQty(s, m) : '—'}</b>{low && <span className="tag red" style={{ marginLeft: 6 }}>該叫料了</span>}</td>
                    <td className="muted">{m.safety_stock != null ? `少於 ${m.safety_stock} ${m.unit}` : '—'}</td>
                    <td className="muted">{c ? `${fmtShort(c.count_date)} ${c.qty} ${m.unit}` : '—'}</td>
                    <td><div className="row"><input aria-label={`${m.name}現場剩下`} className="input sm" style={{ width: 80 }} inputMode="decimal" placeholder={m.unit} value={count[m.id] ?? ''} onChange={(e) => setCount({ ...count, [m.id]: e.target.value.replace(/[^\d.]/g, '') })} /><button className="btn sm soft" onClick={() => saveCount(m)}>校正</button></div></td>
                  </tr>
                );
              })}
              {!normal.length && <tr><td colSpan={7} className="empty">還沒有材料，請到「案場設定」新增</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {concrete.length > 0 && (
        <section className="card pad stack" style={{ gap: 8 }}>
          <div className="title" style={{ fontSize: 16 }}>本週混凝土澆置</div>
          {!Object.keys(concreteWeek).length ? <div className="muted small">本週沒有混凝土進場</div> : (
            <div className="row wrap">{Object.entries(concreteWeek).map(([k, v]) => <span key={k} className="chip">{k} 磅：<b>{v} 米</b></span>)}<span className="chip">合計 <b>{Object.values(concreteWeek).reduce((a, b) => a + b, 0)} 米</b></span></div>
          )}
        </section>
      )}

      <section className="card">
        <div className="sec-head"><div className="title" style={{ fontSize: 16 }}>最近 30 天記錄</div></div>
        <div className="table-wrap">
          <table className="t" style={{ minWidth: 700 }}>
            <thead><tr><th>日期</th><th></th><th>材料</th><th>數量</th><th>廠商／位置</th><th>備註</th></tr></thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r._t + r.id}>
                  <td className="muted">{fmtShort(r.log_date)}</td>
                  <td><span className={`tag ${r._t === 'in' ? 'green' : 'amber'}`}>{r._t === 'in' ? '進場' : '使用'}</span></td>
                  <td>{M[r.material_id]?.name}</td>
                  <td>{fmtQty(r.qty, M[r.material_id], r.per_unit, r.spec)}</td>
                  <td>{r._t === 'in' ? (V[r.vendor_id]?.name || '—') : (r.building_id ? `${B[r.building_id]?.name || ''} ${r.floor || ''}` : '—')}</td>
                  <td className="muted">{r._t === 'in' ? (r.location || '') : (r.note || '')}</td>
                </tr>
              ))}
              {!recent.length && <tr><td colSpan={6} className="empty">還沒有記錄</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </DeskPage>
  );
}
