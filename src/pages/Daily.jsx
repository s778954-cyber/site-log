import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { addDays, fmtDate, fmtTime, today } from '../lib/dates';
import { headcountByTrade, loadDay, progressStats, saveLog, sumObj } from '../lib/report';
import { DeskPage, PendingBanner, useIsMobile } from '../components/Shell';
import DeskRecordPanel from '../components/DeskRecordPanel';
import { fmtQty } from '../lib/units';

const WEATHER = ['晴', '多雲', '陰', '雨', '大雨', '颱風'];
const SAFETY = ['勤前教育（危害告知）', '新進人員已加保', '個人防護具檢查'];

export default function Daily() {
  const { pid, cfg } = useProject();
  const params = useParams();
  const date = params.date || today();
  const nav = useNavigate();
  const B = byId(cfg.buildings); const T = byId(cfg.trades); const M = byId(cfg.materials);

  const [day, setDay] = useState(null);
  const [log, setLog] = useState({});
  const [hc, setHc] = useState({});
  const [fb, setFb] = useState(''); const [ft, setFt] = useState('');
  const [openIssues, setOpenIssues] = useState(0);
  const [prog, setProg] = useState(null);
  const [msg, setMsg] = useState('');
  const [panel, setPanel] = useState(null); // null／'new'／entry
  const mobile = useIsMobile();

  const load = useCallback(async () => {
    const d = await loadDay(pid, date);
    setDay(d);
    setLog(d.log || {});
    const calc = headcountByTrade(d.entries, cfg.trades);
    setHc(d.log?.headcount && Object.keys(d.log.headcount).length ? { ...calc, ...d.log.headcount } : calc);
  }, [pid, date, cfg.trades]);

  useEffect(() => { setDay(null); load(); }, [load]);
  useEffect(() => {
    supabase.from('entries').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('kind', 'issue').neq('issue_status', 'done')
      .then(({ count }) => setOpenIssues(count || 0));
    supabase.from('progress').select('*').eq('project_id', pid).then(({ data }) => setProg(progressStats(cfg, data || [])));
  }, [pid, cfg]);

  const calc = useMemo(() => (day ? headcountByTrade(day.entries, cfg.trades) : {}), [day, cfg.trades]);
  const rows = (day?.entries || []).filter((e) => (!fb || e.building_id === fb) && (!ft || e.trade_id === ft));
  const locked = !!log.locked;

  const update = async (patch) => {
    const next = { ...log, ...patch };
    setLog(next);
    try { const saved = await saveLog(pid, date, patch); setLog(saved); } catch (e) { setMsg(e.message); }
  };

  const confirm = async () => {
    try {
      await saveLog(pid, date, { headcount: hc, notes: log.notes || '', todo: log.todo || '', safety: log.safety || {}, weather_am: log.weather_am, weather_pm: log.weather_pm, locked: true });
      nav(`/p/${pid}/report/daily/${date}`);
    } catch (e) { setMsg(e.message); }
  };

  const togglePhoto = async (p) => {
    await supabase.from('photos').update({ in_report: !p.in_report }).eq('id', p.id);
    setDay({ ...day, photos: day.photos.map((x) => (x.id === p.id ? { ...x, in_report: !x.in_report } : x)) });
  };

  const locLabel = (e) => {
    let s = `${B[e.building_id]?.name || ''} ${e.floor || ''}`;
    return s;
  };
  const entryPhotos = (id) => (day?.photos || []).filter((p) => p.entry_id === id);
  const usedLocations = new Set((day?.entries || []).filter((e) => e.kind === 'work').map((e) => `${e.building_id}|${e.floor}`)).size;

  return (
    <DeskPage
      sub="每日日誌"
      title={fmtDate(date)}
      actions={<>
        <button className="btn sm" onClick={() => nav(`/p/${pid}/daily/${addDays(date, -1)}`)} aria-label="前一天">‹</button>
        <input className="input sm" type="date" style={{ width: 160 }} value={date} onChange={(e) => e.target.value && nav(`/p/${pid}/daily/${e.target.value}`)} />
        <button className="btn sm" onClick={() => nav(`/p/${pid}/daily/${addDays(date, 1)}`)} aria-label="後一天">›</button>
        {date !== today() && <button className="btn sm" onClick={() => nav(`/p/${pid}/daily`)}>今天</button>}
        <span style={{ width: 8 }} />
        {!locked
          ? <button className="btn cta" onClick={confirm} disabled={!day}>確認並生成日報</button>
          : <Link className="btn cta" to={`/p/${pid}/report/daily/${date}`}>查看日報</Link>}
      </>}
    >
      <PendingBanner />
      {msg && <div className="error">{msg}</div>}
      {locked && (
        <div className="banner row between wrap">
          <span>這天的日報已確認鎖定。</span>
          <span className="row"><Link className="btn sm primary" to={`/p/${pid}/report/daily/${date}`}>查看日報</Link><button className="btn sm" onClick={() => update({ locked: false })}>解鎖修改</button></span>
        </div>
      )}
      {!day ? <div className="spinner">讀取中…</div> : (
        <>
          <div className="kpis">
            <div className="kpi"><div className="small muted k">今日出工</div><div className="v">{sumObj(calc)} <span className="small">人</span></div></div>
            <div className="kpi"><div className="small muted k">作業位置</div><div className="v">{usedLocations} <span className="small">處</span></div></div>
            <div className="kpi"><div className="small muted k">材料記錄</div><div className="v">{day.ins.length + day.uses.length} <span className="small">筆</span></div></div>
            <div className="kpi red"><div className="small k">未改善缺失</div><div className="v">{openIssues} <span className="small">項</span></div></div>
            <div className="kpi"><div className="small muted k">整體進度</div><div className="v">{prog ? prog.total : '—'}<span className="small">%</span></div></div>
          </div>

          <div className="cols">
            <div className="main">
              <section className="card">
                <div className="sec-head">
                  <div className="title" style={{ fontSize: 16 }}>巡場記錄 <span className="small muted" style={{ fontWeight: 400 }}>{day.entries.length} 筆</span></div>
                  <div className="row">
                    <select aria-label="篩選棟別" className="select sm" style={{ width: 120 }} value={fb} onChange={(e) => setFb(e.target.value)}><option value="">全部棟別</option>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                    <select aria-label="篩選工種" className="select sm" style={{ width: 120 }} value={ft} onChange={(e) => setFt(e.target.value)}><option value="">全部工種</option>{cfg.trades.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                    {!locked && (mobile ? (date === today() && <Link className="btn sm soft" to={`/p/${pid}/record/new`}>＋ 新增一筆</Link>) : <button className="btn sm primary" onClick={() => setPanel('new')}>＋ 新增一筆</button>)}
                  </div>
                </div>
                <div className="table-wrap">
                  <table className="t" style={{ minWidth: 620 }}>
                    <thead><tr><th>時間</th><th>位置</th><th>工種</th><th>人數</th><th>工作內容</th><th>照片</th></tr></thead>
                    <tbody>
                      {rows.map((e) => (
                        <tr key={e.id} className={`click ${e.kind === 'issue' ? 'issue' : ''}`} onClick={() => !locked && (mobile ? nav(`/p/${pid}/record/${e.id}`) : setPanel(e))}>
                          <td className="muted num" style={{ fontWeight: 600 }}>{fmtTime(e.created_at)}</td>
                          <td className="loc-cell" style={e.kind === 'issue' ? { color: 'var(--red)' } : null}><small>{B[e.building_id]?.name || ''}</small>{e.floor}
                            {e.moved_floor && <div className="move-tag" style={{ fontFamily: 'inherit' }}>{e.moved_period} → {e.moved_building_id !== e.building_id ? B[e.moved_building_id]?.name + ' ' : ''}{e.moved_floor}</div>}</td>
                          {e.kind === 'issue'
                            ? <td colSpan={2} style={{ color: 'var(--red)', fontWeight: 500 }}>缺失 {T[e.trade_id] ? `→ ${T[e.trade_id].name}` : ''}<IssueTag s={e.issue_status} /></td>
                            : <><td>{T[e.trade_id]?.name || '—'}</td><td className="num" style={{ fontSize: 18 }}>{e.headcount}</td></>}
                          <td>{e.content}</td>
                          <td><div className="row" style={{ gap: 4 }}>{entryPhotos(e.id).slice(0, 3).map((p) => <img key={p.id} src={p.url} alt="" style={{ width: 44, height: 32, objectFit: 'cover', borderRadius: 5 }} />)}</div></td>
                        </tr>
                      ))}
                      {!rows.length && <tr><td colSpan={6} className="empty">沒有記錄</td></tr>}
                    </tbody>
                  </table>
                </div>
                <div className="tiny muted" style={{ padding: '10px 16px' }}>{locked ? '日報已鎖定，要修改請先按上方「解鎖修改」' : '點任一列可修改內容、補照片或補「轉往其他位置」'}</div>
              </section>

              <section className="card pad stack">
                <div className="row between"><div className="title" style={{ fontSize: 16 }}>今日照片 <span className="small muted" style={{ fontWeight: 400 }}>{day.photos.length} 張</span></div><div className="tiny muted">點照片切換是否放進日報</div></div>
                {!day.photos.length && <div className="muted small">沒有照片</div>}
                <div className="photo-grid">
                  {day.photos.map((p) => {
                    const e = day.entries.find((x) => x.id === p.entry_id);
                    const cap = e ? `${locLabel(e)} ${e.kind === 'issue' ? (p.is_after ? '改善後' : '缺失') : T[e.trade_id]?.name || ''}` : '送貨單';
                    return (
                      <figure key={p.id} onClick={() => !locked && togglePhoto(p)} style={{ cursor: 'pointer' }}>
                        <img src={p.url} alt={cap} className={p.in_report ? 'picked' : 'off'} />
                        <figcaption>{p.in_report ? '✓ ' : ''}{cap}</figcaption>
                      </figure>
                    );
                  })}
                </div>
              </section>
            </div>

            <aside className="side">
              <div className="card pad stack" style={{ gap: 10 }}>
                <div className="title" style={{ fontSize: 16 }}>天氣</div>
                <div className="row">
                  <label className="label grow">上午<select aria-label="上午天氣" className="select sm" value={log.weather_am || ''} disabled={locked} onChange={(e) => update({ weather_am: e.target.value })}><option value="">未填</option>{WEATHER.map((w) => <option key={w}>{w}</option>)}</select></label>
                  <label className="label grow">下午<select aria-label="下午天氣" className="select sm" value={log.weather_pm || ''} disabled={locked} onChange={(e) => update({ weather_pm: e.target.value })}><option value="">未填</option>{WEATHER.map((w) => <option key={w}>{w}</option>)}</select></label>
                </div>
              </div>

              <div className="card pad stack" style={{ gap: 10 }}>
                <div className="title" style={{ fontSize: 16 }}>確認今日人數</div>
                <div className="tiny muted">系統依記錄加總，可手動修正</div>
                {Object.keys(hc).length === 0 && <div className="small muted">今天沒有出工記錄</div>}
                {Object.entries(hc).map(([k, v]) => (
                  <div key={k} className="row between">
                    <span>{k}{calc[k] !== undefined && Number(v) !== calc[k] && <span className="tiny muted">（記錄 {calc[k]}）</span>}</span>
                    <input aria-label={`${k}人數`} className="input sm" style={{ width: 72, textAlign: 'center' }} disabled={locked} inputMode="numeric" value={v} onChange={(e) => setHc({ ...hc, [k]: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
                  </div>
                ))}
                <div className="row between bold" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}><span>合計</span><span>{sumObj(hc)} 人</span></div>
              </div>

              <div className="card pad stack" style={{ gap: 8 }}>
                <div className="title" style={{ fontSize: 16 }}>勞安</div>
                {SAFETY.map((s) => (
                  <label key={s} className="row" style={{ gap: 10 }}>
                    <input type="checkbox" disabled={locked} checked={!!log.safety?.[s]} onChange={(e) => update({ safety: { ...(log.safety || {}), [s]: e.target.checked } })} style={{ width: 20, height: 20 }} />{s}
                  </label>
                ))}
              </div>

              <div className="card pad stack" style={{ gap: 8 }}>
                <div className="title" style={{ fontSize: 16 }}>今日材料</div>
                {!day.ins.length && !day.uses.length && <div className="small muted">沒有</div>}
                {day.ins.map((m) => <div key={m.id} className="row between"><span><span className="tag green">進場</span> {M[m.material_id]?.name}</span><b>{fmtQty(m.qty, M[m.material_id], m.per_unit, m.spec)}</b></div>)}
                {day.uses.map((m) => <div key={m.id} className="row between"><span><span className="tag amber">使用</span> {M[m.material_id]?.name}</span><b>{fmtQty(m.qty, M[m.material_id])}</b></div>)}
              </div>

              <div className="card pad stack" style={{ gap: 8 }}>
                <div className="title" style={{ fontSize: 16 }}>重要事項（選填）</div>
                <textarea className="input" disabled={locked} placeholder="例如：業主下午到場查看樣品屋" value={log.notes || ''} onChange={(e) => setLog({ ...log, notes: e.target.value })} onBlur={() => update({ notes: log.notes || '' })} />
              </div>

              <div className="card pad stack" style={{ gap: 8 }}>
                <div className="title" style={{ fontSize: 16 }}>明日待辦事項</div>
                <textarea className="input" disabled={locked} placeholder={'一行一件，例如：\n4F 灌漿前鋼筋查驗\n通知磁磚廠商補料'} value={log.todo || ''} onChange={(e) => setLog({ ...log, todo: e.target.value })} onBlur={() => update({ todo: log.todo || '' })} />
              </div>

              <div className="tiny muted" style={{ textAlign: 'center' }}>按右上「確認並生成日報」後會鎖定，可存成 PDF 或下載 Word</div>
            </aside>
          </div>
        </>
      )}
      {panel && <DeskRecordPanel date={date} entry={panel === 'new' ? null : panel} onClose={() => setPanel(null)} onSaved={load} />}
    </DeskPage>
  );
}

// 缺失狀態小字：改善中（黃）、已改善（綠），未處理不另外標
export function IssueTag({ s }) {
  if (s === 'done') return <span className="tag green" style={{ marginLeft: 8, verticalAlign: 'middle' }}>已改善</span>;
  if (s === 'fixing') return <span className="tag amber" style={{ marginLeft: 8, verticalAlign: 'middle' }}>改善中</span>;
  return null;
}
