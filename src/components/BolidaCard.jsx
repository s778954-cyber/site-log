import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { saveLog } from '../lib/report';

// 每日保力達：只有一顆 ＋1，旁邊顯示今天累計幾瓶。存在當天的 daily_logs.bolida
export default function BolidaCard({ pid, date, disabled }) {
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

  const add = async () => {
    if (n === null) return;
    const prev = n; const next = prev + 1;
    setN(next); setErr('');
    const my = ++seq.current;
    try { await saveLog(pid, date, { bolida: next }); }
    catch (e) { if (my === seq.current) { setN(prev); setErr(e.message); } }
  };

  return (
    <section className="card pad stack" style={{ gap: 8 }}>
      <div className="row between">
        <div>
          <div className="title" style={{ fontSize: 16 }}>今日保力達</div>
          <div><span className="num" style={{ fontSize: 30, fontWeight: 700 }}>{n ?? '—'}</span> <span className="small muted">瓶</span></div>
        </div>
        {!disabled && <button className="btn primary" style={{ width: 88, height: 52, fontSize: 20, fontWeight: 700 }} disabled={n === null} onClick={add}>＋1</button>}
      </div>
      {err && <div className="error">{err}</div>}
    </section>
  );
}
