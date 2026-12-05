import { useEffect, useState } from 'react';
import { signedUrls, supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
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
  const [filter, setFilter] = useState('active');
  const [fb, setFb] = useState('');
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
    await supabase.from('entries').update({ trade_id: tid || null }).eq('id', i.id);
    setList(list.map((x) => (x.id === i.id ? { ...x, trade_id: tid || null } : x)));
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

  const shown = (list || []).filter((i) => (filter === 'all' || (filter === 'active' ? i.issue_status !== 'done' : i.issue_status === filter)) && (!fb || i.building_id === fb));
  const count = (s) => (list || []).filter((i) => i.issue_status === s).length;

  return (
    <DeskPage sub="缺失追蹤" title="缺失追蹤" actions={<>
      <select aria-label="篩選棟別" className="select sm" style={{ width: 120 }} value={fb} onChange={(e) => setFb(e.target.value)}><option value="">全部棟別</option>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
    </>}>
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
                    <div className="loc-cell"><small>{B[i.building_id]?.name}</small>{i.floor}<small style={{ marginLeft: 8 }}>{fmtShort(i.log_date)} 發現</small></div>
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
                      <select aria-label="指派工種" className="select sm grow" value={i.trade_id || ''} onChange={(e) => setTrade(i, e.target.value)}><option value="">未指派</option>{cfg.trades.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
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
                    <td><b>{B[i.building_id]?.name} {i.floor}</b></td>
                    <td>{i.content}</td>
                    <td><select className="select sm" disabled={!canEdit} style={{ width: 110 }} value={i.trade_id || ''} onChange={(e) => setTrade(i, e.target.value)}><option value="">未指派</option>{cfg.trades.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></td>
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
      <div className="tiny muted">上傳改善後照片不會自動改狀態，確認改好後請手動把狀態改成「已改善」。</div>
    </DeskPage>
  );
}
