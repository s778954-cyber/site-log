import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useProject } from '../lib/data';
import { DEFAULT_SPECS, KINDS } from '../lib/units';

const UNIT_SUGGEST = ['包', '桶', '支', '噸', '個', '卷', '片', 'm²'];

// 新增／修改材料：先選「怎麼算數量」，再用一句話填單位
export default function MaterialForm({ pid, mat, initialName = '', onDone, onCancel }) {
  const [name, setName] = useState(mat?.name || initialName);
  const [kind, setKind] = useState(mat?.kind || 'simple');
  const [unit, setUnit] = useState(mat?.kind === 'pack' ? mat.unit : mat?.unit || '包');
  const [packUnit, setPackUnit] = useState(mat?.kind === 'pack' ? mat.unit : '箱');
  const [per, setPer] = useState(mat?.per_unit ?? '');
  const [sub, setSub] = useState(mat?.sub_unit || '片');
  const [specs, setSpecs] = useState(() => (mat?.specs || DEFAULT_SPECS).split(',').filter(Boolean));
  const [newSpec, setNewSpec] = useState('');
  const [safety, setSafety] = useState(mat?.safety_stock ?? '');
  const [tradeId, setTradeId] = useState(mat?.trade_id || '');
  const { cfg } = useProject() || {};
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) { setErr('請填材料名稱'); return; }
    if (kind === 'pack' && !(Number(per) > 0)) { setErr('請填 1 箱裡面有幾片'); return; }
    const row = {
      name: name.trim(), kind,
      unit: kind === 'concrete' ? '米' : kind === 'pack' ? (packUnit || '箱') : (unit || '個'),
      sub_unit: kind === 'pack' ? (sub || '片') : null,
      per_unit: kind === 'pack' ? Number(per) : null,
      specs: kind === 'concrete' ? specs.join(',') : null,
      safety_stock: kind === 'concrete' || safety === '' ? null : Number(safety),
      trade_id: tradeId || null
    };
    setBusy(true); setErr('');
    const q = mat ? supabase.from('materials').update(row).eq('id', mat.id).select().single() : supabase.from('materials').insert({ ...row, project_id: pid }).select().single();
    const { data, error } = await q;
    setBusy(false);
    if (error) setErr(error.message); else onDone(data?.id);
  };

  const remove = async () => {
    if (!confirm(`確定刪除「${mat.name}」？這個材料的進場和使用記錄也會一起刪除。`)) return;
    const { error } = await supabase.from('materials').delete().eq('id', mat.id);
    if (error) setErr(error.message); else onDone();
  };

  const box = { border: '1px solid var(--line2)', borderRadius: 10, padding: '12px 14px', textAlign: 'left', cursor: 'pointer', background: '#fff' };
  const on = { ...box, border: '2px solid var(--navy)', background: '#EFF4FA' };
  const inline = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 16 };

  return (
    <div className="stack" style={{ border: '1px solid var(--line2)', borderRadius: 12, padding: 16, background: 'var(--soft2)' }}>
      <div className="bold" style={{ fontSize: 16 }}>{mat ? `修改「${mat.name}」` : '新增材料'}</div>
      <label className="label">材料名稱<input className="input" autoFocus placeholder="例如：60×60 磁磚、水泥、預拌混凝土" value={name} onChange={(e) => setName(e.target.value)} /></label>

      <div className="label">怎麼算數量？
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
          {KINDS.map((k) => (
            <button key={k.value} type="button" style={kind === k.value ? on : box} onClick={() => setKind(k.value)}>
              <div className="bold" style={{ color: 'var(--ink)' }}>{k.label}</div>
              <div className="tiny muted">{k.hint}</div>
            </button>
          ))}
        </div>
      </div>

      {kind === 'simple' && (
        <div className="stack" style={{ gap: 8 }}>
          <div style={inline}>單位是
            <input aria-label="單位" className="input sm" style={{ width: 80 }} value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <div className="row wrap">{UNIT_SUGGEST.map((u) => <button key={u} type="button" className="chip" onClick={() => setUnit(u)}>{u}</button>)}</div>
        </div>
      )}

      {kind === 'pack' && (
        <div className="stack" style={{ gap: 6 }}>
          <div style={inline}>
            1 <input aria-label="大單位" className="input sm" style={{ width: 64 }} value={packUnit} onChange={(e) => setPackUnit(e.target.value)} />
            裡面有 <input aria-label="每箱數量" className="input sm" style={{ width: 80 }} inputMode="decimal" placeholder="6" value={per} onChange={(e) => setPer(e.target.value.replace(/[^\d.]/g, ''))} />
            <input aria-label="小單位" className="input sm" style={{ width: 64 }} value={sub} onChange={(e) => setSub(e.target.value)} />
          </div>
          <div className="tiny muted">例：60×60 磁磚「1 箱裡面有 4 片」。每批進場可以再改這批實際的片數。</div>
        </div>
      )}

      {kind === 'concrete' && (
        <div className="stack" style={{ gap: 8 }}>
          <div style={inline}>單位：<b>米</b><span className="small muted">（立方米 m³）</span></div>
          <div className="label">常用磅數（進場時點選）
            <div className="row wrap">
              {specs.map((s) => (
                <span key={s} className="chip" style={{ display: 'inline-flex', gap: 6 }}>{s} 磅
                  <button type="button" aria-label={`移除 ${s}`} className="link" style={{ padding: 0, color: 'var(--muted)' }} onClick={() => setSpecs(specs.filter((x) => x !== s))}>×</button>
                </span>
              ))}
              <input aria-label="新增磅數" className="input sm" style={{ width: 90 }} placeholder="例：3500" value={newSpec} inputMode="numeric"
                onChange={(e) => setNewSpec(e.target.value.replace(/\D/g, ''))}
                onKeyDown={(e) => { if (e.key === 'Enter' && newSpec) { setSpecs([...new Set([...specs, newSpec])]); setNewSpec(''); } }} />
              <button type="button" className="btn sm" disabled={!newSpec} onClick={() => { setSpecs([...new Set([...specs, newSpec])]); setNewSpec(''); }}>加入</button>
            </div>
          </div>
          <div className="tiny muted">混凝土進場就澆置，不計算庫存；週報會統計每種磅數各澆了幾米。</div>
        </div>
      )}

      {kind !== 'concrete' && (
        <div style={inline} className="small">剩下少於
          <input aria-label="安全庫存" className="input sm" style={{ width: 80 }} inputMode="decimal" value={safety} onChange={(e) => setSafety(e.target.value.replace(/[^\d.]/g, ''))} />
          {kind === 'pack' ? packUnit : unit} 時提醒叫料<span className="muted">（選填）</span>
        </div>
      )}

      {kind !== 'concrete' && cfg?.trades?.length > 0 && (
        <div style={inline} className="small">主要使用工種
          <select aria-label="主要使用工種" className="select sm" style={{ width: 130 }} value={tradeId} onChange={(e) => setTradeId(e.target.value)}>
            <option value="">不指定</option>{cfg.trades.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <span className="muted">（選填，週報用來算每人用量）</span>
        </div>
      )}

      {err && <div className="error">{err}</div>}
      <div className="row wrap">
        <button className="btn primary" disabled={busy} onClick={save}>儲存</button>
        <button className="btn" onClick={onCancel}>取消</button>
        {mat && <button className="btn danger" style={{ marginLeft: 'auto' }} onClick={remove}>刪除這個材料</button>}
      </div>
    </div>
  );
}
