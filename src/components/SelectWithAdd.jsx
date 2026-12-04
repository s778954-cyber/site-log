import { useState } from 'react';
import { addItem } from '../lib/data';

// 下拉選單，最下面一行「＋ 新增…」，現場遇到清單沒有的可以馬上加
export default function SelectWithAdd({ label, value, onChange, options, table, projectId, onAdded, withUnit = false, placeholder = '請選擇', allowEmpty = false }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    if (!name.trim()) return;
    if (!navigator.onLine) { setErr('新增項目需要網路，請先選現有的或稍後再加'); return; }
    setBusy(true); setErr('');
    try {
      const row = { project_id: projectId, name: name.trim() };
      if (withUnit) row.unit = unit.trim() || '個';
      const created = await addItem(table, row);
      await onAdded?.();
      onChange(created.id);
      setAdding(false); setName(''); setUnit('');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="label">
      <span className="row between">{label}{!adding && <button type="button" className="link" style={{ fontSize: 13, padding: 0 }} onClick={() => setAdding(true)}>＋ 新增{label.replace("指派", "")}</button>}</span>
      {!adding ? (
        <select className="select" value={value || ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="" disabled={!allowEmpty}>{placeholder}</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}{o.unit ? `（${o.unit}）` : ''}</option>)}
        </select>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row">
            <input className="input grow" autoFocus placeholder={`新的${label}名稱`} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
            {withUnit && <input className="input" style={{ width: 80 }} placeholder="單位" value={unit} onChange={(e) => setUnit(e.target.value)} />}
          </div>
          <div className="row">
            <button type="button" className="btn primary grow" disabled={busy} onClick={submit}>新增</button>
            <button type="button" className="btn" onClick={() => { setAdding(false); setErr(''); }}>取消</button>
          </div>
          {err && <div className="error">{err}</div>}
        </div>
      )}
    </div>
  );
}
