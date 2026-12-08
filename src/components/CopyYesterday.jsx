import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { fmtShort } from '../lib/dates';
import { uuid } from '../lib/offline';
import Modal from './Modal';

// 從上一個有記錄的日子複製出工記錄（工地每天的內容很像，勾選後只改有變動的）
export default function CopyYesterday({ date, onClose, onSaved }) {
  const { pid, cfg } = useProject();
  const B = byId(cfg.buildings); const T = byId(cfg.trades);
  const [src, setSrc] = useState(null);
  const [rows, setRows] = useState([]);
  const [pick, setPick] = useState({});
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      const { data: last } = await supabase.from('entries').select('log_date').eq('project_id', pid).eq('kind', 'work').lt('log_date', date).order('log_date', { ascending: false }).limit(1);
      const d = last?.[0]?.log_date;
      if (!d) { setSrc(''); return; }
      const { data } = await supabase.from('entries').select('*').eq('project_id', pid).eq('kind', 'work').eq('log_date', d).order('created_at');
      setSrc(d); setRows(data || []);
      setPick(Object.fromEntries((data || []).map((r) => [r.id, true])));
    })();
  }, [pid, date]);

  const n = rows.filter((r) => pick[r.id]).length;
  const run = async () => {
    setBusy(true); setErr('');
    const now = Date.now();
    const out = rows.filter((r) => pick[r.id]).map((r, i) => ({
      id: uuid(), project_id: pid, log_date: date, kind: 'work', building_id: r.building_id, floor: r.floor, trade_id: r.trade_id, vendor_id: r.vendor_id || null,
      headcount: r.headcount, content: r.content, moved_period: r.moved_period, moved_building_id: r.moved_building_id, moved_floor: r.moved_floor,
      created_at: new Date(now + i).toISOString()
    }));
    const { error } = await supabase.from('entries').insert(out);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onSaved(); onClose();
  };

  return (
    <Modal title="從前一天複製出工記錄" width={620} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>取消</button>
      <button className="btn primary" disabled={!n || busy} onClick={run}>{busy ? '複製中…' : `複製 ${n} 筆到 ${fmtShort(date)}`}</button>
    </>}>
      {src === null && <div className="muted">讀取中…</div>}
      {src === '' && <div className="muted">之前沒有出工記錄可以複製</div>}
      {src && (
        <>
          <div className="small muted">來源：{fmtShort(src)}，共 {rows.length} 筆。不需要的取消勾選，複製後可以再點每一筆修改人數。照片不會複製。</div>
          <div className="stack" style={{ gap: 6, maxHeight: '50vh', overflowY: 'auto' }}>
            {rows.map((r) => (
              <label key={r.id} className="insp-row click" style={{ cursor: 'pointer' }}>
                <input type="checkbox" checked={!!pick[r.id]} onChange={(e) => setPick({ ...pick, [r.id]: e.target.checked })} style={{ width: 18, height: 18 }} />
                <span className="loc-cell" style={{ width: 90 }}><small>{B[r.building_id]?.name || ''}</small>{r.floor}</span>
                <span className="grow">{T[r.trade_id]?.name || '—'}{r.vendor_id ? `（${cfg.vendors.find((v) => v.id === r.vendor_id)?.name || ''}）` : ''} <b className="num">{r.headcount}</b> 人<span className="muted">　{r.content}</span></span>
              </label>
            ))}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="link small" onClick={() => setPick(Object.fromEntries(rows.map((r) => [r.id, true])))}>全選</button>
            <button className="link small" onClick={() => setPick({})}>全不選</button>
          </div>
        </>
      )}
      {err && <div className="error">{err}</div>}
    </Modal>
  );
}
