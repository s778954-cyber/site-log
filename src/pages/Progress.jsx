import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useProject } from '../lib/data';
import { buildingFloors, taskFloorsFor } from '../lib/floors';
import { progressStats } from '../lib/report';
import { DeskPage } from '../components/Shell';

const NEXT = { todo: 'doing', doing: 'done', done: 'todo' };
const LABEL = { todo: '還沒做', doing: '施工中', done: '完成' };

export default function Progress() {
  const { pid, cfg } = useProject();
  const [rows, setRows] = useState(null);
  const [stage, setStage] = useState(() => cfg.stages.find((s) => s.is_current)?.id || cfg.stages[0]?.id);
  const [bid, setBid] = useState(cfg.buildings[0]?.id);
  const [err, setErr] = useState('');

  useEffect(() => { supabase.from('progress').select('*').eq('project_id', pid).then(({ data, error }) => { if (error) setErr(error.message); setRows(data || []); }); }, [pid]);

  if (!cfg.stages.length || !cfg.buildings.length) {
    return <DeskPage sub="進度表" title="每一層做到哪裡了？"><div className="banner">請先到「案場設定」設定棟別、施工階段和每層要完成的工作。</div><Link className="btn primary" to={`/p/${pid}/settings`}>前往案場設定</Link></DeskPage>;
  }
  if (!rows) return <DeskPage sub="進度表" title="每一層做到哪裡了？"><div className="spinner">讀取中…</div></DeskPage>;

  const stats = progressStats(cfg, rows, stage);
  const all = progressStats(cfg, rows);
  const b = cfg.buildings.find((x) => x.id === bid) || cfg.buildings[0];
  const floors = buildingFloors(b).slice().reverse();
  const tasks = stats.tasks;

  const cycle = async (floor, task, cur) => {
    const status = NEXT[cur || 'todo'];
    const row = { project_id: pid, building_id: b.id, floor, task_id: task.id, status, updated_at: new Date().toISOString() };
    setRows((rs) => [...rs.filter((r) => !(r.building_id === b.id && r.floor === floor && r.task_id === task.id)), row]);
    const { error } = await supabase.from('progress').upsert(row, { onConflict: 'building_id,floor,task_id' });
    if (error) setErr(error.message);
  };

  const cols = `86px repeat(${tasks.length || 1}, minmax(72px, 1fr)) 140px`;

  return (
    <DeskPage sub="進度表" title="每一層做到哪裡了？" actions={<>
      <div className="kpi solo" style={{ padding: '8px 16px' }}><div className="tiny muted">整個案場（{cfg.stages.find((s) => s.id === all.stageId)?.name}）</div><div className="v" style={{ fontSize: 28 }}>{all.total}%</div></div>
      <div className="kpi solo cur" style={{ padding: '8px 16px' }}><div className="tiny muted">{b.name}</div><div className="v" style={{ fontSize: 28 }}>{stats.perBuilding[b.id]}%</div></div>
    </>}>
      {err && <div className="error">{err}</div>}
      <div className="row wrap between">
        <div className="row wrap">
          <div className="seg">
            {cfg.stages.map((s) => <button key={s.id} className={stage === s.id ? 'on' : ''} onClick={() => setStage(s.id)}>{s.name.replace('階段', '')} {progressStats(cfg, rows, s.id).total}%</button>)}
          </div>
          <div className="row wrap">
            {cfg.buildings.map((x) => <button key={x.id} className={`btn sm ${x.id === b.id ? 'primary' : ''}`} onClick={() => setBid(x.id)}>{x.name} {stats.perBuilding[x.id]}%</button>)}
          </div>
        </div>
        <div className="row small" style={{ gap: 14, color: 'var(--muted2)' }}>
          <span className="row" style={{ gap: 6 }}><span style={{ width: 14, height: 14, borderRadius: 4, border: '1.5px solid var(--line2)' }} />還沒做</span>
          <span className="row" style={{ gap: 6 }}><span style={{ width: 14, height: 14, borderRadius: 4, background: 'var(--amber)' }} />施工中</span>
          <span className="row" style={{ gap: 6 }}><span style={{ width: 14, height: 14, borderRadius: 4, background: 'var(--green)' }} />完成</span>
          <span className="row" style={{ gap: 6 }}><span style={{ width: 14, height: 14, borderRadius: 4, background: '#E6E7E3' }} />這層不用做</span>
        </div>
      </div>

      <section className="card table-wrap">
        {!tasks.length ? <div className="empty">這個階段還沒有設定工作，請到「案場設定」新增</div> : (
          <div style={{ minWidth: 120 + tasks.length * 90 }}>
            <div className="pg-row" style={{ gridTemplateColumns: cols, background: 'var(--paper)', fontSize: 13, color: 'var(--muted)', fontWeight: 500, paddingTop: 12, paddingBottom: 12, borderBottom: '6px solid var(--ink)' }}>
              <span style={{ paddingLeft: 18 }}>樓層</span>{tasks.map((t) => <span key={t.id}>{t.name}</span>)}<span>本層進度</span>
            </div>
            {floors.map((f) => {
              let tot = 0; let got = 0;
              const cells = tasks.map((t) => {
                const applies = taskFloorsFor(t, b).has(f);
                const s = stats.status[`${b.id}|${f}|${t.id}`] || 'todo';
                if (applies) { tot += 1; got += s === 'done' ? 1 : s === 'doing' ? 0.5 : 0; }
                return applies
                  ? <button key={t.id} className={`pg-cell ${s}`} onClick={() => cycle(f, t, s)}>{LABEL[s]}</button>
                  : <span key={t.id} className="pg-cell na" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>—</span>;
              });
              return (
                <div key={f} className={`pg-row ${f === '1F' ? 'ground' : ''}`} style={{ gridTemplateColumns: cols }}>
                  <span className="pg-floor">{f}</span>{cells}
                  <span className="pg-pct">{tot ? <><span className="bar"><i style={{ width: `${Math.round((got / tot) * 100)}%` }} /></span><span className="num">{Math.round((got / tot) * 100)}%</span></> : <span className="muted">—</span>}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>
      <div className="small muted">點一下格子就換狀態：還沒做 → 施工中 → 完成。斜線格是這層不用做的工作，不算進 %。</div>
    </DeskPage>
  );
}
