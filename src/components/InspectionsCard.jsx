import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { addDays, fmtShort, today } from '../lib/dates';
import Modal from './Modal';

export const RESULT = { pass: '合格', fail: '待改善', pending: '待結果' };
export const RESULT_TAG = { pass: 'green', fail: 'red', pending: 'amber' };
const RTAG = { pass: 'green', fail: 'red', pending: 'amber' };
const ITEMS = { inspect: ['鋼筋查驗', '模板查驗', '水電預埋查驗', '防水查驗', '監造查驗', '業主查驗', '自主檢查'], test: ['混凝土試體抗壓（7 天）', '混凝土試體抗壓（28 天）', '坍度試驗', '氯離子檢測', '材料送驗'] };

// 查驗／試驗：當天的紀錄，加上以前「待結果」的試驗（例如 28 天試體）
export function useInspections(pid, date) {
  const [list, setList] = useState([]);
  const [pending, setPending] = useState([]);
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from('inspections').select('*').eq('project_id', pid).eq('log_date', date).order('created_at'),
      supabase.from('inspections').select('*').eq('project_id', pid).eq('result', 'pending').lt('log_date', date).order('due_date')
    ]);
    setList(a.data || []); setPending(b.data || []);
  }, [pid, date]);
  useEffect(() => { load(); }, [load]);
  return { list, pending, load };
}

export function InspectionForm({ date, item, onClose, onSaved, pickDate = false }) {
  const { pid, cfg } = useProject();
  const B = byId(cfg.buildings);
  const [v, setV] = useState(() => ({
    kind: item?.kind || 'inspect', item: item?.item || '', b: item?.building_id || '', f: item?.floor || '',
    by: item?.by_whom || '', result: item?.result || 'pass', value: item?.value || '', due: item?.due_date || '', note: item?.note || '',
    d: item?.log_date || date
  }));
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (p) => setV((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!v.item.trim()) { setErr('請填項目'); return; }
    setBusy(true);
    if (pickDate && !v.d) { setErr('請選日期'); return; }
    const row = { project_id: pid, log_date: pickDate ? v.d : (item?.log_date || date), kind: v.kind, item: v.item.trim(), building_id: v.b || null, floor: v.f || null, by_whom: v.by.trim() || null, result: v.result, value: v.value.trim() || null, due_date: v.result === 'pending' && v.due ? v.due : null, note: v.note.trim() || null };
    const { error } = item ? await supabase.from('inspections').update(row).eq('id', item.id) : await supabase.from('inspections').insert(row);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onSaved(); onClose();
  };
  const remove = async () => {
    if (!confirm('刪除這筆查驗／試驗？')) return;
    await supabase.from('inspections').delete().eq('id', item.id); onSaved(); onClose();
  };
  const pickItem = (it) => set({ item: it, due: it.includes('28 天') ? addDays(v.d || date, 28) : it.includes('7 天') ? addDays(v.d || date, 7) : v.due, result: it.includes('天）') ? 'pending' : v.result });
  return (
    <Modal title={item ? '修改查驗／試驗' : '新增查驗／試驗'} onClose={onClose} footer={<>
      {item && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={remove}>刪除</button>}
      <button className="btn" onClick={onClose}>取消</button>
      <button className="btn primary" disabled={busy} onClick={save}>儲存</button>
    </>}>
      {pickDate && <label className="label">日期<input className="input" type="date" value={v.d || ''} max={today()} onChange={(e) => set({ d: e.target.value })} /></label>}
      <div className="seg"><button className={v.kind === 'inspect' ? 'on' : ''} onClick={() => set({ kind: 'inspect' })}>查驗</button><button className={v.kind === 'test' ? 'on' : ''} onClick={() => set({ kind: 'test' })}>試驗</button></div>
      <label className="label">項目
        <input className="input" value={v.item} onChange={(e) => set({ item: e.target.value })} placeholder={v.kind === 'inspect' ? '例如：5F 版筋查驗' : '例如：混凝土試體抗壓（28 天）'} />
      </label>
      <div className="row wrap" style={{ gap: 6, marginTop: -4 }}>{ITEMS[v.kind].map((it) => <button key={it} className={`chip ${v.item === it ? 'on' : ''}`} onClick={() => pickItem(it)}>{it}</button>)}</div>
      <div className="row">
        <label className="label grow">棟別（選填）<select className="select" value={v.b} onChange={(e) => set({ b: e.target.value, f: '' })}><option value="">不指定</option>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="label grow">樓層<select className="select" value={v.f} disabled={!v.b} onChange={(e) => set({ f: e.target.value })}><option value="">不指定</option>{buildingFloors(B[v.b]).slice().reverse().map((f) => <option key={f}>{f}</option>)}</select></label>
        <label className="label grow">查驗單位<input className="input" value={v.by} onChange={(e) => set({ by: e.target.value })} placeholder="監造／業主／自主" /></label>
      </div>
      <div className="label">結果<div className="seg">{Object.entries(RESULT).map(([k, l]) => <button key={k} className={v.result === k ? 'on' : ''} onClick={() => set({ result: k })}>{l}</button>)}</div></div>
      <div className="row">
        <label className="label grow">數值（選填）<input className="input" value={v.value} onChange={(e) => set({ value: e.target.value })} placeholder="例如：285 kgf/cm²、坍度 15 cm" /></label>
        {v.result === 'pending' && <label className="label" style={{ width: 180 }}>預計出結果<input className="input" type="date" value={v.due} onChange={(e) => set({ due: e.target.value })} /></label>}
      </div>
      <label className="label">備註（選填）<input className="input" value={v.note} onChange={(e) => set({ note: e.target.value })} /></label>
      {err && <div className="error">{err}</div>}
    </Modal>
  );
}

