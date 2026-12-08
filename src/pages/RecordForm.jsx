import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { signedUrls, supabase } from '../lib/supabase';
import { byId, pushRecent, recentContents, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { fmtShort, today } from '../lib/dates';
import { compressPhoto } from '../lib/photo';
import { saveOffline, uuid } from '../lib/offline';
import { BackButton, MobileShell } from '../components/Shell';
import VendorPicker from '../components/VendorPicker';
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
  const [vendor, setVendor] = useState(() => localStorage.getItem(`last-vendor:${pid}`) || '');
  const [count, setCount] = useState(1);
  const [content, setContent] = useState('');
  const [unit, setUnit] = useState('');
  const [moveOn, setMoveOn] = useState(false);
  const [mPeriod, setMPeriod] = useState('下午');
  const [mB, setMB] = useState(pos.b);
  const [mF, setMF] = useState('');
  const [files, setFiles] = useState([]);
  const [oldPhotos, setOldPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!id) return;
    (async () => {
      const { data, error } = await supabase.from('entries').select('*').eq('id', id).single();
      if (error) { setErr('需要網路才能修改已上傳的記錄'); setLoaded(true); return; }
      setOrig(data); setKind(data.kind); setB(data.building_id); setF(data.floor); setTrade(data.trade_id || ''); setVendor(data.vendor_id || '');
      setCount(data.headcount || 1); setContent(data.content || ''); setUnit(data.unit || '');
      if (data.moved_floor) { setMoveOn(true); setMPeriod(data.moved_period || '下午'); setMB(data.moved_building_id || data.building_id); setMF(data.moved_floor); }
      const { data: ph } = await supabase.from('photos').select('*').eq('entry_id', id);
      const urls = await signedUrls((ph || []).map((p) => p.path));
      setOldPhotos((ph || []).map((p) => ({ ...p, url: urls[p.path] })));
      setLoaded(true);
    })();
  }, [id]);

  // 前一天在這一層的出工記錄，點一下就帶入（工地每天的內容很像）
  const [prev, setPrev] = useState([]);
  useEffect(() => {
    if (id || kind !== 'work' || !b || !f || !navigator.onLine) { setPrev([]); return; }
    let alive = true;
    (async () => {
      const { data: last } = await supabase.from('entries').select('log_date').eq('project_id', pid).eq('kind', 'work').eq('building_id', b).eq('floor', f).lt('log_date', forDate).order('log_date', { ascending: false }).limit(1);
      const d = last?.[0]?.log_date;
      if (!d) { if (alive) setPrev([]); return; }
      const { data } = await supabase.from('entries').select('trade_id,vendor_id,headcount,content,log_date').eq('project_id', pid).eq('kind', 'work').eq('building_id', b).eq('floor', f).eq('log_date', d);
      if (alive) setPrev(data || []);
    })();
    return () => { alive = false; };
  }, [id, kind, b, f, pid, forDate]);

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
    if (kind === 'work' && moveOn && !mF) { setErr('「轉往其他位置」還沒選樓層，請選樓層或按「取消轉往」'); return; }
    setBusy(true); setErr('');
    try {
      const rowId = orig?.id || uuid();
      const logDate = orig?.log_date || forDate;
      const row = {
        id: rowId, project_id: pid, log_date: logDate, kind,
        building_id: b, floor: f, trade_id: trade || null, vendor_id: trade && vendor ? vendor : null,
        headcount: kind === 'work' ? count : null,
        content: content.trim(),
        unit: kind === 'issue' && unit.trim() ? unit.trim() : null,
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
      localStorage.setItem(`pos:${pid}`, JSON.stringify({ b, f }));
      if (kind === 'work' && trade) {
        localStorage.setItem(`last-trade:${pid}`, trade);
        localStorage.setItem(`last-vendor:${pid}`, vendor || '');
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

  const fi = floors.indexOf(f);
  const stepFloor = (d) => { const n = floors[fi + d]; if (n) setF(n); };

  return (
    <MobileShell
      title={id ? '修改記錄' : '新增記錄'}
      sub={!id && forDate !== today() ? `補登 ${fmtShort(forDate)}` : undefined}
      left={<BackButton />}
      tabs={false}
      action={<button className="btn primary big" disabled={busy} onClick={save}>{busy ? '儲存中…' : '儲存'}</button>}
    >
      {/* 位置：一行搞定，走到上一層／下一層直接按箭頭 */}
      <div className="locbar">
        <select aria-label="棟別" className="loc-b" value={b} onChange={(e) => { const nb = B[e.target.value]; const fl = buildingFloors(nb); setB(e.target.value); setF(fl.includes(f) ? f : (fl.find((x) => x === '1F') || fl[0])); }}>
          {cfg.buildings.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <button className="loc-step" aria-label="下一層（往下）" disabled={fi <= 0} onClick={() => stepFloor(-1)}>▼</button>
        <select aria-label="樓層" className="loc-f num" value={f} onChange={(e) => setF(e.target.value)}>
          {floors.slice().reverse().map((x) => <option key={x}>{x}</option>)}
        </select>
        <button className="loc-step" aria-label="上一層（往上）" disabled={fi >= floors.length - 1} onClick={() => stepFloor(1)}>▲</button>
      </div>

      <div className="seg">
        <button className={kind === 'work' ? 'on' : ''} onClick={() => setKind('work')}>出工</button>
        <button className={kind === 'issue' ? 'on' : ''} onClick={() => setKind('issue')}>缺失</button>
      </div>

      <div className="card rec-card">
        {kind === 'work' && prev.length > 0 && (
          <div className="hscroll" aria-label="前一天這層的記錄">
            <span className="tiny muted">{fmtShort(prev[0].log_date)}這層</span>
            {prev.map((x, i) => {
              const t = cfg.trades.find((y) => y.id === x.trade_id);
              const on = trade === x.trade_id && count === x.headcount && content === (x.content || '');
              return <button key={i} className={`chip ${on ? 'on' : ''}`} onClick={() => { setTrade(x.trade_id); setVendor(x.vendor_id || ''); setCount(x.headcount || 1); setContent(x.content || ''); }}>{t?.name || '—'}{x.vendor_id ? ` ${cfg.vendors.find((y) => y.id === x.vendor_id)?.name || ''}` : ''} {x.headcount} 人{x.content ? `，${x.content}` : ''}</button>;
            })}
          </div>
        )}
        {kind === 'work' && recentTrades.length > 0 && (
          <div className="hscroll" aria-label="最近用過的工種">
            {recentTrades.map((t) => <button key={t.id} className={`chip big ${trade === t.id ? 'on' : ''}`} onClick={() => setTrade(t.id)}>{t.name}</button>)}
          </div>
        )}
        <div className="rec-row">
          <SelectWithAdd label={kind === 'issue' ? '指派工種' : '工種'} value={trade} onChange={setTrade} options={cfg.trades} table="trades" projectId={pid} onAdded={reload} allowEmpty={kind === 'issue'} placeholder={kind === 'issue' ? '（之後再指派）' : '請選擇'} />
          {kind === 'issue' && (
            <label className="label">戶號<input className="input" style={{ width: 96 }} placeholder="例如 1" value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
          )}
          {kind === 'work' && (
            <div className="label">人數
              <div className="stepper sm">
                <button aria-label="減少人數" onClick={() => setCount(Math.max(1, count - 1))}>−</button>
                <input aria-label="人數" className="n" inputMode="numeric" value={count} onChange={(e) => setCount(Math.max(0, parseInt(e.target.value || '0', 10) || 0))} />
                <button aria-label="增加人數" className="plus" onClick={() => setCount(count + 1)}>＋</button>
              </div>
            </div>
          )}
        </div>
        <VendorPicker trade={trade} value={vendor} onChange={setVendor} chips />
        <label className="label">{kind === 'issue' ? '缺失內容' : '工作內容'}
          <input className="input" placeholder={kind === 'issue' ? '例如：浴室磁磚空心' : '例如：抹牆打底'} value={content} onChange={(e) => setContent(e.target.value)} />
        </label>
        {kind === 'work' && recent.length > 0 && (
          <div className="hscroll small" aria-label="常用工作內容">{recent.slice(0, 8).map((t) => <button key={t} className="chip" onClick={() => setContent(t)}>{t}</button>)}</div>
        )}
      </div>

      {(files.length > 0 || oldPhotos.length > 0) && (
        <div>
          <div className="hscroll">
            {oldPhotos.map((p) => <img key={p.id} className="thumb sm" src={p.url} alt="已上傳照片，點一下刪除" onClick={() => removeOldPhoto(p)} />)}
            {files.map((x, i) => <img key={i} className="thumb sm" src={x.url} alt="新照片，點一下刪除" onClick={() => setFiles(files.filter((_, j) => j !== i))} />)}
          </div>
          <div className="tiny muted" style={{ marginTop: 4 }}>點照片可以刪除</div>
        </div>
      )}

      <div className="tool-row">
        <label className="tool">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          拍照
          <input type="file" accept="image/*" capture="environment" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        </label>
        <label className="tool">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 16l5-5 4 4 3-3 6 6" /></svg>
          相簿
          <input type="file" accept="image/*" multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        </label>
        {kind === 'work' && (
          <button className={`tool ${moveOn ? 'on' : ''}`} aria-pressed={moveOn} onClick={() => setMoveOn(!moveOn)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 12h13" /><path d="M13 6l6 6-6 6" /></svg>
            {moveOn ? '取消轉往' : '轉往其他位置'}
          </button>
        )}
      </div>

      {kind === 'work' && moveOn && (
        <div className="card pad stack" style={{ gap: 8 }}>
          <div className="small bold">同組人員轉往</div>
          <div className="row">
            <select aria-label="時段" className="select grow" value={mPeriod} onChange={(e) => setMPeriod(e.target.value)}><option>上午</option><option>下午</option><option>晚上</option></select>
            <select aria-label="棟別" className="select grow" value={mB} onChange={(e) => { setMB(e.target.value); setMF(''); }}>{cfg.buildings.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            <select aria-label="樓層" className="select grow" value={mF} onChange={(e) => setMF(e.target.value)}><option value="">樓層</option>{mFloors.map((x) => <option key={x}>{x}</option>)}</select>
          </div>
          <div className="tiny muted">人數不重複計算，日報顯示「{B[b]?.name} {f} → {mPeriod} {mF || '?'}」</div>
        </div>
      )}

      {err && <div className="error">{err}</div>}
      {orig && <button className="btn danger" onClick={remove} disabled={busy}>刪除這筆記錄</button>}
    </MobileShell>
  );
}
