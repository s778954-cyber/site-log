import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { byId, useProject } from '../lib/data';
import { fmtDate, fmtShort, fmtTime, toISO } from '../lib/dates';
import { headcountByTrade, loadDay, photoEntry, sumObj, vendorBreakdown } from '../lib/report';
import { supabase } from '../lib/supabase';
import { listRevisions, ACTION_LABEL } from '../lib/revisions';
import { RESULT } from '../components/InspectionsCard';
import { equipLabel } from '../components/EquipmentCard';
import ReportHead from '../components/ReportHead';
import WordButton from '../components/WordButton';
import { fmtQty } from '../lib/units';

export default function DailyReport() {
  const { pid, cfg } = useProject();
  const { date } = useParams();
  const [d, setD] = useState(null);
  const ref = useRef(null);
  const B = byId(cfg.buildings); const T = byId(cfg.trades); const M = byId(cfg.materials); const V = byId(cfg.vendors);

  useEffect(() => {
    (async () => {
      const [day, insp, revs] = await Promise.all([
        loadDay(pid, date),
        supabase.from('inspections').select('*').eq('project_id', pid).eq('log_date', date).order('created_at'),
        listRevisions(pid, date)
      ]);
      setD({ ...day, insp: insp.data || [], revs });
    })();
  }, [pid, date]);
  if (!d) return <div className="spinner">讀取中…</div>;

  const work = d.entries.filter((e) => e.kind === 'work');
  const issues = d.entries.filter((e) => e.kind === 'issue');
  // 鎖定的日報用確認當下的人數；還沒鎖定就照記錄加總＋手動修正
  const hc = d.log?.locked && d.log?.headcount && Object.keys(d.log.headcount).length ? d.log.headcount : { ...headcountByTrade(d.entries, cfg.trades), ...(d.log?.headcount_manual || {}) };
  const vb = vendorBreakdown(d.entries, cfg.trades, cfg.vendors);
  const equipment = (Array.isArray(d.log?.equipment) ? d.log.equipment : []).filter((x) => x.count > 0);
  const lastRev = d.revs[d.revs.length - 1];
  const edits = d.revs.filter((r) => r.action === 'reconfirm').length;
  const loc = (e) => `${B[e.building_id]?.name || ''} ${e.floor || ''}`;
  const moved = (e) => (e.moved_floor ? ` → ${e.moved_period || '下午'} ${e.moved_building_id && e.moved_building_id !== e.building_id ? B[e.moved_building_id]?.name + ' ' : ''}${e.moved_floor}` : '');
  // 每個工種出現在哪些位置
  const where = {};
  work.forEach((e) => { const k = T[e.trade_id]?.name || '未分類'; (where[k] = where[k] || []).push(`${loc(e)}${moved(e)}（${e.headcount}）`); });
  const sorted = [...work].sort((a, b) => (B[a.building_id]?.sort ?? 0) - (B[b.building_id]?.sort ?? 0) || loc(a).localeCompare(loc(b), 'zh-Hant', { numeric: true }));
  const photos = d.photos.filter((p) => p.in_report && p.entry_id);
  const safety = Object.entries(d.log?.safety || {}).filter(([, v]) => v).map(([k]) => k);

  const NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  let secNo = 0;
  const no = () => NUMS[secNo++];
  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <div className="report-bar no-print">
        <Link className="btn" to={`/p/${pid}/daily/${date}`}>‹ 回日誌</Link>
        <button className="btn primary" onClick={() => window.print()}>列印／存成 PDF</button>
        <WordButton target={ref} filename={`施工日報_${date}.doc`} />
      </div>
      <div className="report" ref={ref}>
        {!d.log?.locked && <div className="banner no-print">這份日報還沒確認鎖定，內容可能還會變動</div>}
        <ReportHead title="施工日報" right={<>{fmtDate(date)}<br />上午 {d.log?.weather_am || '—'} ／ 下午 {d.log?.weather_pm || '—'}</>} />

        <div className="kpis r-kpis">
          <div className="kpi"><div className="tiny muted">今日出工</div><div className="v">{sumObj(hc)}<span className="small"> 人</span></div></div>
          <div className="kpi"><div className="tiny muted">工種</div><div className="v">{Object.keys(hc).filter((k) => hc[k]).length}<span className="small"> 種</span></div></div>
          <div className="kpi"><div className="tiny muted">作業位置</div><div className="v">{new Set(work.map((e) => loc(e))).size}<span className="small"> 處</span></div></div>
          <div className="kpi red"><div className="tiny k">新增缺失</div><div className="v">{issues.length}<span className="small" style={{ color: 'var(--red)' }}> 項</span></div></div>
        </div>

        <section>
          <h3>{no()}、出工人數（依工種）</h3>
          <table className="t"><thead><tr><th style={{ width: 90 }}>工種</th><th style={{ width: 60 }}>人數</th>{Object.keys(vb).length > 0 && <th>廠商</th>}<th>位置</th></tr></thead>
            <tbody>
              {Object.entries(hc).filter(([, v]) => v).map(([k, v]) => <tr key={k}><td>{k}</td><td><b>{v}</b></td>{Object.keys(vb).length > 0 && <td>{vb[k] || '—'}</td>}<td>{(where[k] || []).join('、')}</td></tr>)}
              <tr><td><b>合計</b></td><td><b>{sumObj(hc)}</b></td>{Object.keys(vb).length > 0 && <td></td>}<td></td></tr>
            </tbody></table>
        </section>

        <section>
          <h3>{no()}、施工內容（依位置）</h3>
          <table className="t"><thead><tr><th style={{ width: 80 }}>棟別</th><th style={{ width: 110 }}>樓層</th><th style={{ width: 90 }}>工種</th><th>工作內容</th></tr></thead>
            <tbody>
              {sorted.map((e) => <tr key={e.id}><td>{B[e.building_id]?.name}</td><td>{e.floor}{moved(e)}</td><td>{T[e.trade_id]?.name} {e.headcount}{e.vendor_id ? <div className="tiny muted">{V[e.vendor_id]?.name}</div> : null}</td><td>{e.content}</td></tr>)}
              {!sorted.length && <tr><td colSpan={4} className="muted">無</td></tr>}
            </tbody></table>
        </section>

        {(d.ins.length > 0 || d.uses.length > 0) && (
          <section>
            <h3>{no()}、材料</h3>
            <table className="t"><thead><tr><th style={{ width: 60 }}></th><th>材料</th><th>數量</th><th>廠商／使用位置</th><th>備註</th></tr></thead>
              <tbody>
                {d.ins.map((m) => <tr key={m.id}><td>進場</td><td>{M[m.material_id]?.name}</td><td>{fmtQty(m.qty, M[m.material_id], m.per_unit, m.spec)}</td><td>{V[m.vendor_id]?.name || '—'}</td><td>{m.location || ''}</td></tr>)}
                {d.uses.map((m) => <tr key={m.id}><td>使用</td><td>{M[m.material_id]?.name}</td><td>{fmtQty(m.qty, M[m.material_id])}</td><td>{m.building_id ? `${B[m.building_id]?.name || ''} ${m.floor || ''}` : '—'}</td><td>{m.note || ''}</td></tr>)}
              </tbody></table>
          </section>
        )}

        {equipment.length > 0 && (
          <section>
            <h3>{no()}、機具</h3>
            <div>{equipment.map((x) => `${equipLabel(x)} ${x.count} 台${x.note ? `（${x.note}）` : ''}`).join('、')}</div>
          </section>
        )}

        {d.log?.bolida > 0 && (
          <section>
            <h3>{no()}、保力達</h3>
            <div>今日共 <b>{d.log.bolida}</b> 瓶</div>
          </section>
        )}

        {d.insp.length > 0 && (
          <section>
            <h3>{no()}、查驗／試驗</h3>
            <table className="t"><thead><tr><th style={{ width: 54 }}>類別</th><th>項目</th><th style={{ width: 100 }}>位置</th><th style={{ width: 90 }}>單位</th><th>數值／備註</th><th style={{ width: 70 }}>結果</th></tr></thead>
              <tbody>{d.insp.map((x) => <tr key={x.id}><td>{x.kind === 'test' ? '試驗' : '查驗'}</td><td>{x.item}</td><td>{x.building_id ? `${B[x.building_id]?.name || ''} ${x.floor || ''}` : '—'}</td><td>{x.by_whom || '—'}</td><td>{[x.value, x.note, x.result === 'pending' && x.due_date && `預計 ${fmtShort(x.due_date)} 出結果`].filter(Boolean).join('；') || '—'}</td><td style={{ color: x.result === 'pass' ? '#166534' : x.result === 'fail' ? 'var(--red)' : 'var(--yellow-ink)', fontWeight: 500 }}>{RESULT[x.result]}</td></tr>)}</tbody>
            </table>
          </section>
        )}

        <section>
          <h3>{no()}、缺失</h3>
          <table className="t"><thead><tr><th style={{ width: 110 }}>位置</th><th>內容</th><th style={{ width: 80 }}>指派</th><th style={{ width: 70 }}>狀態</th></tr></thead>
            <tbody>
              {issues.map((e) => <tr key={e.id}><td>{loc(e)}{e.unit ? `-${e.unit}` : ''}</td><td>{e.content}</td><td>{T[e.trade_id]?.name || '—'}</td><td style={{ color: e.issue_status === 'done' ? '#166534' : 'var(--red)', fontWeight: 500 }}>{e.issue_status === 'done' ? '已改善' : e.issue_status === 'fixing' ? '改善中' : '未處理'}</td></tr>)}
              {!issues.length && <tr><td colSpan={4} className="muted">今日無新增缺失</td></tr>}
            </tbody></table>
        </section>

        {(safety.length > 0 || d.log?.notes) && (
          <section>
            <h3>{no()}、勞安與重要事項</h3>
            {safety.length > 0 && <div>勞安：{safety.map((s) => `☑ ${s}`).join('　')}</div>}
            {d.log?.notes && <div style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{d.log.notes}</div>}
          </section>
        )}

        <section>
          <h3>{no()}、明日待辦事項</h3>
          {d.log?.todo?.trim()
            ? <ol style={{ margin: 0, paddingLeft: 22, lineHeight: 1.9 }}>{d.log.todo.split('\n').map((t) => t.trim()).filter(Boolean).map((t, i) => <li key={i}>{t.replace(/^\s*(?:[-•・*]|\d+[.、)）])\s*/, '')}</li>)}</ol>
            : <div className="muted">無</div>}
        </section>

        {photos.length > 0 && (
          <section>
            <h3>施工照片</h3>
            <div className="r-photos">
              {photos.map((p) => {
                const e = photoEntry(d, p);
                const after = e?.kind === 'issue' && p.is_after;
                const statusNow = e?.issue_status === 'done' ? '已改善' : e?.issue_status === 'fixing' ? '改善中' : '未處理';
                return (
                  <figure key={p.id} style={{ margin: 0 }}>
                    <img src={p.url} alt="" />
                    <figcaption className="tiny" style={{ color: e?.kind === 'issue' ? 'var(--red)' : 'var(--muted)', marginTop: 4 }}>
                      {e ? `${loc(e)}${e.unit ? `-${e.unit}` : ''}${e.log_date !== date ? `（${fmtShort(e.log_date)} 發現）` : ''}｜${e.kind === 'issue' ? '缺失 ' : (T[e.trade_id]?.name || '') + ' '}${e.content || ''}` : ''}
                      {after && <span style={{ color: '#166534', fontWeight: 700 }}>（改善後{statusNow === '已改善' ? '，已改善' : ''}）</span>}
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          </section>
        )}

        <div className="foot">
          <span>本日報由巡場記錄自動產生{d.log?.locked ? '，已確認鎖定' : ''}{edits > 0 && lastRev ? `。確認後修改過 ${edits} 次，最後一次 ${fmtShort(toISO(new Date(lastRev.at)))} ${fmtTime(lastRev.at)}（${lastRev.by_name || '—'}，${ACTION_LABEL[lastRev.action]}）` : ''}</span>
          <span>{cfg.project.name}</span>
        </div>
      </div>
    </div>
  );
}
