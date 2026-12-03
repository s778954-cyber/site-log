import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { fmtShort, fmtTime, today } from '../lib/dates';
import { onPendingChange, pendingRows } from '../lib/offline';
import { MobileShell, PendingBanner } from '../components/Shell';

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
  const date = today();
  const [pos, setPos] = usePosition(pid, cfg.buildings);
  const [rows, setRows] = useState([]);
  const B = byId(cfg.buildings); const T = byId(cfg.trades);
  const floors = buildingFloors(B[pos.b]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const cacheKey = `today:${pid}:${date}`;
      let server = [];
      if (navigator.onLine) {
        const { data } = await supabase.from('entries').select('*').eq('project_id', pid).eq('log_date', date).order('created_at', { ascending: false });
        server = data || [];
        localStorage.setItem(cacheKey, JSON.stringify(server));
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

  const total = rows.filter((r) => r.kind === 'work').reduce((s, r) => s + (r.headcount || 0), 0);
  const bName = B[pos.b]?.name || '';

  if (!cfg.buildings.length) {
    return (
      <MobileShell title={cfg.project.name} sub={fmtShort(date)}>
        <div className="banner">這個案場還沒設定棟別和樓層。請先用電腦打開「案場設定」。</div>
        <Link className="btn primary" to={`/p/${pid}/settings`}>前往案場設定</Link>
      </MobileShell>
    );
  }

  return (
    <MobileShell
      title={cfg.project.name}
      sub={fmtShort(date)}
      right={<Link className="link small" to="/projects">切換</Link>}
      action={<Link className="btn primary big" to={`/p/${pid}/record/new`}>＋ 在 {bName} {pos.f} 新增記錄</Link>}
    >
      <PendingBanner />
      <div className="card pad stack" style={{ gap: 10 }}>
        <div className="small muted bold">目前位置</div>
        <div className="row">
          <label className="label grow">棟別
            <select className="select" style={{ fontSize: 17, fontWeight: 700 }} value={pos.b} onChange={(e) => {
              const fl = buildingFloors(B[e.target.value]);
              setPos({ b: e.target.value, f: fl.includes(pos.f) ? pos.f : fl[0] });
            }}>
              {cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className="label grow">樓層
            <select className="select" style={{ fontSize: 17, fontWeight: 700 }} value={pos.f} onChange={(e) => setPos({ ...pos, f: e.target.value })}>
              {floors.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="row between" style={{ padding: '4px 4px 0' }}>
        <div className="bold">今日已記錄</div>
        <div className="small muted">{rows.length} 筆 ・ {total} 人</div>
      </div>
      {!rows.length && <div className="empty">今天還沒有記錄</div>}
      {rows.map((r) => {
        const issue = r.kind === 'issue';
        const moved = r.moved_floor ? ` ・ ${r.moved_period || '下午'}轉往 ${r.moved_building_id && r.moved_building_id !== r.building_id ? (B[r.moved_building_id]?.name || '') + ' ' : ''}${r.moved_floor}` : '';
        return (
          <div key={r.id} className={`entry ${issue ? 'issue' : ''}`} onClick={() => !r._pending && nav(`/p/${pid}/record/${r.id}`)} role="button" tabIndex={0}>
            <div className="loc">{(B[r.building_id]?.name || '').replace(/\s*棟$/, '')}・{r.floor}</div>
            <div className="grow">
              <div style={{ fontWeight: 500 }}>{issue ? `缺失：${r.content || ''}` : `${T[r.trade_id]?.name || '未選工種'} ${r.headcount || 0} 人`}</div>
              <div className="small muted">{issue ? (T[r.trade_id] ? `指派${T[r.trade_id].name}` : '未指派') : (r.content || '')}{moved}</div>
            </div>
            <div className="tiny muted" style={{ textAlign: 'right' }}>{r.created_at ? fmtTime(r.created_at) : ''}{r._pending && <div className="tag amber">待上傳</div>}</div>
          </div>
        );
      })}
    </MobileShell>
  );
}
