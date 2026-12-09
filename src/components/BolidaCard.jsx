import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { saveLog } from '../lib/report';

// 每日保力達：點 ＋1、＋2 累加，按錯可以 −1。直接存在當天的 daily_logs.bolida
export default function BolidaCard({ pid, date, disabled, compact }) {
  const [n, setN] = useState(null);
  const [err, setErr] = useState('');
  const seq = useRef(0);

  useEffect(() => {
    let alive = true;
    setN(null); setErr('');
    supabase.from('daily_logs').select('bolida').eq('project_id', pid).eq('log_date', date).maybeSingle()
      .then(({ data, error }) => { if (!alive) return; if (error) setErr(error.message); setN(data?.bolida || 0); });
    return () => { alive = false; };
  }, [pid, date]);

  const add = async (d) => {
    if (n === null) return;
    const prev = n; const next = Math.max(0, prev + d);
    if (next === prev) return;
    setN(next); setErr('');
    const my = ++seq.current;
    try { await saveLog(pid, date, { bolida: next }); }
    catch (e) { if (my === seq.current) { setN(prev); setErr(e.message); } }
  };

  const btn = { width: compact ? 56 : 64, height: 44, fontSize: 18, fontWeight: 700 };
  return (
    <section className="card pad stack" style={{ gap: 10 }}>
      <div className="row between">
        <div className="title" style={{ fontSize: 16 }}>今日保力達</div>
        <div><span className="num" style={{ fontSize: 30, fontWeight: 700 }}>{n ?? '—'}</span> <span className="small muted">瓶</span></div>
      </div>
      {!disabled && (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" style={btn} aria-label="減少一瓶" disabled={n === null || n <= 0} onClick={() => add(-1)}>−1</button>
          <button className="btn primary grow" style={{ height: 44, fontSize: 18, fontWeight: 700 }} disabled={n === null} onClick={() => add(1)}>＋1</button>
          <button className="btn primary grow" style={{ height: 44, fontSize: 18, fontWeight: 700 }} disabled={n === null} onClick={() => add(2)}>＋2</button>
        </div>
      )}
      {err && <div className="error">{err}</div>}
    </section>
  );
}
