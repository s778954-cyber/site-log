import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { addDays, fmtDate, fmtShort, fmtTime, toISO, today } from '../lib/dates';
import { headcountByTrade, loadDay, photoEntry, progressStats, saveLog, sumObj, vendorBreakdown } from '../lib/report';
import { DeskPage, PendingBanner, useIsMobile } from '../components/Shell';
import DeskRecordPanel from '../components/DeskRecordPanel';
import EquipmentCard from '../components/EquipmentCard';
import InspectionsCard from '../components/InspectionsCard';
import CopyYesterday from '../components/CopyYesterday';
import BolidaCard from '../components/BolidaCard';
import { ACTION_LABEL, diffSnapshot, listRevisions, logRevision, makeSnapshot } from '../lib/revisions';
import { fetchWeather } from '../lib/weather';
import { fmtQty } from '../lib/units';

export const WEATHER = ['晴', '多雲', '陰', '雨', '大雨', '颱風'];
const SAFETY = ['勤前教育（危害告知）', '新進人員已加保', '個人防護具檢查'];

export default function Daily() {
  const { pid, cfg } = useProject();
  const params = useParams();
  const date = params.date || today();
  const nav = useNavigate();
  const B = byId(cfg.buildings); const T = byId(cfg.trades); const M = byId(cfg.materials);

  const [day, setDay] = useState(null);
  const [log, setLog] = useState({});
  const [fb, setFb] = useState(''); const [ft, setFt] = useState('');
  const [openIssues, setOpenIssues] = useState(0);
  const [prog, setProg] = useState(null);
  const [msg, setMsg] = useState('');
  const [panel, setPanel] = useState(null); // null／'new'／entry
  const [copyOpen, setCopyOpen] = useState(false);
  const [revs, setRevs] = useState([]);
  const [showRevs, setShowRevs] = useState(false);
  const [wxBusy, setWxBusy] = useState(false);
  const isFuture = date > today();
  const mobile = useIsMobile();

  const load = useCallback(async () => {
    const d = await loadDay(pid, date);
    setDay(d);
    setLog(d.log || {});
    setRevs(await listRevisions(pid, date));
  }, [pid, date]);

  useEffect(() => { setDay(null); load(); }, [load]);
  useEffect(() => {
    supabase.from('entries').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('kind', 'issue').neq('issue_status', 'done')
      .then(({ count }) => setOpenIssues(count || 0));
    supabase.from('progress').select('*').eq('project_id', pid).then(({ data }) => setProg(progressStats(cfg, data || [])));
  }, [pid, cfg]);

  const calc = useMemo(() => (day ? headcountByTrade(day.entries, cfg.trades) : {}), [day, cfg.trades]);
  const vb = useMemo(() => (day ? vendorBreakdown(day.entries, cfg.trades, cfg.vendors) : {}), [day, cfg.trades, cfg.vendors]);
  const V = byId(cfg.vendors);
  const locked0 = !!log.locked;
  // 人數：鎖定時看確認當下存的數字；沒鎖定時依記錄自動加總，只有「手動改過」的工種用手動數字
  const manual = log.headcount_manual || {};
  const hc = locked0 && log.headcount && Object.keys(log.headcount).length ? log.headcount : { ...calc, ...manual };
  const setHead = (k, n) => {
    const next = { ...manual };
    if (calc[k] !== undefined && n === calc[k]) delete next[k]; else next[k] = n;
    update({ headcount_manual: next });
  };
  const rows = (day?.entries || []).filter((e) => (!fb || e.building_id === fb) && (!ft || e.trade_id === ft));
  const locked = locked0;

  const update = async (patch) => {
    const next = { ...log, ...patch };
    setLog(next);
    try { const saved = await saveLog(pid, date, patch); setLog(saved); } catch (e) { setMsg(e.message); }
  };

  const confirm = async () => {
    try {
      const snap = makeSnapshot(day, hc);
      const before = log.snapshot;
      await saveLog(pid, date, { headcount: hc, headcount_manual: manual, snapshot: snap, notes: log.notes || '', todo: log.todo || '', safety: log.safety || {}, weather_am: log.weather_am, weather_pm: log.weather_pm, equipment: log.equipment || [], locked: true });
      await logRevision(pid, date, before ? 'reconfirm' : 'confirm', before ? diffSnapshot(before, snap) : '');
      nav(`/p/${pid}/report/daily/${date}`);
    } catch (e) { setMsg(e.message); }
  };
  const unlock = async () => {
    await update({ locked: false });
    await logRevision(pid, date, 'unlock');
    setRevs(await listRevisions(pid, date));
  };
  const autoWeather = async (silent) => {
    const pr = cfg.project;
    if (pr?.lat == null || pr?.lon == null) { if (!silent) setMsg('先到「案場設定」設定案場位置，才能自動帶入天氣'); return; }
    setWxBusy(true);
    try {
      const w = await fetchWeather(pr.lat, pr.lon, date);
      const patch = {};
      if (w.am && (!silent || !log.weather_am)) patch.weather_am = w.am;
      if (w.pm && (!silent || !log.weather_pm)) patch.weather_pm = w.pm;
      if (Object.keys(patch).length) await update(patch);
    } catch (e) { if (!silent) setMsg(e.message); }
    setWxBusy(false);
  };
  // 天氣兩格都空白時，自動帶入一次（今天下午才抓得到下午的天氣，所以今天只在中午後自動抓）
  useEffect(() => {
    if (!day || locked0 || isFuture || cfg.project?.lat == null || log.weather_am || log.weather_pm) return;
    if (date === today() && new Date().getHours() < 12) return;
    autoWeather(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);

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
        <input className="input sm" type="date" aria-label="選擇日期" style={{ width: 160 }} value={date} max={today()} onChange={(e) => e.target.value && e.target.value <= today() && nav(`/p/${pid}/daily/${e.target.value}`)} />
        <button className="btn sm" disabled={date >= today()} onClick={() => nav(`/p/${pid}/daily/${addDays(date, 1)}`)} aria-label="後一天">›</button>
        {date !== today() && <button className="btn sm" onClick={() => nav(`/p/${pid}/daily`)}>今天</button>}
        <span className="hide-m" style={{ width: 8 }} />
        {!isFuture && !locked
          ? <button className="btn cta" onClick={confirm} disabled={!day}>確認並生成日報</button>
          : !isFuture && <Link className="btn cta" to={`/p/${pid}/report/daily/${date}`}>查看日報</Link>}
      </>}
    >
      <PendingBanner />
      {msg && <div className="error">{msg}</div>}
      {isFuture && <div className="banner">這天還沒到，不能記錄</div>}
      {locked && (
        <div className="banner row between wrap">
          <span>這天的日報已確認鎖定。</span>
          <span className="row"><Link className="btn sm primary" to={`/p/${pid}/report/daily/${date}`}>查看日報</Link>{cfg.role !== 'viewer' && <button className="btn sm" onClick={unlock}>解鎖修改</button>}</span>
        </div>
      )}
      {revs.length > 0 && (
        <div className="small muted">
          <button className="link small" style={{ padding: 0 }} aria-expanded={showRevs} onClick={() => setShowRevs(!showRevs)}>修改紀錄 {revs.length} 筆 {showRevs ? '▴' : '▾'}</button>
          {showRevs && (
            <div className="card" style={{ marginTop: 8, padding: '6px 14px' }}>
              {revs.slice().reverse().map((r) => (
                <div key={r.id} className="row" style={{ gap: 10, padding: '6px 0', borderBottom: '1px solid var(--line)', alignItems: 'baseline' }}>
                  <span className="num" style={{ width: 92, fontWeight: 600 }}>{fmtShort(toISO(new Date(r.at)))} {fmtTime(r.at)}</span>
                  <span style={{ width: 72 }}>{r.by_name || '—'}</span>
                  <b style={{ width: 70 }}>{ACTION_LABEL[r.action]}</b>
                  <span className="grow">{r.summary}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {!day ? <div className="spinner">讀取中…</div> : (
        <>
          <div className="kpis">
            <div className="kpi"><div className="small muted k">今日出工</div><div className="v">{sumObj(hc)} <span className="small">人</span></div></div>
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
                  <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
                    <select aria-label="篩選棟別" className="select sm" style={{ width: 120 }} value={fb} onChange={(e) => setFb(e.target.value)}><option value="">全部棟別</option>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                    <select aria-label="篩選工種" className="select sm" style={{ width: 120 }} value={ft} onChange={(e) => setFt(e.target.value)}><option value="">全部工種</option>{cfg.trades.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                    {!locked && !isFuture && cfg.role !== 'viewer' && <button className="btn sm" onClick={() => setCopyOpen(true)}>從前一天複製</button>}
                    {!locked && !isFuture && cfg.role !== 'viewer' && (mobile ? <Link className="btn sm primary" to={`/p/${pid}/record/new${date === today() ? '' : `?date=${date}`}`}>＋ 新增</Link> : <button className="btn sm primary" onClick={() => setPanel('new')}>＋ 新增一筆</button>)}
                  </div>
                </div>
                {mobile ? (
                  <div className="stack" style={{ gap: 8, padding: 12 }}>
                    {rows.map((e) => {
                      const issue = e.kind === 'issue';
                      return (
                        <div key={e.id} className={`entry ${issue ? 'issue' : ''} ${locked ? 'static' : ''}`} onClick={() => !locked && nav(`/p/${pid}/record/${e.id}`)}>
                          <div className="loc">{e.floor}<small>{B[e.building_id]?.name || ''}</small></div>
                          <div className="grow">
                            <div className="main">{issue ? `缺失：${e.content || ''}` : `${T[e.trade_id]?.name || '—'} ${e.headcount || 0} 人`}{issue && <IssueTag s={e.issue_status} />}</div>
                            {e.vendor_id && <div className="tiny muted">{V[e.vendor_id]?.name}</div>}
                            <div className="small muted">{issue ? `${e.unit ? `${e.unit} 戶，` : ''}${T[e.trade_id] ? `指派${T[e.trade_id].name}` : '未指派'}` : e.content}</div>
                            {e.moved_floor && <span className="move-tag">{e.moved_period} 轉往 {e.moved_building_id !== e.building_id ? `${B[e.moved_building_id]?.name || ''} ` : ''}{e.moved_floor}</span>}
                          </div>
                          <div className="small muted num" style={{ fontWeight: 600 }}>{fmtTime(e.created_at)}</div>
                        </div>
                      );
                    })}
                    {!rows.length && <div className="empty">沒有記錄</div>}
                  </div>
                ) : (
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
                              : <><td>{T[e.trade_id]?.name || '—'}{e.vendor_id && <div className="tiny muted">{V[e.vendor_id]?.name}</div>}</td><td className="num" style={{ fontSize: 18 }}>{e.headcount}</td></>}
                            <td>{e.content}</td>
                            <td><div className="row" style={{ gap: 4 }}>{entryPhotos(e.id).slice(0, 3).map((p) => <img key={p.id} src={p.url} alt="" style={{ width: 44, height: 32, objectFit: 'cover', borderRadius: 5 }} />)}</div></td>
                          </tr>
                        ))}
                        {!rows.length && <tr><td colSpan={6} className="empty">沒有記錄</td></tr>}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="tiny muted" style={{ padding: '10px 16px' }}>{locked ? '日報已鎖定，要修改請先按上方「解鎖修改」' : '點任一列可修改內容、補照片或補「轉往其他位置」'}</div>
              </section>

              <section className="card pad stack">
                <div className="row between"><div className="title" style={{ fontSize: 16 }}>今日照片 <span className="small muted" style={{ fontWeight: 400 }}>{day.photos.length} 張</span></div><div className="tiny muted">點照片切換是否放進日報</div></div>
                {!day.photos.length && <div className="muted small">沒有照片</div>}
                <div className="photo-grid">
                  {day.photos.map((p) => {
                    const e = photoEntry(day, p);
                    const old = e && e.log_date !== date ? `（${fmtShort(e.log_date)} 的缺失）` : '';
                    const cap = e ? `${locLabel(e)} ${e.kind === 'issue' ? (p.is_after ? '改善後' : '改善前') : T[e.trade_id]?.name || ''}${old}` : p.material_in_id ? '送貨單' : '未分類照片';
                    return (
                      <figure key={p.id} onClick={() => !locked && togglePhoto(p)} style={{ cursor: 'pointer' }}>
                        <img src={p.url} alt={cap} className={p.in_report ? 'picked' : 'off'} />
                        <figcaption>{p.in_report ? '✓ ' : ''}{cap}</figcaption>
                      </figure>
                    );
                  })}
                </div>
              </section>

              <div className="pair">
                <EquipmentCard log={log} locked={locked || isFuture} update={update} />
                <InspectionsCard date={date} locked={locked || isFuture} />
              </div>
              <div className="pair">
              <section className="card pad stack" style={{ gap: 8 }}>
                <div className="title" style={{ fontSize: 16 }}>重要事項（選填）</div>
                <textarea className="input" disabled={locked} placeholder="例如：業主下午到場查看樣品屋" value={log.notes || ''} onChange={(e) => setLog({ ...log, notes: e.target.value })} onBlur={() => update({ notes: log.notes || '' })} />
              </section>

              <section className="card pad stack" style={{ gap: 8 }}>
                <div className="title" style={{ fontSize: 16 }}>明日待辦事項</div>
                <textarea className="input" rows={4} disabled={locked} placeholder={'一行一件，例如：\n4F 灌漿前鋼筋查驗\n通知磁磚廠商補料'} value={log.todo || ''} onChange={(e) => setLog({ ...log, todo: e.target.value })} onBlur={() => update({ todo: log.todo || '' })} />
              </section>

              </div>
            </div>

            <aside className="side">
              <BolidaCard pid={pid} date={date} disabled={locked || isFuture || cfg.role === 'viewer'} />

              <div className="card pad stack" style={{ gap: 10 }}>
                <div className="row between"><div className="title" style={{ fontSize: 16 }}>天氣</div>{!locked && !isFuture && <button className="link small" style={{ padding: 0 }} disabled={wxBusy} onClick={() => autoWeather(false)}>{wxBusy ? '抓取中…' : '自動帶入'}</button>}</div>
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
                    <span>{k}{!locked && manual[k] !== undefined && <span className="tiny" style={{ color: 'var(--yellow-ink)', background: 'var(--yellow-soft)', borderRadius: 5, padding: '1px 5px', marginLeft: 6 }}>手動，記錄 {calc[k] || 0}</span>}{locked && calc[k] !== undefined && Number(v) !== calc[k] && <span className="tiny muted">（記錄 {calc[k]}）</span>}{vb[k] && <span className="tiny muted" style={{ display: 'block' }}>{vb[k]}</span>}</span>
                    <input aria-label={`${k}人數`} className="input sm" style={{ width: 72, textAlign: 'center' }} disabled={locked} inputMode="numeric" defaultValue={v} key={`${k}-${v}`} onBlur={(e) => { const n = Number(e.target.value.replace(/\D/g, '')) || 0; if (n !== v) setHead(k, n); }} />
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

              <div className="tiny muted" style={{ textAlign: 'center' }}>按右上「確認並生成日報」後會鎖定，可存成 PDF 或下載 Word</div>
            </aside>
          </div>
        </>
      )}
      {copyOpen && <CopyYesterday date={date} onClose={() => setCopyOpen(false)} onSaved={load} />}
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
