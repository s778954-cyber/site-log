import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { signedUrls, supabase } from '../lib/supabase';
import { byId, pushRecent, recentContents, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { fmtShort, today } from '../lib/dates';
import { compressPhoto } from '../lib/photo';
import { saveOffline, uuid } from '../lib/offline';
import { BackButton, MobileShell } from '../components/Shell';
import SelectWithAdd from '../components/SelectWithAdd';
import { usePosition } from './Patrol';

export default function RecordForm() {
  const { pid, cfg, reload } = useProject();
  const { id } = useParams();
  const [search] = useSearchParams();
  const forDate = /^\d{4}-\d{2}-\d{2}$/.test(search.get('date') || '') ? search.get('date') : today();
  const nav = useNavigate();
  const [pos] = usePosition(pid, cfg.buildings);
  const B = byId(cfg.buildings);

  const [loaded, setLoaded] = useState(!id);
  const [orig, setOrig] = useState(null);
  const [kind, setKind] = useState('work');
  const [b, setB] = useState(pos.b);
  const [f, setF] = useState(pos.f);
  const [trade, setTrade] = useState(() => localStorage.getItem(`last-trade:${pid}`) || '');
  const [count, setCount] = useState(1);
  const [content, setContent] = useState('');
  const [moveOn, setMoveOn] = useState(false);
  const [mPeriod, setMPeriod] = useState('下午');
  const [mB, setMB] = useState(pos.b);
  const [mF, setMF] = useState('');
  const [files, setFiles] = useState([]);
  const [oldPhotos, setOldPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [editLoc, setEditLoc] = useState(false);

  useEffect(() => {
    if (!id) return;
    (async () => {
      const { data, error } = await supabase.from('entries').select('*').eq('id', id).single();
      if (error) { setErr('需要網路才能修改已上傳的記錄'); setLoaded(true); return; }
      setOrig(data); setKind(data.kind); setB(data.building_id); setF(data.floor); setTrade(data.trade_id || '');
      setCount(data.headcount || 1); setContent(data.content || '');
      if (data.moved_floor) { setMoveOn(true); setMPeriod(data.moved_period || '下午'); setMB(data.moved_building_id || data.building_id); setMF(data.moved_floor); }
      const { data: ph } = await supabase.from('photos').select('*').eq('entry_id', id);
      const urls = await signedUrls((ph || []).map((p) => p.path));
      setOldPhotos((ph || []).map((p) => ({ ...p, url: urls[p.path] })));
      setLoaded(true);
    })();
  }, [id]);

  const floors = buildingFloors(B[b]);
  const mFloors = buildingFloors(B[mB]);
  const recent = recentContents(pid);
  const recentTrades = (() => { try { return JSON.parse(localStorage.getItem(`recent-trades:${pid}`)) || []; } catch { return []; } })()
    .map((tid) => cfg.trades.find((t) => t.id === tid)).filter(Boolean).slice(0, 4);

  const addFiles = (list) => {
    const arr = Array.from(list || []).map((file) => ({ file, url: URL.createObjectURL(file) }));
    setFiles((x) => [...x, ...arr]);
  };

  const save = async () => {
    if (kind === 'work' && !trade) { setErr('請選擇工種'); return; }
    if (kind === 'issue' && !content.trim()) { setErr('請寫下缺失內容'); return; }
    setBusy(true); setErr('');
    try {
      const rowId = orig?.id || uuid();
      const logDate = orig?.log_date || forDate;
      const row = {
        id: rowId, project_id: pid, log_date: logDate, kind,
        building_id: b, floor: f, trade_id: trade || null,
        headcount: kind === 'work' ? count : null,
        content: content.trim(),
        moved_period: kind === 'work' && moveOn && mF ? mPeriod : null,
        moved_building_id: kind === 'work' && moveOn && mF ? mB : null,
        moved_floor: kind === 'work' && moveOn && mF ? mF : null,
        issue_status: kind === 'issue' ? (orig?.issue_status || 'open') : null,
        created_at: orig?.created_at || new Date().toISOString()
      };
      const label = `${B[b]?.name || ''} ${f}`;
      const photos = [];
      for (const { file } of files) {
        const blob = await compressPhoto(file, label);
        const pidPhoto = uuid();
        const path = `${pid}/${logDate}/${pidPhoto}.jpg`;
        photos.push({ id: pidPhoto, path, blob, row: { id: pidPhoto, project_id: pid, entry_id: rowId, path, log_date: logDate } });
      }
      if (kind === 'work' && trade) {
        localStorage.setItem(`last-trade:${pid}`, trade);
        const rt = [trade, ...((() => { try { return JSON.parse(localStorage.getItem(`recent-trades:${pid}`)) || []; } catch { return []; } })().filter((x) => x !== trade))].slice(0, 6);
        localStorage.setItem(`recent-trades:${pid}`, JSON.stringify(rt));
      }
      if (kind === 'work') pushRecent(pid, content.trim());
      await saveOffline('entries', row, photos);
      nav(-1);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const remove = async () => {
    if (!orig || !confirm('確定刪除這筆記錄？照片也會一起刪除，無法復原。')) return;
    setBusy(true);
    await supabase.storage.from('photos').remove(oldPhotos.map((p) => p.path));
    const { error } = await supabase.from('entries').delete().eq('id', orig.id);
    if (error) { setErr(error.message); setBusy(false); return; }
    nav(-1);
  };

  const removeOldPhoto = async (p) => {
    if (!confirm('刪除這張照片？')) return;
    await supabase.storage.from('photos').remove([p.path]);
    await supabase.from('photos').delete().eq('id', p.id);
    setOldPhotos((x) => x.filter((y) => y.id !== p.id));
  };

  if (!loaded) return <div className="spinner">讀取中…</div>;

  return (
    <MobileShell
      title={id ? '修改記錄' : '新增記錄'}
      sub={!id && forDate !== today() ? `補登 ${fmtShort(forDate)}` : undefined}
      left={<BackButton />}
      right={<button aria-expanded={editLoc} style={{ height: 38, borderRadius: 19, border: '1.5px solid var(--ink)', background: '#fff', padding: '0 12px', fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }} onClick={() => setEditLoc(!editLoc)}>{B[b]?.name} <span className="num" style={{ fontSize: 18 }}>{f}</span><span className="small muted" style={{ fontWeight: 500 }}>{editLoc ? '收起' : '更改'}</span></button>}
      tabs={false}
      action={<button className="btn primary big" disabled={busy} onClick={save}>{busy ? '儲存中…' : '儲存'}</button>}
    >
      {editLoc && (
        <div className="card pad row">
          <label className="label grow">棟別<select className="select" value={b} onChange={(e) => { setB(e.target.value); setF(buildingFloors(B[e.target.value])[0]); }}>{cfg.buildings.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="label grow">樓層<select className="select" value={f} onChange={(e) => setF(e.target.value)}>{floors.map((x) => <option key={x}>{x}</option>)}</select></label>
        </div>
      )}

      <div className="seg">
        <button className={kind === 'work' ? 'on' : ''} onClick={() => setKind('work')}>出工</button>
        <button className={kind === 'issue' ? 'on' : ''} onClick={() => setKind('issue')}>缺失</button>
      </div>

      <div className="card pad stack">
        {kind === 'work' && recentTrades.length > 0 && (
          <div className="stack" style={{ gap: 8 }}>
            <div className="label">工種（最近用過）</div>
            <div className="row wrap">{recentTrades.map((t) => <button key={t.id} className={`chip big ${trade === t.id ? 'on' : ''}`} onClick={() => setTrade(t.id)}>{t.name}</button>)}</div>
          </div>
        )}
        <SelectWithAdd label={kind === 'issue' ? '指派工種' : recentTrades.length ? '全部工種' : '工種'} value={trade} onChange={setTrade} options={cfg.trades} table="trades" projectId={pid} onAdded={reload} allowEmpty={kind === 'issue'} placeholder={kind === 'issue' ? '（之後再指派）' : '請選擇'} />
        {kind === 'work' && (
          <div className="row between">
            <span className="label">人數</span>
            <div className="stepper">
              <button aria-label="減少" onClick={() => setCount(Math.max(1, count - 1))}>−</button>
              <input aria-label="人數" className="n" style={{ border: 'none', width: 50 }} inputMode="numeric" value={count} onChange={(e) => setCount(Math.max(0, parseInt(e.target.value || '0', 10)))} />
              <button aria-label="增加" className="plus" onClick={() => setCount(count + 1)}>＋</button>
            </div>
          </div>
        )}
        <label className="label">{kind === 'issue' ? '缺失內容' : '工作內容'}
          <input className="input" placeholder={kind === 'issue' ? '例如：浴室磁磚空心' : '例如：抹牆打底'} value={content} onChange={(e) => setContent(e.target.value)} />
        </label>
        {kind === 'work' && recent.length > 0 && (
          <div className="row wrap small muted">常用：{recent.slice(0, 5).map((t) => <button key={t} className="chip" onClick={() => setContent(t)}>{t}</button>)}</div>
        )}
      </div>

      <div className="thumbs">
        {oldPhotos.map((p) => <img key={p.id} className="thumb" src={p.url} alt="已上傳照片" onClick={() => removeOldPhoto(p)} />)}
        {files.map((x, i) => <img key={i} className="thumb" src={x.url} alt="新照片" onClick={() => setFiles(files.filter((_, j) => j !== i))} />)}
        <label className="photo-add">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          拍照
          <input type="file" accept="image/*" capture="environment" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        </label>
        <label className="photo-add">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 16l5-5 4 4 3-3 6 6" /></svg>
          相簿
          <input type="file" accept="image/*" multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        </label>
      </div>
      {(files.length > 0 || oldPhotos.length > 0) && <div className="tiny muted">點照片可以刪除</div>}

      {kind === 'work' && (
        <div className="card pad stack" style={{ gap: 10 }}>
          <div className="row between">
            <div className="bold">同組人員轉往其他位置</div>
            <button className="link small" onClick={() => setMoveOn(!moveOn)}>{moveOn ? '取消' : '＋ 加上'}</button>
          </div>
          {moveOn && (
            <>
              <div className="row">
                <select aria-label="時段" className="select grow" value={mPeriod} onChange={(e) => setMPeriod(e.target.value)}><option>上午</option><option>下午</option><option>晚上</option></select>
                <select aria-label="棟別" className="select grow" value={mB} onChange={(e) => { setMB(e.target.value); setMF(''); }}>{cfg.buildings.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                <select aria-label="樓層" className="select grow" value={mF} onChange={(e) => setMF(e.target.value)}><option value="">樓層</option>{mFloors.map((x) => <option key={x}>{x}</option>)}</select>
              </div>
              <div className="tiny muted">人數不重複計算，日報顯示「{B[b]?.name} {f} → {mPeriod} {mF || '?'}」</div>
            </>
          )}
        </div>
      )}

      {err && <div className="error">{err}</div>}
      {orig && <button className="btn danger" onClick={remove} disabled={busy}>刪除這筆記錄</button>}
    </MobileShell>
  );
}
