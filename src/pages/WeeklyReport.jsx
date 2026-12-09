import { equipLabel } from '../components/EquipmentCard';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { signedUrls, supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { addDays, fmtShort, today, weekRange } from '../lib/dates';
import { headcountByTrade, progressStats, sumObj, vendorBreakdown } from '../lib/report';
import { RESULT } from '../components/InspectionsCard';
import ReportHead from '../components/ReportHead';
import WordButton from '../components/WordButton';
import { fmtQty, stockAt } from '../lib/units';

async function loadWeek(pid, start, end) {
  const prevStart = addDays(start, -7); const prevEnd = addDays(start, -1);
  const [e, pe, l, pl, ins, sc, iss, pr, ph, us, insp] = await Promise.all([
    supabase.from('entries').select('*').eq('project_id', pid).gte('log_date', start).lte('log_date', end),
    supabase.from('entries').select('log_date,kind,trade_id,headcount').eq('project_id', pid).gte('log_date', prevStart).lte('log_date', prevEnd),
    supabase.from('daily_logs').select('*').eq('project_id', pid).gte('log_date', start).lte('log_date', end),
    supabase.from('daily_logs').select('*').eq('project_id', pid).gte('log_date', prevStart).lte('log_date', prevEnd),
    supabase.from('material_ins').select('*').eq('project_id', pid).lte('log_date', end),
    supabase.from('stock_counts').select('*').eq('project_id', pid).lte('count_date', end).order('count_date'),
    supabase.from('entries').select('*').eq('project_id', pid).eq('kind', 'issue'),
    supabase.from('progress').select('*').eq('project_id', pid),
    supabase.from('photos').select('*').eq('project_id', pid).eq('in_report', true).not('entry_id', 'is', null).gte('log_date', start).lte('log_date', end).order('created_at', { ascending: false }).limit(8),
    supabase.from('material_uses').select('*').eq('project_id', pid).lte('log_date', end),
    supabase.from('inspections').select('*').eq('project_id', pid).gte('log_date', start).lte('log_date', end).order('log_date')
  ]);
  const urls = await signedUrls((ph.data || []).map((p) => p.path));
  return {
    entries: e.data || [], prevEntries: pe.data || [], logs: l.data || [], prevLogs: pl.data || [],
    ins: ins.data || [], uses: us.data || [], counts: sc.data || [], issues: iss.data || [], progress: pr.data || [],
    photos: (ph.data || []).map((p) => ({ ...p, url: urls[p.path] })),
    insp: insp.data || []
  };
}

// 每天的人數：有確認過就用確認的，沒有就用巡場記錄加總
function tradeDays(entries, logs, trades) {
  const byDate = {};
  entries.filter((x) => x.kind === 'work').forEach((x) => { (byDate[x.log_date] = byDate[x.log_date] || []).push(x); });
  logs.forEach((l) => { if (!byDate[l.log_date]) byDate[l.log_date] = []; });
  const total = {}; let days = 0;
  Object.keys(byDate).forEach((d) => {
    const log = logs.find((l) => l.log_date === d);
    const hc = log?.locked && log?.headcount && Object.keys(log.headcount).length ? log.headcount : { ...headcountByTrade(byDate[d], trades), ...(log?.headcount_manual || {}) };
    if (sumObj(hc) > 0) days += 1;
    Object.entries(hc).forEach(([k, v]) => { total[k] = (total[k] || 0) + (Number(v) || 0); });
  });
  return { total, days };
}


export default function WeeklyReport() {
  const { pid, cfg } = useProject();
  const params = useParams();
  const nav = useNavigate();
  const { start, end } = weekRange(params.date || today());
  const [w, setW] = useState(null);
  const [copied, setCopied] = useState(false);
  const ref = useRef(null);
  const B = byId(cfg.buildings); const T = byId(cfg.trades);

  useEffect(() => { setW(null); loadWeek(pid, start, end).then(setW); }, [pid, start, end]);
  if (!w) return <div className="spinner">讀取中…</div>;

  const { total, days } = tradeDays(w.entries, w.logs, cfg.trades);
  const NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  let secNo = 0;
  const no = () => NUMS[secNo++];
  const weekVb = vendorBreakdown(w.entries.filter((e) => e.log_date >= start && e.log_date <= end), cfg.trades, cfg.vendors);
  const equip = {};
  w.logs.forEach((l) => (Array.isArray(l.equipment) ? l.equipment : []).forEach((x) => { const k = equipLabel(x); equip[k] = (equip[k] || 0) + (Number(x.count) || 0); }));
  const equipList = Object.entries(equip).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  // 本週最後一份日報的「明日待辦」也放進下週重點
  const lastTodo = [...w.logs].sort((a, b) => b.log_date.localeCompare(a.log_date)).find((l) => l.todo?.trim())?.todo || '';
  const todoLines = lastTodo.split('\n').map((t) => t.trim().replace(/^\s*(?:[-•・*]|\d+[.、)）])\s*/, '')).filter(Boolean);
  // 人均用量：只用「主要使用工種」的人日去算（在物料設定裡指定），沒指定就不算，避免把不相關的工種也算進去
  const perDay = (m) => {
    const tn = T[m.trade_id]?.name;
    const d = tn ? total[tn] : 0;
    if (!m.used || !tn) return '—';
    if (!d) return `${tn}本週沒有出工`;
    return `${(m.used / d).toFixed(1)} ${m.unit}／${tn}人日`;
  };
  const prev = tradeDays(w.prevEntries, w.prevLogs, cfg.trades);
  const manDays = sumObj(total); const prevManDays = sumObj(prev.total);
  const tradeList = Object.entries(total).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
  const maxT = tradeList[0]?.[1] || 1;
  const rainDays = w.logs.filter((l) => /雨|颱/.test(`${l.weather_am}${l.weather_pm}`)).length;

  const inRange = (ts) => ts && ts.slice(0, 10) >= start && ts.slice(0, 10) <= end;
  const newIssues = w.issues.filter((i) => i.log_date >= start && i.log_date <= end);
  const fixed = w.issues.filter((i) => i.issue_status === 'done' && inRange(i.resolved_at));
  const open = w.issues.filter((i) => i.issue_status !== 'done');
  const openByLoc = {};
  open.forEach((i) => { const k = `${B[i.building_id]?.name || ''} ${i.floor || ''}`; openByLoc[k] = (openByLoc[k] || 0) + 1; });
  const topLoc = Object.entries(openByLoc).sort((a, b) => b[1] - a[1]);

  const prog = progressStats(cfg, w.progress);
  const stageName = cfg.stages.find((s) => s.id === prog.stageId)?.name || '';

  const inWeek = (x) => x.log_date >= start && x.log_date <= end;
  const mats = cfg.materials.map((m) => {
    const inList = w.ins.filter((i) => i.material_id === m.id && inWeek(i));
    const inW = inList.reduce((s, i) => s + Number(i.qty), 0);
    const usedW = m.kind === 'concrete' ? inW : w.uses.filter((u) => u.material_id === m.id && inWeek(u)).reduce((s, u) => s + Number(u.qty), 0);
    const sEnd = stockAt(m, end, w.counts, w.ins, w.uses);
    const low = sEnd !== null && m.safety_stock != null && sEnd < Number(m.safety_stock);
    const specs = {};
    if (m.kind === 'concrete') inList.forEach((i) => { const k = i.spec || '未填'; specs[k] = (specs[k] || 0) + Number(i.qty); });
    return { ...m, inW, used: usedW, sEnd, low, specs };
  }).filter((m) => m.inW || m.used || m.sEnd !== null);
  const lowMats = mats.filter((m) => m.low);

  const workByB = {};
  w.entries.filter((e) => e.kind === 'work').forEach((e) => { const k = B[e.building_id]?.name || ''; workByB[k] = (workByB[k] || 0) + (e.headcount || 0); });
  const topB = Object.entries(workByB).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);

  // 依規則自動產生摘要（不需要 AI、不花錢）
  const lines = [];
  lines.push(`本週出工 ${days} 天，共 ${manDays} 人日${prevManDays ? `（上週 ${prevManDays}，${manDays >= prevManDays ? '增加' : '減少'} ${Math.abs(manDays - prevManDays)}）` : ''}${rainDays ? `，雨天 ${rainDays} 天` : ''}。`);
  if (tradeList.length) lines.push(`人力以${tradeList.slice(0, 2).map(([k]) => k).join('、')}為主${topB.length ? `，主要在${topB.join('、')}作業` : ''}。`);
  lines.push(`${stageName}整體進度 ${prog.total}%。`);
  lines.push(`本週新增缺失 ${newIssues.length} 項、改善 ${fixed.length} 項，尚有 ${open.length} 項未改善${topLoc[0] ? `，以${topLoc[0][0]}最多（${topLoc[0][1]} 項）` : ''}。`);
  if (lowMats.length) lines.push(`${lowMats.map((m) => m.name).join('、')}庫存低於安全庫存，建議叫料。`);

  const next = [];
  if (topLoc.length) next.push(`優先改善 ${topLoc.slice(0, 3).map(([k, n]) => `${k}（${n} 項）`).join('、')} 的缺失`);
  const lowB = cfg.buildings.filter((b) => prog.perBuilding[b.id] < 100).sort((a, b) => prog.perBuilding[a.id] - prog.perBuilding[b.id])[0];
  if (lowB) next.push(`${lowB.name}進度 ${prog.perBuilding[lowB.id]}% 為各棟最低，留意人力安排`);
  lowMats.forEach((m) => next.push(`${m.name}叫料（目前約 ${m.sEnd} ${m.unit}）`));
  todoLines.forEach((t) => next.push(t));
  w.insp.filter((x) => x.result === 'pending' && x.due_date).forEach((x) => next.push(`${fmtShort(x.due_date)} 追蹤「${x.item}」結果`));

  const copyData = async () => {
    const text = [`以下是工地週報資料，請幫我整理成通順的週報摘要（繁體中文）：`, `期間：${start} ~ ${end}`, ...lines,
      `各工種人日：${tradeList.map(([k, v]) => `${k} ${v}`).join('、')}`,
      `各棟進度：${cfg.buildings.map((b) => `${b.name} ${prog.perBuilding[b.id]}%`).join('、')}`].join('\n');
    await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <div className="report-bar no-print">
        <Link className="btn" to={`/p/${pid}/daily`}>‹ 回日誌</Link>
        <button className="btn" onClick={() => nav(`/p/${pid}/weekly/${addDays(start, -7)}`)}>‹ 上一週</button>
        <button className="btn" disabled={addDays(start, 7) > today()} onClick={() => nav(`/p/${pid}/weekly/${addDays(start, 7)}`)}>下一週 ›</button>
        <button className="btn primary" onClick={() => window.print()}>列印／存成 PDF</button>
        <WordButton target={ref} filename={`施工週報_${start}.doc`} />
        <button className="btn" onClick={copyData}>{copied ? '已複製' : '複製本週資料'}</button>
      </div>
      <div className="report" ref={ref}>
        <ReportHead title="施工週報" right={<>{start.replace(/-/g, '/')} – {fmtShort(end)}<br />出工 {days} 天，雨天 {rainDays} 天</>} />

        <div className="summary"><div className="small bold" style={{ color: 'var(--navy)', marginBottom: 4 }}>本週摘要（自動產生）</div>{lines.join('')}</div>

        <div className="kpis r-kpis">
          <div className="kpi"><div className="tiny muted">本週人日</div><div className="v">{manDays}</div><div className="tiny muted">上週 {prevManDays}</div></div>
          <div className="kpi"><div className="tiny muted">整體進度</div><div className="v">{prog.total}%</div><div className="tiny muted">{stageName}</div></div>
          <div className="kpi"><div className="tiny muted">缺失 新增／改善</div><div className="v">{newIssues.length} ／ {fixed.length}</div></div>
          <div className="kpi red"><div className="tiny k">未改善缺失</div><div className="v">{open.length} 項</div></div>
        </div>

        <section>
          <h3>{no()}、人力（人日，依工種）</h3>
          {!tradeList.length && <div className="muted">本週沒有出工記錄</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr 44px', gap: '8px 10px', alignItems: 'center' }}>
            {tradeList.map(([k, v]) => [<span key={k + 'a'}>{k}</span>, <div key={k + 'b'} className="bar" style={{ width: `${(v / maxT) * 100}%` }} />, <b key={k + 'c'}>{v}</b>])}
          </div>
          {Object.keys(weekVb).length > 0 && <div style={{ marginTop: 10 }}><span className="bold">各廠商（人日）：</span>{Object.entries(weekVb).map(([k, v]) => `${k}（${v}）`).join('；')}</div>}
          {equipList.length > 0 && <div style={{ marginTop: 10 }}><span className="bold">機具（台日）：</span>{equipList.map(([k, v]) => `${k} ${v}`).join('、')}</div>}
        </section>

        <section>
          <h3>{no()}、各棟進度（{stageName}）</h3>
          <table className="t"><thead><tr>{cfg.buildings.map((b) => <th key={b.id}>{b.name}</th>)}</tr></thead>
            <tbody><tr>{cfg.buildings.map((b) => <td key={b.id}><b>{prog.perBuilding[b.id]}%</b></td>)}</tr></tbody></table>
        </section>

        <section>
          <h3>{no()}、物料（進場／使用／庫存）</h3>
          {!mats.length ? <div className="muted">本週沒有物料記錄。</div> : (
            <table className="t"><thead><tr><th>材料</th><th>本週進場</th><th>本週使用</th><th>目前庫存</th><th>備註</th></tr></thead>
              <tbody>{mats.map((m) => {
                return (
                  <tr key={m.id}><td>{m.name}</td><td>{fmtQty(m.inW, m)}</td><td>{m.used ? fmtQty(m.used, m) : '—'}</td>
                    <td><b style={m.low ? { color: 'var(--red)' } : null}>{m.sEnd !== null ? fmtQty(m.sEnd, m) : '—'}</b></td>
                    <td>{m.kind === 'concrete' ? Object.entries(m.specs).map(([k, v]) => `${k}磅 ${v}米`).join('、') : perDay(m)}</td></tr>
                );
              })}</tbody></table>
          )}
        </section>

        <section>
          <h3>{no()}、未改善缺失</h3>
          {!open.length ? <div className="muted">沒有未改善的缺失</div> : (
            <table className="t"><thead><tr><th style={{ width: 120 }}>位置</th><th>內容</th><th style={{ width: 80 }}>指派</th><th style={{ width: 90 }}>發現日</th></tr></thead>
              <tbody>{open.slice(0, 15).map((i) => <tr key={i.id}><td>{B[i.building_id]?.name} {i.floor}{i.unit ? `-${i.unit}` : ''}</td><td>{i.content}</td><td>{T[i.trade_id]?.name || '—'}</td><td>{fmtShort(i.log_date)}</td></tr>)}</tbody></table>
          )}
          {open.length > 15 && <div className="tiny muted" style={{ marginTop: 6 }}>…另有 {open.length - 15} 項，請見「缺失追蹤」</div>}
        </section>

        {w.insp.length > 0 && (
          <section>
            <h3>{no()}、查驗／試驗</h3>
            <table className="t"><thead><tr><th style={{ width: 80 }}>日期</th><th>項目</th><th style={{ width: 100 }}>位置</th><th>數值</th><th style={{ width: 70 }}>結果</th></tr></thead>
              <tbody>{w.insp.map((x) => <tr key={x.id}><td>{fmtShort(x.log_date)}</td><td>{x.kind === 'test' ? '試驗：' : '查驗：'}{x.item}</td><td>{x.building_id ? `${B[x.building_id]?.name || ''} ${x.floor || ''}` : '—'}</td><td>{x.value || '—'}</td><td style={{ color: x.result === 'pass' ? '#166534' : x.result === 'fail' ? 'var(--red)' : 'var(--yellow-ink)', fontWeight: 500 }}>{RESULT[x.result]}</td></tr>)}</tbody>
            </table>
          </section>
        )}

        {w.photos.length > 0 && (
          <section>
            <h3>{no()}、重點照片</h3>
            <div className="r-photos" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
              {w.photos.map((p) => { const e = w.entries.find((x) => x.id === p.entry_id); return (
                <figure key={p.id} style={{ margin: 0 }}><img src={p.url} alt="" style={{ height: 100 }} /><figcaption className="tiny muted">{e ? `${B[e.building_id]?.name} ${e.floor} ${e.content || ''}` : ''}</figcaption></figure>
              ); })}
            </div>
          </section>
        )}

        <section>
          <h3>{no()}、下週重點（系統建議，可在 Word 修改）</h3>
          {!next.length ? <div className="muted">無</div> : <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>{next.map((n) => <li key={n}>{n}</li>)}</ol>}
        </section>

        <div className="foot"><span>數字由本週日報自動彙整，摘要依規則自動產生</span><span>{cfg.project.name}</span></div>
      </div>
    </div>
  );
}