export function InspRow({ x, B, onClick }) {
  return (
    <div className={`insp-row ${onClick ? 'click' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} onKeyDown={(e) => onClick && e.key === 'Enter' && onClick()}>
      <div className="grow">
        <div><span className="tiny muted" style={{ marginRight: 6 }}>{x.kind === 'test' ? '試驗' : '查驗'}</span><b>{x.item}</b></div>
        <div className="tiny muted">{[x.building_id && `${B[x.building_id]?.name || ''} ${x.floor || ''}`, x.by_whom, x.value, x.result === 'pending' && x.due_date && `預計 ${fmtShort(x.due_date)} 出結果`].filter(Boolean).join('，')}</div>
      </div>
      <span className={`tag ${RTAG[x.result]}`}>{RESULT[x.result]}</span>
    </div>
  );
}

export default function InspectionsCard({ date, locked }) {
  const { pid, cfg } = useProject();
  const B = byId(cfg.buildings);
  const { list, pending, load } = useInspections(pid, date);
  const [edit, setEdit] = useState(null);
  const canEdit = !locked && cfg.role !== 'viewer';
  return (
    <section className="card pad stack" style={{ gap: 10 }}>
      <div className="row between">
        <div className="title" style={{ fontSize: 16 }}>查驗／試驗</div>
        {canEdit && <button className="btn sm" onClick={() => setEdit('new')}>＋ 新增</button>}
      </div>
      {!list.length && <div className="small muted">今天沒有查驗或試驗</div>}
      {list.map((x) => <InspRow key={x.id} x={x} B={B} onClick={canEdit ? () => setEdit(x) : null} />)}
      {pending.length > 0 && (
        <div className="stack" style={{ gap: 6, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
          <div className="tiny muted">之前的試驗還在等結果，出來後點一下補上</div>
          {pending.map((x) => <InspRow key={x.id} x={{ ...x, item: `${fmtShort(x.log_date)} ${x.item}` }} B={B} onClick={cfg.role !== 'viewer' ? () => setEdit(x) : null} />)}
        </div>
      )}
      {edit && <InspectionForm date={date} item={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={load} />}
    </section>
  );
}
