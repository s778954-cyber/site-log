import { useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { fmtShort, today } from '../lib/dates';
import { uuid } from '../lib/offline';
import { buildingKey, parseIssueWorkbook } from '../lib/importIssues';
import Modal from './Modal';
import { vendorsOfTrade } from './VendorPicker';

// 從 Excel 缺失單匯入：每個工作表＝一個工種，戶別「C3-1」拆成 C 棟、3F、1 號
export default function ImportIssues({ onClose, onDone }) {
  const { pid, cfg, reload } = useProject();
  const B = byId(cfg.buildings);
  const [parsed, setParsed] = useState(null);
  const [fileName, setFileName] = useState('');
  const [map, setMap] = useState({});          // 工作表名稱 → { t: 工種 id／'new'／'skip', v: 廠商 id／''／'new' }
  const [dateMode, setDateMode] = useState('sheet');
  const [fixedDate, setFixedDate] = useState(today());
  const [existing, setExisting] = useState([]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');

  const byLetter = useMemo(() => Object.fromEntries(cfg.buildings.map((b) => [buildingKey(b.name), b])), [cfg.buildings]);
  const tradeByName = useMemo(() => Object.fromEntries(cfg.trades.map((t) => [t.name.replace(/\s/g, ''), t])), [cfg.trades]);
  const vendorByName = useMemo(() => Object.fromEntries(cfg.vendors.filter((v) => v.trade_id).map((v) => [v.name.replace(/\s/g, ''), v])), [cfg.vendors]);

  const read = async (file) => {
    if (!file) return;
    setErr(''); setParsed(null); setFileName(file.name);
    try {
      const { default: readXlsx } = await import('read-excel-file/browser');
      const sheets = await readXlsx(file);
      const res = parseIssueWorkbook(sheets);
      if (!res.items.length) { setErr('這個檔案裡找不到缺失。檔案的表頭要有「戶別」和「缺失說明」兩欄。'); return; }
      const m = {};
      [...new Set(res.items.map((i) => i.sheet))].forEach((sh) => {
        const k = sh.replace(/\s/g, '');
        // 工作表名稱是工種 → 對到工種；是廠商名稱 → 對到那家廠商和它的工種；都不是 → 新增工種
        if (tradeByName[k]) m[sh] = { t: tradeByName[k].id, v: '' };
        else if (vendorByName[k]) m[sh] = { t: vendorByName[k].trade_id, v: vendorByName[k].id };
        else m[sh] = { t: 'new', v: '' };
      });
      setMap(m); setParsed(res);
      const { data } = await supabase.from('entries').select('building_id,floor,unit,content').eq('project_id', pid).eq('kind', 'issue');
      setExisting(data || []);
    } catch (e) { setErr(`讀不到這個檔案：${e.message}`); }
  };

  // 每筆的處理結果：可以匯入／重複／棟別對不到
  const rows = useMemo(() => {
    if (!parsed) return [];
    const ex = new Set(existing.map((e) => `${e.building_id}|${e.floor}|${e.unit || ''}|${(e.content || '').trim()}`));
    return parsed.items.map((i) => {
      const b = byLetter[i.letter];
      if (!b) return { ...i, state: 'nob' };
      if (ex.has(`${b.id}|${i.floor}|${i.unit}|${i.content}`)) return { ...i, b, state: 'dup' };
      return { ...i, b, state: 'ok', outFloor: !buildingFloors(b).includes(i.floor) };
    });
  }, [parsed, existing, byLetter]);
  const sheets = parsed ? [...new Set(parsed.items.map((i) => i.sheet))] : [];
  const ok = rows.filter((r) => r.state === 'ok' && map[r.sheet]?.t !== 'skip');
  const nob = rows.filter((r) => r.state === 'nob');
  const dup = rows.filter((r) => r.state === 'dup');
  const outFloor = ok.filter((r) => r.outFloor);
  const missingLetters = [...new Set(nob.map((r) => r.letter))];

  const run = async () => {
    setBusy(true); setErr('');
    try {
      // 先建新的工種，再建新的廠商
      const tIds = {}; const vIds = {};
      sheets.forEach((sh) => { tIds[sh] = map[sh].t; vIds[sh] = map[sh].v; });
      const used = sheets.filter((sh) => ok.some((r) => r.sheet === sh));
      const newT = used.filter((sh) => map[sh].t === 'new');
      if (newT.length) {
        const { data, error } = await supabase.from('trades').insert(newT.map((n, i) => ({ project_id: pid, name: n, sort: cfg.trades.length + i }))).select();
        if (error) throw error;
        newT.forEach((sh) => { tIds[sh] = (data || []).find((t) => t.name === sh)?.id || null; });
      }
      const newV = used.filter((sh) => map[sh].v === 'new' && tIds[sh]);
      if (newV.length) {
        const { data, error } = await supabase.from('vendors').insert(newV.map((n, i) => ({ project_id: pid, name: n, trade_id: tIds[n], sort: cfg.vendors.length + i }))).select();
        if (error) throw error;
        newV.forEach((sh) => { vIds[sh] = (data || []).find((v) => v.name === sh)?.id || ''; });
      }
      const now = Date.now();
      const out = ok.map((r, i) => ({
        id: uuid(), project_id: pid, kind: 'issue', log_date: dateMode === 'fixed' ? fixedDate : (r.date || fixedDate),
        building_id: r.b.id, floor: r.floor, unit: r.unit, trade_id: tIds[r.sheet] && tIds[r.sheet] !== 'new' ? tIds[r.sheet] : null, vendor_id: vIds[r.sheet] && vIds[r.sheet] !== 'new' ? vIds[r.sheet] : null, content: r.content,
        issue_status: 'open', created_at: new Date(now + i).toISOString()
      }));
      for (let i = 0; i < out.length; i += 200) {
        const { error } = await supabase.from('entries').insert(out.slice(i, i + 200));
        if (error) throw error;
      }
      await reload();
      onDone(out.length);
    } catch (e) { setErr(`匯入失敗：${e.message}`); setBusy(false); }
  };

  return (
    <Modal title="從 Excel 匯入缺失" width={720} onClose={onClose} footer={parsed && <>
      <button className="btn" onClick={onClose}>取消</button>
      <button className="btn primary" disabled={!ok.length || busy} onClick={run}>{busy ? '匯入中…' : `匯入 ${ok.length} 筆`}</button>
    </>}>
      <div className="small muted">格式：一個工作表一個工種，表頭有「戶別」「缺失說明」，戶別寫成「C3-1」（C 棟 3 樓 1 號）。匯入後都是「未處理」，照片要另外補拍。</div>
      <label className="btn" style={{ position: 'relative', alignSelf: 'flex-start' }}>{fileName ? `重新選擇（目前：${fileName}）` : '選擇 Excel 檔'}
        <input type="file" accept=".xlsx" style={{ position: 'absolute', inset: 0, opacity: 0 }} onChange={(e) => { read(e.target.files?.[0]); e.target.value = ''; }} />
      </label>

      {parsed && (
        <>
          <div className="kpis">
            <div className="kpi"><div className="small muted">讀到</div><div className="v">{parsed.items.length}<span className="small"> 筆</span></div></div>
            <div className="kpi"><div className="small muted">會匯入</div><div className="v">{ok.length}<span className="small"> 筆</span></div></div>
            <div className="kpi"><div className="small muted">已經有了</div><div className="v">{dup.length}<span className="small"> 筆</span></div></div>
            {nob.length > 0 && <div className="kpi red"><div className="small k">對不到棟別</div><div className="v">{nob.length}<span className="small"> 筆</span></div></div>}
          </div>

          {missingLetters.length > 0 && <div className="error small">系統裡沒有「{missingLetters.join('、')}」棟，這 {nob.length} 筆會略過。要匯入的話，先到案場設定新增「{missingLetters.map((l) => `${l}棟`).join('、')}」，再重新選檔案。</div>}
          {dup.length > 0 && <div className="small muted">已經在系統裡的 {dup.length} 筆（同一戶、同樣內容）不會重複匯入。</div>}
          {outFloor.length > 0 && <div className="banner small">有 {outFloor.length} 筆的樓層超過案場設定的樓層（例如 {outFloor[0].raw}），還是會匯入，但進度表不會出現這些樓層。必要時到案場設定調整樓層數。</div>}

          <div className="stack" style={{ gap: 6 }}>
            <div className="label">每個工作表要對到哪個工種、哪家廠商</div>
            <div className="tiny muted">工作表名稱是公司名的（例如正新），工種選它實際做的（例如矽利康），廠商選「新增廠商」。</div>
            <div className="import-map">
              {sheets.map((sh) => {
                const n = rows.filter((r) => r.sheet === sh && r.state === 'ok').length;
                return (
                  <div key={sh} className="row between" style={{ gap: 10 }}>
                    <span className="grow"><b>{sh}</b><span className="small muted">　{n} 筆</span></span>
                    <span className="row" style={{ gap: 6 }}>
                      <select aria-label={`${sh}的工種`} className="select sm" style={{ width: 160 }} value={map[sh].t} onChange={(e) => setMap({ ...map, [sh]: { t: e.target.value, v: '' } })}>
                        <option value="new">新增工種「{sh}」</option>
                        {cfg.trades.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                        <option value="skip">不匯入</option>
                      </select>
                      {map[sh].t !== 'skip' && (
                        <select aria-label={`${sh}的廠商`} className="select sm" style={{ width: 160 }} value={map[sh].v} onChange={(e) => setMap({ ...map, [sh]: { ...map[sh], v: e.target.value } })}>
                          <option value="">不指定廠商</option>
                          {map[sh].t !== 'new' && vendorsOfTrade(cfg, map[sh].t).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                          {map[sh].t !== 'new' && <option value="new">新增廠商「{sh}」</option>}
                        </select>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="stack" style={{ gap: 6 }}>
            <div className="label">發現日期</div>
            <label className="cb" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="radio" checked={dateMode === 'sheet'} onChange={() => setDateMode('sheet')} />用表上寫的日期，沒寫的用 <input className="input sm" type="date" style={{ width: 150 }} value={fixedDate} max={today()} onChange={(e) => setFixedDate(e.target.value)} /></label>
            <label className="cb" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="radio" checked={dateMode === 'fixed'} onChange={() => setDateMode('fixed')} />全部都用 {fmtShort(fixedDate)}</label>
          </div>

          <details>
            <summary className="small" style={{ cursor: 'pointer' }}>看要匯入的內容（{ok.length} 筆）</summary>
            <div className="table-wrap" style={{ maxHeight: 260, overflowY: 'auto', marginTop: 8 }}>
              <table className="t"><thead><tr><th>工作表</th><th>戶別</th><th>系統位置</th><th>缺失說明</th></tr></thead>
                <tbody>{ok.map((r, i) => <tr key={i}><td>{r.sheet}</td><td>{r.raw}</td><td style={{ whiteSpace: 'nowrap' }}>{B[r.b.id]?.name} {r.floor}-{r.unit}</td><td>{r.content}</td></tr>)}</tbody>
              </table>
            </div>
          </details>
        </>
      )}
      {err && <div className="error">{err}</div>}
    </Modal>
  );
}
