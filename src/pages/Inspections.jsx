import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { fmtShort, today } from '../lib/dates';
import { DeskPage, useIsMobile } from '../components/Shell';
import ReportHead from '../components/ReportHead';
import { InspectionForm, RESULT, RESULT_TAG } from '../components/InspectionsCard';

const KIND = { inspect: '查驗', test: '試驗' };

// 查驗／試驗總表：所有日期的查驗、試驗，可以篩選、補結果、列印
export default function Inspections() {
  const { pid, cfg } = useProject();
  const B = byId(cfg.buildings);
  const mobile = useIsMobile();
  const canEdit = cfg.role !== 'viewer';
  const [sp, setSp] = useSearchParams();
  const k = sp.get('k') || ''; const r = sp.get('r') || ''; const fb = sp.get('b') || ''; const ff = sp.get('f') || '';
  const from = sp.get('from') || ''; const to = sp.get('to') || ''; const q = sp.get('q') || '';
  const setQ = (patch) => { const n = new URLSearchParams(sp); Object.entries(patch).forEach(([a, v]) => (v ? n.set(a, v) : n.delete(a))); setSp(n, { replace: true }); };
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [showFilters, setShowFilters] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('inspections').select('*').eq('project_id', pid).order('log_date', { ascending: false }).order('created_at', { ascending: false });
    setList(data || []);
  }, [pid]);
  useEffect(() => { load(); }, [load]);

  const t = today();
  const overdue = (x) => x.result === 'pending' && x.due_date && x.due_date < t;
  const kw = q.trim().toLowerCase();
  const base = (list || []).filter((x) =>
    (!k || x.kind === k) && (!fb || x.building_id === fb) && (!ff || x.floor === ff) &&
    (!from || x.log_date >= from) && (!to || x.log_date <= to) &&
    (!kw || `${x.item} ${x.by_whom || ''} ${x.value || ''} ${x.note || ''} ${B[x.building_id]?.name || ''} ${x.floor || ''}`.toLowerCase().includes(kw)));
  const shown = base.filter((x) => !r || (r === 'overdue' ? overdue(x) : x.result === r));
  const count = (res) => base.filter((x) => x.result === res).length;
  const nOver = base.filter(overdue).length;
  const filtered = !!(k || fb || ff || from || to || kw || r);
  const loc = (x) => (x.building_id ? `${B[x.building_id]?.name || ''} ${x.floor || ''}`.trim() : '—');
  const nCond = [k, fb, from || to, kw].filter(Boolean).length;

  return (
    <DeskPage sub="查驗／試驗" title="查驗／試驗" actions={<>
      <button className="btn sm" disabled={!shown.length} onClick={() => window.print()}>列印目前清單</button>
      {canEdit && <button className="btn sm primary" onClick={() => setEdit('new')}>＋ 新增</button>}
    </>}>
      <div className="no-print stack" style={{ gap: 18 }}>
        {mobile && (
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
            篩選{nCond ? `（${nCond} 個條件）` : ''} {showFilters ? '▴' : '▾'}
          </button>
        )}
        {(!mobile || showFilters) && (
          <div className="card pad issue-filters">
            <label className="label">類別<select className="select sm" value={k} onChange={(e) => setQ({ k: e.target.value })}><option value="">查驗＋試驗</option><option value="inspect">查驗</option><option value="test">試驗</option></select></label>
            <label className="label">棟別<select className="select sm" value={fb} onChange={(e) => setQ({ b: e.target.value, f: '' })}><option value="">全部棟別</option>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label className="label">樓層<select className="select sm" value={ff} disabled={!fb} onChange={(e) => setQ({ f: e.target.value })}><option value="">{fb ? '全部樓層' : '先選棟別'}</option>{buildingFloors(B[fb]).slice().reverse().map((f) => <option key={f}>{f}</option>)}</select></label>
            <div className="label">日期
              <div className="row" style={{ gap: 6 }}>
                <input aria-label="開始日期" className="input sm" type="date" value={from} max={to || t} onChange={(e) => setQ({ from: e.target.value })} />
                <span className="muted">～</span>
                <input aria-label="結束日期" className="input sm" type="date" value={to} min={from || undefined} max={t} onChange={(e) => setQ({ to: e.target.value })} />
              </div>
            </div>
            <label className="label grow">搜尋<input className="input sm" type="search" placeholder="項目、查驗單位、數值，例如 鋼筋、監造" value={q} onChange={(e) => setQ({ q: e.target.value })} /></label>
            {filtered && <button className="link small" style={{ alignSelf: 'flex-end', paddingBottom: 10 }} onClick={() => setQ({ k: '', b: '', f: '', from: '', to: '', q: '', r: '' })}>清除篩選</button>}
          </div>
        )}

        <div className="seg seg-scroll" style={{ maxWidth: 620 }} role="tablist" aria-label="依結果篩選">
          {[['', '全部', base.length], ['pass', '合格', count('pass')], ['fail', '待改善', count('fail')], ['pending', '待結果', count('pending')], ['overdue', '逾期', nOver]].map(([key, l, n]) => (
            <button key={key || 'all'} role="tab" aria-selected={r === key} className={r === key ? 'on' : ''} onClick={() => setQ({ r: key })} style={key === 'overdue' && n ? { color: 'var(--red)' } : null}>{l} <span className="num" style={{ marginLeft: 4 }}>{n}</span></button>
          ))}
        </div>
        {nOver > 0 && r !== 'overdue' && <div className="error small">{nOver} 筆試驗已經過了預計出結果的日期，還沒補上結果。點「逾期」查看。</div>}

        {list === null ? <div className="spinner">讀取中…</div> : !shown.length ? <div className="card empty">{list.length ? '沒有符合的查驗或試驗' : '還沒有查驗或試驗紀錄，按右上「＋ 新增」開始記錄'}</div> : mobile ? (
          <div className="stack" style={{ gap: 8 }}>
            {shown.map((x) => (
              <div key={x.id} className={`insp-row ${canEdit ? 'click' : ''}`} style={{ background: '#fff', alignItems: 'flex-start' }} onClick={() => canEdit && setEdit(x)}>
                <div className="grow">
                  <div className="tiny muted">{fmtShort(x.log_date)}　{KIND[x.kind]}　{loc(x)}</div>
                  <div className="bold">{x.item}</div>
                  <div className="tiny muted">{[x.by_whom, x.value, x.result === 'pending' && x.due_date && `預計 ${fmtShort(x.due_date)} 出結果`, x.note].filter(Boolean).join('，')}</div>
                </div>
                <span className={`tag ${overdue(x) ? 'red' : RESULT_TAG[x.result]}`}>{overdue(x) ? '逾期' : RESULT[x.result]}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="card table-wrap">
            <table className="t">
              <thead><tr><th style={{ width: 100 }}>日期</th><th style={{ width: 60 }}>類別</th><th>項目</th><th style={{ width: 110 }}>位置</th><th style={{ width: 100 }}>查驗單位</th><th>數值／備註</th><th style={{ width: 120 }}>結果</th></tr></thead>
              <tbody>
                {shown.map((x) => (
                  <tr key={x.id} className={canEdit ? 'click' : ''} onClick={() => canEdit && setEdit(x)}>
                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtShort(x.log_date)}</td>
                    <td>{KIND[x.kind]}</td>
                    <td><b>{x.item}</b></td>
                    <td>{loc(x)}</td>
                    <td>{x.by_whom || '—'}</td>
                    <td className="small">{[x.value, x.note].filter(Boolean).join('；') || <span className="muted">—</span>}</td>
                    <td>
                      <span className={`tag ${overdue(x) ? 'red' : RESULT_TAG[x.result]}`}>{overdue(x) ? '逾期' : RESULT[x.result]}</span>
                      {x.result === 'pending' && x.due_date && <div className="tiny muted" style={{ marginTop: 2 }}>預計 {fmtShort(x.due_date)}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {canEdit && <div className="tiny muted" style={{ padding: '10px 16px' }}>點任一列可以修改或補上結果</div>}
          </div>
        )}
      </div>

      {/* 列印用：只在列印時出現 */}
      <div className="print-only">
        <div className="report">
          <ReportHead title="查驗／試驗紀錄" right={<>{[k && KIND[k], fb && B[fb]?.name, ff, (from || to) && `${from ? fmtShort(from) : '最早'}～${to ? fmtShort(to) : fmtShort(t)}`, r && (r === 'overdue' ? '逾期' : RESULT[r]), kw && `搜尋「${q.trim()}」`].filter(Boolean).join('，') || '全部紀錄'}<br />列印日期 {fmtShort(t)}</>} />
          <table className="t">
            <thead><tr><th>項次</th><th>日期</th><th>類別</th><th>項目</th><th>位置</th><th>單位</th><th>數值／備註</th><th>結果</th></tr></thead>
            <tbody>{shown.map((x, i) => <tr key={x.id}><td>{i + 1}</td><td style={{ whiteSpace: 'nowrap' }}>{fmtShort(x.log_date)}</td><td style={{ whiteSpace: 'nowrap' }}>{KIND[x.kind]}</td><td>{x.item}</td><td style={{ whiteSpace: 'nowrap' }}>{loc(x)}</td><td style={{ whiteSpace: 'nowrap' }}>{x.by_whom || '—'}</td><td>{[x.value, x.note, x.result === 'pending' && x.due_date && `預計 ${fmtShort(x.due_date)} 出結果`].filter(Boolean).join('；') || '—'}</td><td style={{ whiteSpace: 'nowrap' }}>{overdue(x) ? '逾期' : RESULT[x.result]}</td></tr>)}</tbody>
          </table>
          <div className="foot"><span>共 {shown.length} 筆</span><span>{cfg.project.name}</span></div>
        </div>
      </div>

      {edit && <InspectionForm pickDate date={edit === 'new' ? t : edit.log_date} item={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={load} />}
    </DeskPage>
  );
}
