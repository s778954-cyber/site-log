import { useEffect, useState } from 'react';
import { signedUrls, supabase } from '../lib/supabase';
import { byId, pushRecent, recentContents, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { compressPhoto } from '../lib/photo';
import { flush, saveOffline, uuid } from '../lib/offline';
import VendorPicker from './VendorPicker';
import SelectWithAdd from './SelectWithAdd';

// 電腦版：在每日日誌裡直接新增／修改一筆記錄（跳出視窗，不用換頁）
export default function DeskRecordPanel({ date, entry, onClose, onSaved }) {
  const { pid, cfg, reload } = useProject();
  const B = byId(cfg.buildings);
  const blank = () => ({ kind: 'work', b: cfg.buildings[0]?.id || '', f: '', trade: '', vendor: '', count: 1, content: '', unit: '', moveOn: false, mPeriod: '下午', mB: '', mF: '' });
  const [v, setV] = useState(() => (entry ? {
    kind: entry.kind, b: entry.building_id || '', f: entry.floor || '', trade: entry.trade_id || '', vendor: entry.vendor_id || '', count: entry.headcount || 1, content: entry.content || '', unit: entry.unit || '',
    moveOn: !!entry.moved_floor, mPeriod: entry.moved_period || '下午', mB: entry.moved_building_id || entry.building_id || '', mF: entry.moved_floor || ''
  } : blank()));
  const [files, setFiles] = useState([]);
  const [oldPhotos, setOldPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState('');
  const set = (patch) => setV((x) => ({ ...x, ...patch }));
  const floors = buildingFloors(B[v.b]);
  const recent = recentContents(pid);

  useEffect(() => {
    if (!entry) return;
    supabase.from('photos').select('*').eq('entry_id', entry.id).then(async ({ data }) => {
      const urls = await signedUrls((data || []).map((p) => p.path));
      setOldPhotos((data || []).map((p) => ({ ...p, url: urls[p.path] })));
    });
  }, [entry]);

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const save = async (andNext) => {
    if (!v.b || !v.f) { setErr('請選棟別和樓層'); return; }
    if (v.kind === 'work' && !v.trade) { setErr('請選工種'); return; }
    if (v.kind === 'issue' && !v.content.trim()) { setErr('請寫下缺失內容'); return; }
    if (v.kind === 'work' && v.moveOn && !v.mF) { setErr('「轉往其他位置」還沒選樓層，請選樓層或取消勾選'); return; }
    setBusy(true); setErr('');
    try {
      const id = entry?.id || uuid();
      const moved = v.kind === 'work' && v.moveOn && v.mF;
      const row = {
        id, project_id: pid, log_date: entry?.log_date || date, kind: v.kind,
        building_id: v.b, floor: v.f, trade_id: v.trade || null, vendor_id: v.trade && v.vendor ? v.vendor : null,
        headcount: v.kind === 'work' ? Number(v.count) || 0 : null,
        content: v.content.trim(),
        unit: v.kind === 'issue' && v.unit?.trim() ? v.unit.trim() : null,
        moved_period: moved ? v.mPeriod : null, moved_building_id: moved ? (v.mB || v.b) : null, moved_floor: moved ? v.mF : null,
        issue_status: v.kind === 'issue' ? (entry?.issue_status || 'open') : null,
        created_at: entry?.created_at || new Date().toISOString()
      };
      const photos = [];
      for (const { file } of files) {
        const blob = await compressPhoto(file, `${B[v.b]?.name || ''} ${v.f}`);
        const phId = uuid(); const path = `${pid}/${row.log_date}/${phId}.jpg`;
        photos.push({ id: phId, path, blob, row: { id: phId, project_id: pid, entry_id: id, path, log_date: row.log_date } });
      }
      if (v.kind === 'work') pushRecent(pid, row.content);
      await saveOffline('entries', row, photos);
      await flush();
      onSaved?.();
      if (andNext) {
        // 保留位置，清空其他欄位，方便連續輸入
        setV({ ...blank(), b: v.b, f: v.f, kind: v.kind });
        setFiles([]);
        setSaved(`已儲存：${B[v.b]?.name} ${v.f} ${v.kind === 'issue' ? '缺失' : cfg.trades.find((t) => t.id === v.trade)?.name || ''}`);
      } else onClose();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const remove = async () => {
    if (!confirm('確定刪除這筆記錄？照片也會一起刪除，無法復原。')) return;
    await supabase.storage.from('photos').remove(oldPhotos.map((p) => p.path));
    const { error } = await supabase.from('entries').delete().eq('id', entry.id);
    if (error) { setErr(error.message); return; }
    onSaved?.(); onClose();
  };
  const removeOld = async (p) => {
    if (!confirm('刪除這張照片？')) return;
    await supabase.storage.from('photos').remove([p.path]);
    await supabase.from('photos').delete().eq('id', p.id);
    setOldPhotos((x) => x.filter((y) => y.id !== p.id)); onSaved?.();
  };

  const L = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: 'var(--muted)', fontWeight: 500 };

  return (
    <div role="dialog" aria-modal="true" onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 50, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '6vh 16px', overflowY: 'auto' }}>
      <div className="card" style={{ width: 760, maxWidth: '100%', padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="row between">
          <div className="title">{entry ? '修改記錄' : '新增記錄'}</div>
          <button className="link" aria-label="關閉" onClick={onClose} style={{ fontSize: 22 }}>×</button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr 1fr', gap: 12, alignItems: 'end' }}>
          <div style={L}>類型
            <div className="seg"><button className={v.kind === 'work' ? 'on' : ''} onClick={() => set({ kind: 'work' })}>出工</button><button className={v.kind === 'issue' ? 'on' : ''} onClick={() => set({ kind: 'issue' })}>缺失</button></div>
          </div>
          <label style={L}>棟別<select className="select" value={v.b} onChange={(e) => set({ b: e.target.value, f: '' })}>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label style={L}>樓層<select className="select" value={v.f} onChange={(e) => set({ f: e.target.value })}><option value="">請選擇</option>{floors.map((f) => <option key={f}>{f}</option>)}</select></label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: v.kind === 'work' ? '1fr 200px' : '1fr 140px', gap: 12, alignItems: 'end' }}>
          <SelectWithAdd label={v.kind === 'issue' ? '指派工種' : '工種'} value={v.trade} onChange={(t) => set({ trade: t || '' })} options={cfg.trades} table="trades" projectId={pid} onAdded={reload} allowEmpty={v.kind === 'issue'} placeholder={v.kind === 'issue' ? '（之後再指派）' : '請選擇'} />
          {v.kind === 'issue' && <label style={L}>戶號（選填）<input className="input" placeholder="例如 1" value={v.unit || ''} onChange={(e) => set({ unit: e.target.value })} /></label>}
          {v.kind === 'work' && (
            <div style={L}>人數
              <div className="row">
                <button className="btn" aria-label="減少" onClick={() => set({ count: Math.max(0, Number(v.count) - 1) })}>−</button>
                <input aria-label="人數" className="input" style={{ textAlign: 'center', fontWeight: 700, fontSize: 18 }} inputMode="numeric" value={v.count} onChange={(e) => set({ count: e.target.value.replace(/\D/g, '') })} />
                <button className="btn primary" aria-label="增加" onClick={() => set({ count: Number(v.count) + 1 })}>＋</button>
              </div>
            </div>
          )}
        </div>

        <VendorPicker trade={v.trade} value={v.vendor} onChange={(x) => set({ vendor: x })} />

        <label style={L}>{v.kind === 'issue' ? '缺失內容' : '工作內容'}
          <input className="input" placeholder={v.kind === 'issue' ? '例如：浴室磁磚空心' : '例如：抹牆打底'} value={v.content} onChange={(e) => set({ content: e.target.value })} />
        </label>
        {v.kind === 'work' && recent.length > 0 && <div className="row wrap small muted" style={{ marginTop: -8 }}>常用：{recent.slice(0, 8).map((t) => <button key={t} className="chip" onClick={() => set({ content: t })}>{t}</button>)}</div>}

        <div style={L}>照片
          <div className="thumbs">
            {oldPhotos.map((p) => <img key={p.id} className="thumb" src={p.url} alt="已上傳照片" title="點一下刪除" style={{ cursor: 'pointer' }} onClick={() => removeOld(p)} />)}
            {files.map((x, i) => <img key={i} className="thumb" src={x.url} alt="新照片" title="點一下移除" style={{ cursor: 'pointer' }} onClick={() => setFiles(files.filter((_, j) => j !== i))} />)}
            <label className="photo-add">＋ 加照片
              <input type="file" accept="image/*" multiple onChange={(e) => { setFiles([...files, ...Array.from(e.target.files || []).map((file) => ({ file, url: URL.createObjectURL(file) }))]); e.target.value = ''; }} />
            </label>
          </div>
        </div>

        {v.kind === 'work' && (
          <div style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 12 }} className="stack">
            <label className="row" style={{ gap: 10, fontWeight: 500 }}>
              <input type="checkbox" checked={v.moveOn} onChange={(e) => set({ moveOn: e.target.checked, mB: v.mB || v.b })} style={{ width: 18, height: 18 }} />同組人員轉往其他位置
            </label>
            {v.moveOn && (
              <div className="row wrap">
                <select aria-label="時段" className="select sm" style={{ width: 100 }} value={v.mPeriod} onChange={(e) => set({ mPeriod: e.target.value })}><option>上午</option><option>下午</option><option>晚上</option></select>
                <select aria-label="轉往棟別" className="select sm" style={{ width: 130 }} value={v.mB || v.b} onChange={(e) => set({ mB: e.target.value, mF: '' })}>{cfg.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                <select aria-label="轉往樓層" className="select sm" style={{ width: 110 }} value={v.mF} onChange={(e) => set({ mF: e.target.value })}><option value="">樓層</option>{buildingFloors(B[v.mB || v.b]).map((f) => <option key={f}>{f}</option>)}</select>
                <span className="tiny muted">人數不重複計算</span>
              </div>
            )}
          </div>
        )}

        {saved && <div className="banner">{saved}，可以繼續輸入下一筆</div>}
        {err && <div className="error">{err}</div>}
        <div className="row">
          {entry && <button className="btn danger" onClick={remove} disabled={busy}>刪除</button>}
          <div className="grow" />
          <button className="btn" onClick={onClose}>{saved ? '完成' : '取消'}</button>
          {!entry && <button className="btn soft" disabled={busy} onClick={() => save(true)}>儲存並新增下一筆</button>}
          <button className="btn primary" disabled={busy} onClick={() => save(false)}>{busy ? '儲存中…' : '儲存'}</button>
        </div>
      </div>
    </div>
  );
}
