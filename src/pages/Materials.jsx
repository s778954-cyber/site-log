import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { addDays, fmtShort, today, weekRange } from '../lib/dates';
import { DeskPage } from '../components/Shell';
import { fmtQty } from '../lib/units';

export default function Materials() {
  const { pid, cfg } = useProject();
  const V = byId(cfg.vendors); const M = byId(cfg.materials);
  const [ins, setIns] = useState(null);
  const [counts, setCounts] = useState([]);
  const [input, setInput] = useState({});
  const [msg, setMsg] = useState('');
  const d = today();
  const { start } = weekRange(d);

  const load = async () => {
    const [a, b] = await Promise.all([
      supabase.from('material_ins').select('*').eq('project_id', pid).order('log_date', { ascending: false }),
      supabase.from('stock_counts').select('*').eq('project_id', pid).order('count_date')
    ]);
    setIns(a.data || []); setCounts(b.data || []);
  };
  useEffect(() => { load(); }, [pid]);

  const saveCount = async (m) => {
    const qty = input[m.id];
    if (qty === undefined || qty === '') return;
    const { error } = await supabase.from('stock_counts').upsert({ project_id: pid, material_id: m.id, count_date: d, qty: Number(qty) }, { onConflict: 'material_id,count_date' });
    if (error) { setMsg(error.message); return; }
    setInput({ ...input, [m.id]: '' }); setMsg(`已記錄 ${m.name} 盤點`); load();
  };

  if (!ins) return <DeskPage sub="物料" title="物料"><div className="spinner">讀取中…</div></DeskPage>;

  const rows = cfg.materials.map((m) => {
    const c = counts.filter((x) => x.material_id === m.id).pop();
    const after = ins.filter((i) => i.material_id === m.id && (!c || i.log_date > c.count_date)).reduce((s, i) => s + Number(i.qty), 0);
    const stock = c ? Number(c.qty) + after : null;
    const weekIn = ins.filter((i) => i.material_id === m.id && i.log_date >= start).reduce((s, i) => s + Number(i.qty), 0);
    const low = stock !== null && m.safety_stock !== null && m.safety_stock !== undefined && stock < Number(m.safety_stock);
    return { m, c, stock, weekIn, low };
  });

  return (
    <DeskPage sub="物料" title="物料：進場與庫存">
      {msg && <div className="banner">{msg}</div>}
      <section className="card">
        <div className="sec-head">
          <div><div className="title" style={{ fontSize: 16 }}>現場還剩多少？</div><div className="tiny muted">每週盤點一次，輸入現場剩下的數量，系統就能算出使用量和庫存</div></div>
        </div>
        <div className="table-wrap">
          <table className="t" style={{ minWidth: 760 }}>
            <thead><tr><th>材料</th><th>本週進場</th><th>上次盤點</th><th>目前庫存（估）</th><th>安全庫存</th><th>今天盤點</th></tr></thead>
            <tbody>
              {rows.map(({ m, c, stock, weekIn, low }) => (
                <tr key={m.id}>
                  <td><b>{m.name}</b> <span className="tiny muted">／{m.unit}{m.sub_unit && m.per_unit ? `（1 ${m.unit}≈${m.per_unit} ${m.sub_unit}）` : ''}</span></td>
                  <td>{weekIn ? fmtQty(weekIn, m) : '—'}</td>
                  <td className="muted">{c ? `${fmtShort(c.count_date)} ${c.qty}` : '還沒盤點'}</td>
                  <td><b style={low ? { color: 'var(--red)' } : null}>{stock !== null ? fmtQty(stock, m) : '—'}</b>{low && <span className="tag red" style={{ marginLeft: 6 }}>該叫料了</span>}</td>
                  <td className="muted">{m.safety_stock ?? '—'}</td>
                  <td><div className="row"><input aria-label={`${m.name}盤點數量`} className="input sm" style={{ width: 90 }} inputMode="decimal" placeholder="數量" value={input[m.id] ?? ''} onChange={(e) => setInput({ ...input, [m.id]: e.target.value.replace(/[^\d.]/g, '') })} /><button className="btn sm soft" onClick={() => saveCount(m)}>記錄</button></div></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={6} className="empty">還沒有材料，請到「案場設定」新增，或在手機「材料進場」直接新增</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="sec-head"><div className="title" style={{ fontSize: 16 }}>最近 30 天進場記錄</div></div>
        <div className="table-wrap">
          <table className="t" style={{ minWidth: 600 }}>
            <thead><tr><th>日期</th><th>材料</th><th>數量</th><th>廠商</th><th>卸貨位置</th></tr></thead>
            <tbody>
              {ins.filter((i) => i.log_date >= addDays(d, -30)).map((i) => (
                <tr key={i.id}><td className="muted">{fmtShort(i.log_date)}</td><td>{M[i.material_id]?.name}</td><td>{fmtQty(i.qty, M[i.material_id], i.per_unit)}</td><td>{V[i.vendor_id]?.name || '—'}</td><td>{i.location || '—'}</td></tr>
              ))}
              {!ins.length && <tr><td colSpan={5} className="empty">還沒有進場記錄</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </DeskPage>
  );
}
