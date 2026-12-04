import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { addDays, fmtShort, today, weekRange } from '../lib/dates';
import { uuid } from '../lib/offline';
import { fmtQty, specList, stockAt, unitHint } from '../lib/units';
import SearchPicker from '../components/SearchPicker';
import MaterialForm from '../components/MaterialForm';
import { DeskPage } from '../components/Shell';

export default function Materials() {
  const { pid, cfg, reload } = useProject();
  const V = byId(cfg.vendors); const M = byId(cfg.materials); const B = byId(cfg.buildings);
  const [data, setData] = useState(null);
  const [count, setCount] = useState({});
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ tab: 'in', mat: '', qty: '', pieces: false, per: '', spec: '', vendor: '', loc: '', b: '', f: '', note: '', date: today() });
  const [creating, setCreating] = useState(null);
  const [q, setQ] = useState('');
  const [showRecent, setShowRecent] = useState(false);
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
  const pickMat = (id) => { const m = M[id]; setForm((f) => ({ ...f, mat: id, pieces: false, per: m?.per_unit ?? '', spec: specList(m)[1] || specList(m)[0] || '' })); };
  const saveRecord = async () => {
    if (!fm || !form.qty) { setMsg('請選材料並輸入數量'); return; }
    let error;
    if (form.tab === 'in') {
      if (fm.kind === 'concrete' && !form.spec) { setMsg('請選磅數'); return; }
      ({ error } = await supabase.from('material_ins').insert({ id: uuid(), project_id: pid, log_date: form.date, material_id: fm.id, qty: Number(form.qty), per_unit: fm.kind === 'pack' && form.per ? Number(form.per) : null, spec: fm.kind === 'concrete' ? form.spec : null, vendor_id: form.vendor || null, location: form.loc.trim() || null }));
    } else {
      const qty = fm.kind === 'pack' && form.pieces && Number(fm.per_unit) > 0 ? Number(form.qty) / Number(fm.per_unit) : Number(form.qty);
      ({ error } = await supabase.from('material_uses').insert({ id: uuid(), project_id: pid, log_date: form.date, material_id: fm.id, qty: Math.round(qty * 1000) / 1000, building_id: form.b || null, floor: form.f || null, note: form.note.trim() || null }));
    }
    if (error) { setMsg(error.message); return; }
    setMsg(`已記錄 ${fm.name} ${form.tab === 'in' ? '進場' : '使用'} ${form.qty} ${fm.kind === 'concrete' ? '米' : form.pieces ? fm.sub_unit : fm.unit}`);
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
        <div className="row between wrap">
          <div className="title" style={{ fontSize: 16 }}>登記材料</div>
          <div className="seg" style={{ width: 200 }}>
            <button className={form.tab === 'in' ? 'on' : ''} onClick={() => setForm({ ...form, tab: 'in' })}>進場</button>
            <button className={form.tab === 'use' ? 'on' : ''} onClick={() => setForm({ ...form, tab: 'use' })}>使用</button>
          </div>
        </div>
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <div style={{ width: 230 }}>
            <SearchPicker label="材料" size="sm" items={cfg.materials.map((m) => ({ id: m.id, name: m.name, hint: unitHint(m) }))} value={form.mat} onChange={pickMat} recentKey={`recent-mat:${pid}`} onCreate={(name) => setCreating({ name })} />
          </div>
          {fm?.kind === 'concrete' && form.tab === 'in' && (
            <div className="label">磅數<div className="row">{specList(fm).map((s) => <button key={s} type="button" className="chip" style={form.spec === s ? { background: 'var(--navy)', color: '#fff' } : null} onClick={() => setForm({ ...form, spec: s })}>{s}</button>)}</div></div>
          )}
          <label className="label" style={{ width: 100 }}>數量<input className="input sm" inputMode="decimal" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value.replace(/[^\d.]/g, '') })} /></label>
          {form.tab === 'use' && fm?.kind === 'pack'
            ? <div className="seg" style={{ width: 110 }}><button className={!form.pieces ? 'on' : ''} onClick={() => setForm({ ...form, pieces: false })}>{fm.unit}</button><button className={form.pieces ? 'on' : ''} onClick={() => setForm({ ...form, pieces: true })}>{fm.sub_unit}</button></div>
            : <span className="muted" style={{ paddingBottom: 10, minWidth: 24 }}>{fm ? (fm.kind === 'concrete' ? '米' : fm.unit) : ''}</span>}
          {form.tab === 'in' && fm?.kind === 'pack' && (
            <label className="label" style={{ width: 120 }}>這批 1 {fm.unit}幾{fm.sub_unit}<input className="input sm" inputMode="decimal" value={form.per} onChange={(e) => setForm({ ...form, per: e.target.value.replace(/[^\d.]/g, '') })} /></label>
          )}
          {form.tab === 'in' ? (
            <>
              <label className="label" style={{ width: 150 }}>廠商<select className="select sm" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })}><option value="">（不填）</option>{cfg.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
              <label className="label grow" style={{ minWidth: 140 }}>卸貨位置<input className="input sm" placeholder="選填" value={form.loc} onChange={(e) => setForm({ ...form, loc: e.target.value })} /></label>
            </>
          ) : (
            <>
              <label className="label" style={{ width: 110 }}>棟別<select className="select sm" value={form.b} onChange={(e) => setForm({ ...form, b: e.target.value, f: '' })}><option value="">不指定</option>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
              <label className="label" style={{ width: 90 }}>樓層<select className="select sm" value={form.f} onChange={(e) => setForm({ ...form, f: e.target.value })}><option value="">—</option>{buildingFloors(B[form.b]).map((f) => <option key={f}>{f}</option>)}</select></label>
              <label className="label grow" style={{ minWidth: 140 }}>備註<input className="input sm" placeholder="例如：浴室貼磚" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
            </>
          )}
          <label className="label" style={{ width: 150 }}>日期<input className="input sm" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          <button className="btn primary" style={{ height: 38 }} disabled={form.tab === 'use' && fm?.kind === 'concrete'} onClick={saveRecord}>記錄</button>
        </div>
        {form.tab === 'use' && fm?.kind === 'concrete' && <div className="small" style={{ color: 'var(--amber-ink)' }}>混凝土進場就澆置，請切到「進場」登記，系統會自動算成使用量。</div>}
        {creating && <MaterialForm pid={pid} initialName={creating.name} onCancel={() => setCreating(null)} onDone={async (id) => { setCreating(null); await reload(); if (id) pickMat(id); }} />}
        <div className="tiny muted">材料欄可以直接打字搜尋；找不到就選「＋ 新增」。現場也可以用手機的「材料」頁登記。</div>
      </section>

      <section className="card">
        <div className="sec-head"><div><div className="title" style={{ fontSize: 16 }}>庫存</div><div className="tiny muted">庫存 = 最近一次盤點 ＋ 之後進場 － 之後使用。帳面和現場對不起來時，輸入「現場實際剩下」校正。</div></div>
          <input aria-label="搜尋材料" className="input sm" style={{ width: 200 }} placeholder="搜尋材料" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="table-wrap">
          <table className="t" style={{ minWidth: 860 }}>
            <thead><tr><th>材料</th><th>本週進場</th><th>本週使用</th><th>目前庫存</th><th>提醒叫料</th><th>上次盤點</th><th>現場實際剩下</th></tr></thead>
            <tbody>
              {normal.filter((m) => !q || m.name.includes(q)).map((m) => {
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
        <button className="sec-head" style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', borderBottom: showRecent ? '1px solid var(--line)' : 'none' }} onClick={() => setShowRecent(!showRecent)}>
          <span className="title" style={{ fontSize: 16 }}>最近 30 天記錄 <span className="small muted" style={{ fontWeight: 400 }}>{recent.length} 筆</span></span>
          <span className="link">{showRecent ? '收起 ▴' : '展開 ▾'}</span>
        </button>
        {showRecent && <div className="table-wrap">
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
        </div>}
      </section>
    </DeskPage>
  );
}
