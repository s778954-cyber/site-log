import { useEffect, useState } from 'react';
import { signedUrls, supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { uuid } from '../lib/offline';
import { currentPosition, searchPlace } from '../lib/weather';
import { today } from '../lib/dates';

// 公司名稱與 LOGO：會出現在日報、週報的頁首
export function CompanyCard({ canEdit, save }) {
  const { pid, cfg } = useProject();
  const p = cfg.project;
  const [logo, setLogo] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { if (p.logo_path) signedUrls([p.logo_path]).then((u) => setLogo(u[p.logo_path] || '')); else setLogo(''); }, [p.logo_path]);
  const upload = async (file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setErr('LOGO 檔案請小於 2 MB'); return; }
    setBusy(true); setErr('');
    const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
    const path = `${pid}/brand/logo-${uuid()}.${ext}`;
    const { error } = await supabase.storage.from('photos').upload(path, file, { contentType: file.type });
    if (error) { setErr(error.message); setBusy(false); return; }
    if (p.logo_path) await supabase.storage.from('photos').remove([p.logo_path]);
    await save({ logo_path: path });
    setBusy(false);
  };
  const removeLogo = async () => { if (!confirm('移除 LOGO？')) return; await supabase.storage.from('photos').remove([p.logo_path]); await save({ logo_path: null }); };
  return (
    <section className="card pad stack" style={{ gap: 12 }}>
      <div><div className="title" style={{ fontSize: 16 }}>公司名稱與 LOGO</div><div className="tiny muted" style={{ marginTop: 2 }}>會放在日報、週報的頁首，交給業主或主管比較正式</div></div>
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-end' }}>
        <div className="logo-box">{logo ? <img src={logo} alt="公司 LOGO" /> : <span className="tiny muted">還沒有 LOGO</span>}</div>
        <div className="stack grow" style={{ gap: 10, minWidth: 220 }}>
          <label className="label">公司名稱<input className="input" disabled={!canEdit} defaultValue={p.company_name || ''} placeholder="例如：○○營造股份有限公司" onBlur={(e) => e.target.value !== (p.company_name || '') && save({ company_name: e.target.value.trim() || null })} /></label>
          {canEdit && (
            <div className="row">
              <label className="btn sm" style={{ position: 'relative' }}>{busy ? '上傳中…' : logo ? '更換 LOGO' : '上傳 LOGO'}
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} style={{ position: 'absolute', inset: 0, opacity: 0 }} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              {logo && <button className="link small" onClick={removeLogo}>移除</button>}
              <span className="tiny muted">PNG 或 JPG，小於 2 MB</span>
            </div>
          )}
          {err && <div className="error">{err}</div>}
        </div>
      </div>
    </section>
  );
}

