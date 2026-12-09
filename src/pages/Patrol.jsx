import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { addDays, fmtShort, fmtTime, today } from '../lib/dates';
import { saveLog } from '../lib/report';
import { logRevision } from '../lib/revisions';
import { onPendingChange, pendingRows } from '../lib/offline';
import { MobileShell, PendingBanner } from '../components/Shell';
import BolidaCard from '../components/BolidaCard';

export function usePosition(pid, buildings) {
  const key = `pos:${pid}`;
  const saved = (() => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } })();
  const [pos, setPos] = useState(() => {
    const b = buildings.find((x) => x.id === saved.b) || buildings[0];
    const floors = buildingFloors(b);
    return { b: b?.id || '', f: floors.includes(saved.f) ? saved.f : (floors.find((x) => x === '1F') || floors[0] || '') };
  });
  const update = (next) => { setPos(next); localStorage.setItem(key, JSON.stringify(next)); };
  return [pos, update];
}

export default function Patrol() {
  const { pid, cfg } = useProject();
  const nav = useNavigate();
  const params = useParams();
  const date = params.date || today();
  const isToday = date === today();
  const [pos, setPos] = usePosition(pid, cfg.buildings);
  const [rows, setRows] = useState([]);
  const [log, setLog] = useState(null);
  const [editing, setEditing] = useState(isToday);
  const [msg, setMsg] = useState('');
  const canEdit = cfg.role !== 'viewer';
  const B = byId(cfg.buildings); const T = byId(cfg.trades);
  const floors = buildingFloors(B[pos.b]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const cacheKey = `today:${pid}:${date}`;
      let server = [];
      if (navigator.onLine) {
        const [{ data }, lg] = await Promise.all([
          supabase.from('entries').select('*').eq('project_id', pid).eq('log_date', date).order('created_at', { ascending: false }),
          supabase.from('daily_logs').select('locked').eq('project_id', pid).eq('log_date', date).maybeSingle()
        ]);
        server = data || [];
        localStorage.setItem(cacheKey, JSON.stringify(server));
        if (alive) setLog(lg.data || null);
      } else {
        try { server = JSON.parse(localStorage.getItem(cacheKey)) || []; } catch { server = []; }
      }
      const pend = await pendingRows('entries', pid, date);
      const ids = new Set(pend.map((p) => p.id));
      if (alive) setRows([...pend, ...server.filter((s) => !ids.has(s.id))].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')));
    };
    load();
    const off = onPendingChange(load);
    return () => { alive = false; off(); };
  }, [pid, date]);

  // 換日期時：今天可以直接記錄；以前的日期先鎖住，按「開始編輯」才能改
  useEffect(() => { setEditing(isToday); setMsg(''); }, [date, isToday]);
  const reportLocked = !!log?.locked;
  const editable = canEdit && editing && !reportLocked;

  const goDate = (d) => { if (!d) return; nav(d === today() ? `/p/${pid}/patrol` : `/p/${pid}/patrol/${d}`, { replace: true }); };
  const startEdit = async () => {
    if (reportLocked) {
      if (!confirm('這天的日報已經確認鎖定。開始編輯會解除日報鎖定，改完後記得用電腦重新按「確認並生成日報」。要繼續嗎？')) return;
      try { const saved = await saveLog(pid, date, { locked: false }); setLog(saved); logRevision(pid, date, 'unlock'); } catch (e) { setMsg(e.message); return; }
    }
    setEditing(true);
  };

  const total = rows.filter((r) => r.kind === 'work').reduce((s, r) => s + (r.headcount || 0), 0);
  const bName = B[pos.b]?.name || '';
  // 每層今天有幾筆、有沒有缺失（只算目前選的棟別）
  const perFloor = {};
  rows.filter((r) => r.building_id === pos.b).forEach((r) => {
    const k = r.floor; perFloor[k] = perFloor[k] || { n: 0, issue: false };
    perFloor[k].n += 1; if (r.kind === 'issue') perFloor[k].issue = true;
  });

  const dayBar = (
    <div className="daybar">
      <button className="btn" aria-label="前一天" onClick={() => goDate(addDays(date, -1))}>‹</button>
      <label className="d">{isToday ? `今天 ${fmtShort(date)}` : fmtShort(date)}
        <input type="date" aria-label="選擇日期" value={date} max={today()} onChange={(e) => goDate(e.target.value)} />
      </label>
      <button className="btn" aria-label="後一天" disabled={isToday} onClick={() => goDate(addDays(date, 1))}>›</button>
      {!isToday && <button className="btn" style={{ width: 'auto', padding: '0 12px', fontSize: 14 }} onClick={() => goDate(today())}>今天</button>}
    </div>
  );

  if (!cfg.buildings.length) {
    return (
      <MobileShell title={cfg.project.name} sub={fmtShort(date)}>
        <div className="banner">這個案場還沒設定棟別和樓層。請先用電腦打開「案場設定」。</div>
        <Link className="btn primary" to={`/p/${pid}/settings`}>前往案場設定</Link>
      </MobileShell>
    );
  }

  const newLink = `/p/${pid}/record/new${isToday ? '' : `?date=${date}`}`;
  const action = editable
    ? <Link className="btn primary big" to={newLink}>＋ 在 {bName} <span className="num" style={{ fontSize: 21 }}>{pos.f}</span> 新增記錄</Link>
    : <Link className="btn big" to={`/p/${pid}/report/daily/${date}`}>查看這天的日報</Link>;

  return (
    <MobileShell
      title={cfg.project.name}
      sub={isToday ? fmtShort(date) : `查看 ${fmtShort(date)}`}
      right={<Link className="link small" to="/projects">切換</Link>}
      action={action}
    >
      <PendingBanner />
      {dayBar}

      {canEdit && !editable && (
        <div className="lockbar">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
          <span className="grow">{reportLocked ? '這天的日報已確認鎖定' : '已鎖定，只能查看，不會誤改'}</span>
          <button className="btn sm primary" onClick={startEdit}>開始編輯</button>
        </div>
      )}
      {editable && !isToday && (
        <div className="lockbar editing">
          <span className="grow">正在編輯 {fmtShort(date)} 的記錄</span>
          <button className="btn sm" onClick={() => setEditing(false)}>完成，鎖定</button>
        </div>
      )}
      {!canEdit && <div className="small muted">你的權限是「只能看」</div>}
      {msg && <div className="error">{msg}</div>}

      <BolidaCard pid={pid} date={date} disabled={!editable} compact />

      <div className="bld-tabs" role="tablist" aria-label="棟別">
        {cfg.buildings.map((b) => (
          <button key={b.id} role="tab" aria-selected={pos.b === b.id} className={pos.b === b.id ? 'on' : ''} onClick={() => {
            const fl = buildingFloors(b);
            setPos({ b: b.id, f: fl.includes(pos.f) ? pos.f : (fl.find((x) => x === '1F') || fl[0]) });
          }}>{b.name}</button>
        ))}
      </div>

      <div className="patrol">
        <div className="floor-stack" aria-label="樓層">
          {floors.slice().reverse().map((f) => {
            const c = perFloor[f];
            return (
              <button key={f} aria-pressed={pos.f === f} className={`${pos.f === f ? 'on' : ''} ${f.startsWith('B') ? 'under' : ''} ${f === '1F' ? 'ground' : ''}`} onClick={() => setPos({ ...pos, f })}>
                <span>{f}</span>{c && <span className={`c ${c.issue ? 'r' : ''}`} aria-label={`${c.n} 筆${c.issue ? '，有缺失' : ''}`}>{c.n}</span>}
              </button>
            );
          })}
        </div>

        <div className="patrol-list">
          <div className="sumline">
            <span className="h">{isToday ? '今日已記錄' : '這天的記錄'}</span>
            <span><span className="num">{rows.length}</span><small>筆</small></span>
            <span><span className="num">{total}</span><small>人</small></span>
          </div>
          <Link className="small" style={{ alignSelf: 'flex-start', padding: '2px 2px 4px' }} to={`/p/${pid}/photos?b=${pos.b}&f=${encodeURIComponent(pos.f)}`}>看 {bName} {pos.f} 的所有照片</Link>
          {!rows.length && <div className="empty">{isToday ? '今天還沒有記錄' : '這天沒有記錄'}</div>}
          {rows.map((r) => {
            const issue = r.kind === 'issue';
            const moved = r.moved_floor ? `${r.moved_period || '下午'}轉往 ${r.moved_building_id && r.moved_building_id !== r.building_id ? (B[r.moved_building_id]?.name || '') + ' ' : ''}${r.moved_floor}` : '';
            const open = editable && !r._pending;
            return (
              <div key={r.id} className={`entry ${issue ? 'issue' : ''} ${open ? '' : 'static'}`} onClick={() => open && nav(`/p/${pid}/record/${r.id}`)} role={open ? 'button' : undefined} tabIndex={open ? 0 : undefined}
                onKeyDown={(e) => open && e.key === 'Enter' && nav(`/p/${pid}/record/${r.id}`)}>
                <div className="loc">{r.floor}<small>{(B[r.building_id]?.name || '')}</small></div>
                <div className="grow">
                  <div className="main">{issue ? `缺失：${r.content || ''}` : `${T[r.trade_id]?.name || '未選工種'} ${r.headcount || 0} 人`}{issue && r.issue_status === 'done' && <span className="tag green" style={{ marginLeft: 6 }}>已改善</span>}{issue && r.issue_status === 'fixing' && <span className="tag amber" style={{ marginLeft: 6 }}>改善中</span>}</div>
                  <div className="small muted">{(() => { const vn = cfg.vendors.find((v) => v.id === r.vendor_id)?.name; return issue ? `${r.unit ? `${r.unit} 戶，` : ''}${T[r.trade_id] ? `指派${T[r.trade_id].name}${vn ? `（${vn}）` : ''}` : '未指派'}` : [vn, r.content].filter(Boolean).join('，'); })()}</div>
                  {moved && <span className="move-tag">{moved}</span>}
                  {r._pending && <span className="move-tag" style={{ marginLeft: moved ? 6 : 0 }}>待上傳</span>}
                </div>
                <div className="small muted num" style={{ fontWeight: 600 }}>{r.created_at ? fmtTime(r.created_at) : ''}</div>
              </div>
            );
          })}
        </div>
      </div>
    </MobileShell>
  );
}
