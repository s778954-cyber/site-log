import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useProject } from '../lib/data';

export const vendorsOfTrade = (cfg, tid) => (tid ? cfg.vendors.filter((v) => v.trade_id === tid).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)) : []);

// 選廠商：工種有 2 家以上才要選；只有 1 家自動帶入；沒設就不出現（可以順手新增）
export default function VendorPicker({ trade, value, onChange, chips = false }) {
  const { pid, cfg, reload } = useProject();
  const list = vendorsOfTrade(cfg, trade);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');

  useEffect(() => {
    if (!trade) { if (value) onChange(''); return; }
    if (value && !list.some((v) => v.id === value)) onChange(list.length === 1 ? list[0].id : '');
    else if (!value && list.length === 1) onChange(list[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trade, list.length]);

  const add = async () => {
    const n = name.trim(); if (!n) return;
    const { data, error } = await supabase.from('vendors').insert({ project_id: pid, name: n, trade_id: trade, sort: cfg.vendors.length }).select().single();
    if (error) { alert(error.message); return; }
    await reload(); onChange(data.id); setAdding(false); setName('');
  };
  if (!trade) return null;

  const addUi = adding ? (
    <span className="row" style={{ gap: 6, flex: '1 1 220px', minWidth: 0 }}>
      <input className="input sm" style={{ flex: 1, minWidth: 0 }} autoFocus placeholder="廠商名稱" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); if (e.key === 'Escape') setAdding(false); }} />
      <button className="btn sm primary" onClick={add}>新增</button>
      <button className="btn sm" onClick={() => setAdding(false)}>取消</button>
    </span>
  ) : <button className="link small" style={{ padding: '2px 0' }} onClick={() => setAdding(true)}>＋ 新增廠商</button>;

  if (list.length === 0) return cfg.role === 'viewer' ? null : <div className="row wrap small muted" style={{ gap: 8 }}>這個工種還沒有廠商{addUi}</div>;
  if (list.length === 1) return <div className="row wrap small" style={{ gap: 8 }}><span className="muted">廠商</span><b>{list[0].name}</b>{cfg.role !== 'viewer' && addUi}</div>;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row between wrap"><span className="label" style={{ flexDirection: 'row' }}>廠商</span>{cfg.role !== 'viewer' && addUi}</div>
      {chips ? (
        <div className="hscroll" role="group" aria-label="廠商">
          {list.map((v) => <button key={v.id} className={`chip big ${value === v.id ? 'on' : ''}`} onClick={() => onChange(value === v.id ? '' : v.id)}>{v.name}</button>)}
        </div>
      ) : (
        <select aria-label="廠商" className="select" value={value || ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">未指定</option>{list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      )}
    </div>
  );
}