// 案場位置：用來自動帶入天氣
export function LocationCard({ canEdit, save }) {
  const { cfg } = useProject();
  const p = cfg.project;
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const search = async () => {
    if (!q.trim()) return;
    setBusy(true); setErr(''); setRes(null);
    try { const r = await searchPlace(q.trim()); setRes(r); if (!r.length) setErr('找不到這個地點，換個寫法試試，例如「林口」「桃園市」'); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const here = async () => {
    setBusy(true); setErr('');
    try { const c = await currentPosition(); await save({ ...c, place_name: '目前位置' }); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <section className="card pad stack" style={{ gap: 12 }}>
      <div><div className="title" style={{ fontSize: 16 }}>案場位置（天氣用）</div><div className="tiny muted" style={{ marginTop: 2 }}>設定後，每日日誌會自動帶入上午、下午的天氣</div></div>
      <div className="small">{p.lat != null ? <>目前設定：<b>{p.place_name || '已設定'}</b><span className="muted">（{p.lat.toFixed(3)}, {p.lon.toFixed(3)}）</span></> : <span className="muted">還沒設定</span>}</div>
      {canEdit && (
        <>
          <div className="row wrap">
            <input className="input sm grow" style={{ minWidth: 160 }} placeholder="輸入鄉鎮市區，例如：林口" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
            <button className="btn sm" disabled={busy || !q.trim()} onClick={search}>搜尋</button>
            <button className="btn sm" disabled={busy} onClick={here}>用我現在的位置</button>
          </div>
          {res?.length > 0 && (
            <div className="stack" style={{ gap: 6 }}>
              {res.map((r) => <button key={`${r.lat},${r.lon}`} className="insp-row click" style={{ textAlign: 'left' }} onClick={async () => { await save({ lat: r.lat, lon: r.lon, place_name: r.name }); setRes(null); setQ(''); }}>{r.name}</button>)}
            </div>
          )}
        </>
      )}
      {err && <div className="error">{err}</div>}
    </section>
  );
}

// 資料備份：整個案場下載成 Excel（每種資料一個工作表）
export function BackupCard() {
  const { pid, cfg } = useProject();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const run = async () => {
    setBusy(true); setErr('');
    try {
      const B = byId(cfg.buildings); const T = byId(cfg.trades); const M = byId(cfg.materials); const V = byId(cfg.vendors); const K = byId(cfg.tasks); const S = byId(cfg.stages);
      const all = async (table, order = 'log_date') => {
        const out = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase.from(table).select('*').eq('project_id', pid).order(order).range(from, from + 999);
          if (error) throw error;
          out.push(...(data || []));
          if (!data || data.length < 1000) break;
        }
        return out;
      };
      const [entries, logs, ins, uses, counts, progress, insp, photos] = await Promise.all([
        all('entries'), all('daily_logs'), all('material_ins'), all('material_uses'), all('stock_counts', 'count_date'), all('progress', 'updated_at'), all('inspections'), all('photos')
      ]);
      const ST = { open: '未處理', fixing: '改善中', done: '已改善' };
      const loc = (r) => `${B[r.building_id]?.name || ''} ${r.floor || ''}`.trim();
      const sheet = (header, rows) => [header.map((h) => ({ value: h, fontWeight: 'bold' })), ...rows.map((r) => r.map((v) => (v == null || v === '' ? null : v)))];
      const nPhotos = {}; photos.forEach((p) => { if (p.entry_id) nPhotos[p.entry_id] = (nPhotos[p.entry_id] || 0) + 1; });
      const sheets = [
        ['出工記錄', sheet(['日期', '棟別', '樓層', '工種', '廠商', '人數', '工作內容', '轉往', '照片數'], entries.filter((e) => e.kind === 'work').map((e) => [e.log_date, B[e.building_id]?.name || '', e.floor, T[e.trade_id]?.name || '', V[e.vendor_id]?.name || '', e.headcount ?? 0, e.content, e.moved_floor ? `${e.moved_period || ''} ${B[e.moved_building_id]?.name || ''} ${e.moved_floor}` : '', nPhotos[e.id] || 0]))],
        ['缺失', sheet(['發現日', '位置', '戶號', '內容', '指派工種', '廠商', '狀態', '完成時間', '照片數'], entries.filter((e) => e.kind === 'issue').map((e) => [e.log_date, loc(e), e.unit, e.content, T[e.trade_id]?.name || '', V[e.vendor_id]?.name || '', ST[e.issue_status] || '未處理', e.resolved_at ? e.resolved_at.slice(0, 10) : '', nPhotos[e.id] || 0]))],
        ['每日日誌', sheet(['日期', '上午天氣', '下午天氣', '出工人數', '各工種人數', '機具', '勞安', '重要事項', '明日待辦', '已鎖定'], logs.map((l) => [l.log_date, l.weather_am, l.weather_pm, Object.values(l.headcount || {}).reduce((a, b) => a + (Number(b) || 0), 0), Object.entries(l.headcount || {}).map(([k, v]) => `${k} ${v}`).join('、'), (l.equipment || []).map((x) => `${x.name}${x.spec ? ` ${x.spec}` : ''} ${x.count}${x.note ? `（${x.note}）` : ''}`).join('、'), Object.entries(l.safety || {}).filter(([, v]) => v).map(([k]) => k).join('、'), l.notes, l.todo, l.locked ? '是' : '否']))],
        ['材料進場', sheet(['日期', '材料', '數量', '單位', '規格', '廠商', '卸貨位置'], ins.map((r) => [r.log_date, M[r.material_id]?.name || '', Number(r.qty), M[r.material_id]?.unit || '', r.spec, V[r.vendor_id]?.name || '', r.location]))],
        ['材料使用', sheet(['日期', '材料', '數量', '單位', '位置', '備註'], uses.map((r) => [r.log_date, M[r.material_id]?.name || '', Number(r.qty), M[r.material_id]?.unit || '', loc(r), r.note]))],
        ['庫存盤點', sheet(['日期', '材料', '現場數量'], counts.map((r) => [r.count_date, M[r.material_id]?.name || '', Number(r.qty)]))],
        ['進度', sheet(['階段', '棟別', '樓層', '工作', '狀態', '更新時間'], progress.map((r) => [S[K[r.task_id]?.stage_id]?.name || '', B[r.building_id]?.name || '', r.floor, K[r.task_id]?.name || '', { todo: '還沒做', doing: '施工中', done: '完成' }[r.status], (r.updated_at || '').slice(0, 16).replace('T', ' ')]))],
        ['查驗試驗', sheet(['日期', '類別', '項目', '位置', '查驗單位', '結果', '數值', '預計出結果', '備註'], insp.map((r) => [r.log_date, r.kind === 'test' ? '試驗' : '查驗', r.item, loc(r), r.by_whom, { pass: '合格', fail: '待改善', pending: '待結果' }[r.result], r.value, r.due_date, r.note]))]
      ];
      const { default: writeExcelFile } = await import('write-excel-file/browser');
      await writeExcelFile(sheets.map(([n, d]) => ({ data: d, sheet: n, stickyRowsCount: 1, columns: d[0].map((h) => ({ width: Math.max(10, String(h.value).length * 2 + 4) })) })), { fontFamily: 'Microsoft JhengHei', fontSize: 11 }).toFile(`${cfg.project.name}_備份_${today()}.xlsx`);
    } catch (e) { setErr(`備份失敗：${e.message}`); }
    setBusy(false);
  };
  return (
    <section className="card pad row between wrap" style={{ gap: 12 }}>
      <div className="grow" style={{ minWidth: 240 }}>
        <div className="title" style={{ fontSize: 16 }}>資料備份</div>
        <div className="tiny muted" style={{ marginTop: 2 }}>把出工、缺失、日誌、材料、進度、查驗整包下載成 Excel，建議每週備份一次。照片不包含在 Excel 裡。</div>
        {err && <div className="error" style={{ marginTop: 8 }}>{err}</div>}
      </div>
      <button className="btn" disabled={busy} onClick={run}>{busy ? '整理中…' : '下載 Excel 備份'}</button>
    </section>
  );
}
