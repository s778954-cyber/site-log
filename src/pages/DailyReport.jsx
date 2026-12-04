import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { byId, useProject } from '../lib/data';
import { fmtDate } from '../lib/dates';
import { downloadWord, headcountByTrade, loadDay, sumObj } from '../lib/report';
import { fmtQty } from '../lib/units';

export default function DailyReport() {
  const { pid, cfg } = useProject();
  const { date } = useParams();
  const [d, setD] = useState(null);
  const ref = useRef(null);
  const B = byId(cfg.buildings); const T = byId(cfg.trades); const M = byId(cfg.materials); const V = byId(cfg.vendors);

  useEffect(() => { loadDay(pid, date).then(setD); }, [pid, date]);
  if (!d) return <div className="spinner">讀取中…</div>;

  const work = d.entries.filter((e) => e.kind === 'work');
  const issues = d.entries.filter((e) => e.kind === 'issue');
  const hc = d.log?.headcount && Object.keys(d.log.headcount).length ? d.log.headcount : headcountByTrade(d.entries, cfg.trades);
  const loc = (e) => `${B[e.building_id]?.name || ''} ${e.floor || ''}`;
  const moved = (e) => (e.moved_floor ? ` → ${e.moved_period || '下午'} ${e.moved_building_id && e.moved_building_id !== e.building_id ? B[e.moved_building_id]?.name + ' ' : ''}${e.moved_floor}` : '');
  // 每個工種出現在哪些位置
  const where = {};
  work.forEach((e) => { const k = T[e.trade_id]?.name || '未分類'; (where[k] = where[k] || []).push(`${loc(e)}${moved(e)}（${e.headcount}）`); });
  const sorted = [...work].sort((a, b) => (B[a.building_id]?.sort ?? 0) - (B[b.building_id]?.sort ?? 0) || loc(a).localeCompare(loc(b), 'zh-Hant', { numeric: true }));
  const photos = d.photos.filter((p) => p.in_report && p.entry_id);
  const safety = Object.entries(d.log?.safety || {}).filter(([, v]) => v).map(([k]) => k);

  const NUMS = ['一', '二', '三', '四', '五', '六', '七', '八'];
  let secNo = 0;
  const no = () => NUMS[secNo++];
  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <div className="report-bar no-print">
        <Link className="btn" to={`/p/${pid}/daily/${date}`}>‹ 回日誌</Link>
        <button className="btn primary" onClick={() => window.print()}>列印／存成 PDF</button>
        <button className="btn" onClick={() => downloadWord(ref.current, `施工日報_${date}.doc`)}>下載 Word</button>
      </div>
      <div className="report" ref={ref}>
        <div className="r-head">
          <div><div className="small muted">{cfg.project.name}</div><div className="r-title">施工日報</div></div>
          <div className="small muted" style={{ textAlign: 'right', lineHeight: 1.6 }}>
            {fmtDate(date)}<br />上午 {d.log?.weather_am || '—'} ／ 下午 {d.log?.weather_pm || '—'}
          </div>
        </div>

        <div className="kpis" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          <div className="kpi"><div className="tiny muted">今日出工</div><div className="v">{sumObj(hc)} 人</div></div>
          <div className="kpi"><div className="tiny muted">工種</div><div className="v">{Object.keys(hc).filter((k) => hc[k]).length} 種</div></div>
          <div className="kpi"><div className="tiny muted">作業位置</div><div className="v">{new Set(work.map((e) => loc(e))).size} 處</div></div>
          <div className="kpi red"><div className="tiny k">新增缺失</div><div className="v">{issues.length} 項</div></div>
        </div>

        <section>
          <h3>{no()}、出工人數（依工種）</h3>
          <table className="t"><thead><tr><th style={{ width: 90 }}>工種</th><th style={{ width: 60 }}>人數</th><th>位置</th></tr></thead>
            <tbody>
              {Object.entries(hc).filter(([, v]) => v).map(([k, v]) => <tr key={k}><td>{k}</td><td><b>{v}</b></td><td>{(where[k] || []).join('、')}</td></tr>)}
              <tr><td><b>合計</b></td><td><b>{sumObj(hc)}</b></td><td></td></tr>
            </tbody></table>
        </section>

        <section>
          <h3>{no()}、施工內容（依位置）</h3>
          <table className="t"><thead><tr><th style={{ width: 80 }}>棟別</th><th style={{ width: 110 }}>樓層</th><th style={{ width: 90 }}>工種</th><th>工作內容</th></tr></thead>
            <tbody>
              {sorted.map((e) => <tr key={e.id}><td>{B[e.building_id]?.name}</td><td>{e.floor}{moved(e)}</td><td>{T[e.trade_id]?.name} {e.headcount}</td><td>{e.content}</td></tr>)}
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

        <section>
          <h3>{no()}、缺失</h3>
          <table className="t"><thead><tr><th style={{ width: 110 }}>位置</th><th>內容</th><th style={{ width: 80 }}>指派</th><th style={{ width: 70 }}>狀態</th></tr></thead>
            <tbody>
              {issues.map((e) => <tr key={e.id}><td>{loc(e)}</td><td>{e.content}</td><td>{T[e.trade_id]?.name || '—'}</td><td style={{ color: e.issue_status === 'done' ? '#166534' : 'var(--red)', fontWeight: 500 }}>{e.issue_status === 'done' ? '已改善' : e.issue_status === 'fixing' ? '改善中' : '未處理'}</td></tr>)}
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
            ? <ol style={{ margin: 0, paddingLeft: 22, lineHeight: 1.9 }}>{d.log.todo.split('\n').map((t) => t.trim()).filter(Boolean).map((t, i) => <li key={i}>{t.replace(/^[-•・\d.、)）\s]+/, '')}</li>)}</ol>
            : <div className="muted">無</div>}
        </section>

        {photos.length > 0 && (
          <section>
            <h3>施工照片</h3>
            <div className="r-photos">
              {photos.map((p) => {
                const e = d.entries.find((x) => x.id === p.entry_id);
                const after = e?.kind === 'issue' && p.is_after;
                return (
                  <figure key={p.id} style={{ margin: 0 }}>
                    <img src={p.url} alt="" />
                    <figcaption className="tiny" style={{ color: e?.kind === 'issue' ? 'var(--red)' : 'var(--muted)', marginTop: 4 }}>
                      {e ? `${loc(e)}｜${e.kind === 'issue' ? '缺失 ' : (T[e.trade_id]?.name || '') + ' '}${e.content || ''}` : ''}
                      {after && <span style={{ color: '#166534', fontWeight: 700 }}>（已改善）</span>}
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          </section>
        )}

        <div className="foot"><span>本日報由巡場記錄自動產生{d.log?.locked ? ' ・ 已確認鎖定' : ''}</span><span>{cfg.project.name}</span></div>
      </div>
    </div>
  );
}
