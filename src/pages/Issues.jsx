import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Modal from '../components/Modal';
import ImportIssues from '../components/ImportIssues';
import { vendorsOfTrade } from '../components/VendorPicker';
import { signedUrls, supabase } from '../lib/supabase';
import { byId, issueLoc, issueSearchText, useProject } from '../lib/data';
import { fmtShort, today } from '../lib/dates';
import { compressPhoto } from '../lib/photo';
import { uuid } from '../lib/offline';
import { DeskPage, useIsMobile } from '../components/Shell';

const STATUS = { open: ['未處理', 'red'], fixing: ['改善中', 'amber'], done: ['已改善', 'green'] };

export default function Issues() {
  const { pid, cfg } = useProject();
  const B = byId(cfg.buildings);
  const [list, setList] = useState(null);
  const [photos, setPhotos] = useState({});
  // 篩選條件放在網址上，重新整理或從列印頁回來都還在
  const [sp, setSp] = useSearchParams();
  const filter = sp.get('s') || 'active';
  const fb = sp.get('b') || '';
  const ft = sp.get('t') || '';
  const fv = sp.get('v') || '';
  const from = sp.get('from') || '';
  const to = sp.get('to') || '';
  const q = sp.get('q') || '';
  const setQ = (patch) => { const n = new URLSearchParams(sp); Object.entries(patch).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); setSp(n, { replace: true }); };
  const setFilter = (v) => setQ({ s: v === 'active' ? '' : v });
  const [printOpen, setPrintOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const nav = useNavigate();
  const T = byId(cfg.trades); const V = byId(cfg.vendors);
  const [err, setErr] = useState('');
  const [uploading, setUploading] = useState('');
  const [note, setNote] = useState('');
  const mobile = useIsMobile();
  const canEdit = cfg.role !== 'viewer';

  const load = async () => {
    const { data, error } = await supabase.from('entries').select('*').eq('project_id', pid).eq('kind', 'issue').order('log_date', { ascending: false });
    if (error) { setErr(error.message); return; }
    setList(data || []);
    const ids = (data || []).map((d) => d.id);
    if (!ids.length) return;
    const { data: ph } = await supabase.from('photos').select('*').in('entry_id', ids);
    const urls = await signedUrls((ph || []).map((p) => p.path));
    const map = {};
    (ph || []).forEach((p) => { (map[p.entry_id] = map[p.entry_id] || []).push({ ...p, url: urls[p.path] }); });
    setPhotos(map);
  };
  useEffect(() => { load(); }, [pid]);

  const setStatus = async (i, s) => {
    const patch = { issue_status: s, resolved_at: s === 'done' ? new Date().toISOString() : null };
    const { error } = await supabase.from('entries').update(patch).eq('id', i.id);
    if (error) setErr(error.message); else setList(list.map((x) => (x.id === i.id ? { ...x, ...patch } : x)));
  };
  const setTrade = async (i, tid) => {
    // 換工種時，只有一家廠商就自動帶入，否則清空廠商
    const vs = vendorsOfTrade(cfg, tid);
    const patch = { trade_id: tid || null, vendor_id: vs.length === 1 ? vs[0].id : null };
    await supabase.from('entries').update(patch).eq('id', i.id);
    setList(list.map((x) => (x.id === i.id ? { ...x, ...patch } : x)));
  };
  const setVendor = async (i, vid) => {
    await supabase.from('entries').update({ vendor_id: vid || null }).eq('id', i.id);
    setList(list.map((x) => (x.id === i.id ? { ...x, vendor_id: vid || null } : x)));
  };
  // 指派：工種＋廠商（工種有廠商才顯示第二個選單）
  const assign = (i, wide) => {
    const vs = vendorsOfTrade(cfg, i.trade_id);
    return (
      <div className={wide ? 'row' : 'stack'} style={{ gap: 6 }}>
        <select aria-label="指派工種" className={`select sm ${wide ? 'grow' : ''}`} disabled={!canEdit} style={wide ? null : { width: 120 }} value={i.trade_id || ''} onChange={(e) => setTrade(i, e.target.value)}><option value="">未指派</option>{cfg.trades.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        {vs.length > 0 && <select aria-label="指派廠商" className={`select sm ${wide ? 'grow' : ''}`} disabled={!canEdit} style={wide ? null : { width: 120 }} value={i.vendor_id || ''} onChange={(e) => setVendor(i, e.target.value)}><option value="">未指定廠商</option>{vs.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>}
      </div>
    );
  };
  const addAfter = async (i, file) => {
    if (!file) return;
    setUploading(i.id); setErr(''); setNote('');
    try {
      const blob = await compressPhoto(file, `${B[i.building_id]?.name || ''} ${i.floor} 改善後`);
      const id = uuid(); const d = today(); const path = `${pid}/${d}/${id}.jpg`;
      const up = await supabase.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      const ins = await supabase.from('photos').insert({ id, project_id: pid, entry_id: i.id, path, log_date: d, is_after: true, in_report: false });
      if (ins.error) throw ins.error;
      setNote('已上傳改善後照片。確認改好了，再把狀態改成「已改善」');
      load();
    } catch (e) { setErr(e.message); }
    setUploading('');
  };

  // 先套用工種、棟別、日期、關鍵字，再依狀態分頁
  const kw = q.trim().toLowerCase();
  const base = (list || []).filter((i) =>
    (!fb || i.building_id === fb) &&
    (!ft || (ft === 'none' ? !i.trade_id : i.trade_id === ft)) &&
    (!fv || (fv === 'none' ? !i.vendor_id : i.vendor_id === fv)) &&
    (!from || i.log_date >= from) && (!to || i.log_date <= to) &&
    (!kw || issueSearchText(i, B, T, V).includes(kw.replace(/\s/g, '')) || issueSearchText(i, B, T, V).includes(kw)));
  const shown = base.filter((i) => filter === 'all' || (filter === 'active' ? i.issue_status !== 'done' : i.issue_status === filter));
  const count = (st) => base.filter((i) => (i.issue_status || 'open') === st).length;
  const filtered = !!(fb || ft || fv || from || to || kw);

  return (
    <DeskPage sub="缺失追蹤" title="缺失追蹤" actions={<button className="btn sm primary" disabled={!list?.length} onClick={() => setPrintOpen(true)}>列印缺失單</button>}>
      {mobile && (
        <button className="btn sm" style={{ alignSelf: 'flex-start' }} aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>
          篩選{[ft, fv, fb, from || to, kw].filter(Boolean).length ? `（${[ft, fv, fb, from || to, kw].filter(Boolean).length} 個條件）` : ''} {showFilters ? '▴' : '▾'}
        </button>
      )}
      {(!mobile || showFilters) && <div className="card pad issue-filters">
        <label className="label">工種
          <select className="select sm" value={ft} onChange={(e) => setQ({ t: e.target.value, v: '' })}>
            <option value="">全部工種</option>{cfg.trades.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="none">未指派</option>
          </select>
        </label>
        {ft && ft !== 'none' && vendorsOfTrade(cfg, ft).length > 0 && (
          <label className="label">廠商
            <select className="select sm" value={fv} onChange={(e) => setQ({ v: e.target.value })}>
              <option value="">全部廠商</option>{vendorsOfTrade(cfg, ft).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}<option value="none">未指定廠商</option>
            </select>
          </label>
        )}
        <label className="label">棟別
          <select className="select sm" value={fb} onChange={(e) => setQ({ b: e.target.value })}><option value="">全部棟別</option>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        </label>
        <div className="label">發現日期
          <div className="row" style={{ gap: 6 }}>
            <input aria-label="開始日期" className="input sm" type="date" value={from} max={to || today()} onChange={(e) => setQ({ from: e.target.value })} />
            <span className="muted">～</span>
            <input aria-label="結束日期" className="input sm" type="date" value={to} min={from || undefined} max={today()} onChange={(e) => setQ({ to: e.target.value })} />
          </div>
        </div>
        <label className="label grow">搜尋
          <input className="input sm" type="search" placeholder="戶號、內容，例如 C3-1、油漆" value={q} onChange={(e) => setQ({ q: e.target.value })} />
        </label>
        {filtered && <button className="link small" style={{ alignSelf: 'flex-end', paddingBottom: 10 }} onClick={() => setQ({ t: '', v: '', b: '', from: '', to: '', q: '' })}>清除篩選</button>}
      </div>}
      {err && <div className="error">{err}</div>}
      {note && <div className="banner" role="status">{note}</div>}
      <div className="kpis">
        <div className="kpi red"><div className="small k">未處理</div><div className="v">{count('open')}</div></div>
        <div className="kpi"><div className="small muted">改善中</div><div className="v">{count('fixing')}</div></div>
        <div className="kpi"><div className="small muted">已改善</div><div className="v">{count('done')}</div></div>
      </div>
      <div className="seg" style={{ maxWidth: 420 }} role="tablist" aria-label="篩選缺失">
        {[['active', '未完成', count('open') + count('fixing')], ['done', '已改善', count('done')], ['all', '全部', (list || []).length]].map(([k, l, n]) => (
          <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l} <span className="num" style={{ marginLeft: 4 }}>{n}</span></button>
        ))}
      </div>
      {filter === 'active' && <div className="tiny muted" style={{ marginTop: -8 }}>未完成＝未處理＋改善中，每筆的狀態看{mobile ? '右上角' : '最右邊那一欄'}</div>}
      {list === null ? <div className="spinner">讀取中…</div> : mobile ? (
        <div className="stack" style={{ gap: 10 }}>
          {shown.map((i) => {
            const ph = photos[i.id] || [];
            const before = ph.filter((p) => !p.is_after); const after = ph.filter((p) => p.is_after);
            const st = i.issue_status || 'open';
            return (
              <div key={i.id} className="card pad stack" style={{ gap: 10 }}>
                <div className="row between" style={{ alignItems: 'flex-start' }}>
                  <div className="grow">
                    <div className="loc-cell"><small>{B[i.building_id]?.name}</small>{i.floor}{i.unit ? `-${i.unit}` : ''}<small style={{ marginLeft: 8 }}>{fmtShort(i.log_date)} 發現</small></div>
                    <div className="bold" style={{ marginTop: 2 }}>{i.content}</div>
                  </div>
                  <span className={`tag ${STATUS[st][1]}`}>{STATUS[st][0]}</span>
                </div>
                {(before.length > 0 || after.length > 0) && (
                  <div className="hscroll">
                    {before.map((p) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer"><img className="thumb sm" src={p.url} alt="改善前" /></a>)}
                    {after.length > 0 && <span className="muted">→</span>}
                    {after.map((p) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer"><img className="thumb sm" src={p.url} alt="改善後" style={{ outline: '2px solid var(--green)' }} /></a>)}
                  </div>
                )}
                {canEdit && (
                  <>
                    <div className="row">
                      <div className="grow">{assign(i, true)}</div>
                      <label className="btn sm dashed" style={{ position: 'relative', opacity: uploading === i.id ? 0.6 : 1 }}>{uploading === i.id ? '上傳中…' : '拍改善後照片'}
                        <input type="file" accept="image/*" disabled={uploading === i.id} style={{ position: 'absolute', inset: 0, opacity: 0 }} onChange={(e) => { addAfter(i, e.target.files?.[0]); e.target.value = ''; }} />
                      </label>
                    </div>
                    <div className="seg" role="group" aria-label="狀態">
                      {Object.entries(STATUS).map(([k, [l]]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setStatus(i, k)}>{l}</button>)}
                    </div>
                  </>
                )}
              </div>
            );
          })}
          {!shown.length && <div className="empty">沒有符合的缺失</div>}
        </div>
      ) : (
        <div className="card table-wrap">
          <table className="t" style={{ minWidth: 820 }}>
            <thead><tr><th>發現日</th><th>位置</th><th>內容</th><th>指派</th><th>改善前／後</th><th>狀態</th></tr></thead>
            <tbody>
              {shown.map((i) => {
                const ph = photos[i.id] || [];
                const before = ph.filter((p) => !p.is_after); const after = ph.filter((p) => p.is_after);
                return (
                  <tr key={i.id}>
                    <td className="muted">{fmtShort(i.log_date)}</td>
                    <td><b>{issueLoc(i, B)}</b></td>
                    <td>{i.content}</td>
                    <td>{assign(i, false)}</td>
                    <td>
                      <div className="row">
                        {before.slice(0, 2).map((p) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt="改善前" style={{ width: 48, height: 36, objectFit: 'cover', borderRadius: 4 }} /></a>)}
                        <span className="muted">→</span>
                        {after.slice(0, 2).map((p) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt="改善後" style={{ width: 48, height: 36, objectFit: 'cover', borderRadius: 4, outline: '2px solid var(--green)' }} /></a>)}
                        {canEdit && <label className="btn sm dashed" style={{ position: 'relative', opacity: uploading === i.id ? 0.6 : 1 }}>{uploading === i.id ? '上傳中…' : '改善後照片'}
                          <input type="file" accept="image/*" disabled={uploading === i.id} style={{ position: 'absolute', inset: 0, opacity: 0 }} onChange={(e) => { addAfter(i, e.target.files?.[0]); e.target.value = ''; }} />
                        </label>}
                      </div>
                    </td>
                    <td>
                      <select className="select sm" disabled={!canEdit} style={{ width: 100 }} value={i.issue_status || 'open'} onChange={(e) => setStatus(i, e.target.value)}>
                        {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                      {i.resolved_at && <div className="tiny muted">{fmtShort(i.resolved_at.slice(0, 10))} 完成</div>}
                    </td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={6} className="empty">沒有符合的缺失</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <div className="row between wrap" style={{ gap: 8 }}>
        <div className="tiny muted">上傳改善後照片不會自動改狀態，確認改好後請手動把狀態改成「已改善」。</div>
        {canEdit && <button className="link tiny muted" style={{ padding: 0 }} onClick={() => setImportOpen(true)}>從 Excel 匯入缺失</button>}
      </div>
      {printOpen && <PrintDialog shown={shown} all={list || []} filtered={filtered || filter !== 'all'} summary={[ft && (ft === 'none' ? '未指派' : T[ft]?.name), fv && (fv === 'none' ? '未指定廠商' : V[fv]?.name), fb && B[fb]?.name, (from || to) && `${from ? fmtShort(from) : '最早'}～${to ? fmtShort(to) : '今天'}`, kw && `含「${q.trim()}」`, { active: '未完成', done: '已改善', all: '' }[filter]].filter(Boolean).join('，')}
        onClose={() => setPrintOpen(false)} onGo={(opt) => {
          const n = new URLSearchParams(opt.scope === 'current' ? sp : {});
          if (opt.scope === 'current' && !n.get('s')) n.set('s', 'active');
          if (opt.scope === 'all') n.set('s', 'all');
          n.set('split', opt.split); n.set('photos', opt.photos ? '1' : '0');
          nav(`/p/${pid}/issues/print?${n.toString()}`);
        }} />}
      {importOpen && <ImportIssues onClose={() => setImportOpen(false)} onDone={(n) => { setImportOpen(false); setNote(`已匯入 ${n} 筆缺失`); setQ({ s: '' }); load(); }} />}
    </DeskPage>
  );
}

// 列印選項：目前畫面或全部、是否依工種分頁、是否附照片
function PrintDialog({ shown, all, filtered, summary, onClose, onGo }) {
  const [scope, setScope] = useState('current');
  const [split, setSplit] = useState('trade');
  const [photos, setPhotos] = useState(false);
  return (
    <Modal title="列印缺失單" onClose={onClose} width={480} footer={<>
      <button className="btn" onClick={onClose}>取消</button>
      <button className="btn primary" onClick={() => onGo({ scope, split, photos })}>預覽列印</button>
    </>}>
      <div className="stack" style={{ gap: 8 }}>
        <div className="label">列印範圍</div>
        <label className={`choice ${scope === 'current' ? 'on' : ''}`}><input type="radio" name="scope" checked={scope === 'current'} onChange={() => setScope('current')} /><span><b>目前畫面</b>　{shown.length} 筆<span className="tiny muted" style={{ display: 'block' }}>{filtered && summary ? summary : '目前沒有篩選條件'}</span></span></label>
        <label className={`choice ${scope === 'all' ? 'on' : ''}`}><input type="radio" name="scope" checked={scope === 'all'} onChange={() => setScope('all')} /><span><b>全部缺失</b>　{all.length} 筆<span className="tiny muted" style={{ display: 'block' }}>不管篩選條件，包含已改善的</span></span></label>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <div className="label">怎麼分張</div>
        <div className="seg">
          {[['trade', '每個工種一張'], ['vendor', '每家廠商一張'], ['none', '全部印在一起']].map(([k, l]) => <button key={k} className={split === k ? 'on' : ''} onClick={() => setSplit(k)}>{l}</button>)}
        </div>
        <div className="tiny muted">{{ trade: '給工種負責人：同一個工種的廠商印在同一張，表上有「廠商」欄', vendor: '給廠商：一家公司一張，沒指定廠商的會照工種另外印一張', none: '全部缺失印成一張清單，表上有工種和廠商欄' }[split]}</div>
      </div>
      <label className="cb" style={{ display: 'flex', gap: 10, alignItems: 'center' }}><input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} style={{ width: 18, height: 18 }} />附上缺失照片（張數會變多）</label>
    </Modal>
  );
}
