import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { signedUrls, supabase } from '../lib/supabase';
import { byId, useProject } from '../lib/data';
import { buildingFloors } from '../lib/floors';
import { addDays, fmtDate, today } from '../lib/dates';
import { DeskPage } from '../components/Shell';

const KIND = [['all', '全部'], ['work', '出工'], ['issue', '缺失'], ['after', '改善後'], ['delivery', '送貨單']];
const RANGE = [['all', '全部時間'], ['7', '近 7 天'], ['30', '近 30 天'], ['90', '近 3 個月']];
const PAGE = 120;

// 照片依位置查詢：選「A 棟 5F」就看到這層從開工到現在的所有照片
export default function Photos() {
  const { pid, cfg } = useProject();
  const B = byId(cfg.buildings); const T = byId(cfg.trades); const M = byId(cfg.materials);
  const [sp, setSp] = useSearchParams();
  const b = sp.get('b') || ''; const f = sp.get('f') || ''; const kind = sp.get('k') || 'all'; const range = sp.get('r') || 'all';
  const setQ = (patch) => { const n = new URLSearchParams(sp); Object.entries(patch).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); setSp(n, { replace: true }); };
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(-1);

  const load = useCallback(async (offset = 0) => {
    const needEntry = b || f || kind === 'work' || kind === 'issue' || kind === 'after';
    let q = supabase.from('photos')
      .select(needEntry ? '*, entries!inner(building_id,floor,kind,content,trade_id)' : '*, entries(building_id,floor,kind,content,trade_id), material_ins(material_id,qty)')
      .eq('project_id', pid);
    if (b) q = q.eq('entries.building_id', b);
    if (f) q = q.eq('entries.floor', f);
    if (kind === 'work') q = q.eq('entries.kind', 'work');
    if (kind === 'issue') q = q.eq('entries.kind', 'issue').eq('is_after', false);
    if (kind === 'after') q = q.eq('is_after', true);
    if (kind === 'delivery') q = q.not('material_in_id', 'is', null);
    if (range !== 'all') q = q.gte('log_date', addDays(today(), -Number(range)));
    const { data } = await q.order('log_date', { ascending: false }).order('created_at', { ascending: false }).range(offset, offset + PAGE - 1);
    const list = data || [];
    const urls = await signedUrls(list.map((p) => p.path));
    const withUrl = list.map((p) => ({ ...p, url: urls[p.path] }));
    setRows((x) => (offset ? [...(x || []), ...withUrl] : withUrl));
    setMore(list.length === PAGE);
  }, [pid, b, f, kind, range]);
  useEffect(() => { setRows(null); setOpen(-1); load(0); }, [load]);

  const cap = (p) => {
    const e = p.entries;
    if (e) return `${B[e.building_id]?.name || ''} ${e.floor || ''}　${e.kind === 'issue' ? (p.is_after ? '改善後' : '缺失') : (T[e.trade_id]?.name || '')}${e.content ? `　${e.content}` : ''}`;
    if (p.material_ins) return `送貨單　${M[p.material_ins.material_id]?.name || ''}`;
    return '';
  };
  const groups = [];
  (rows || []).forEach((p, i) => {
    const g = groups[groups.length - 1];
    if (g && g.date === p.log_date) g.items.push([p, i]); else groups.push({ date: p.log_date, items: [[p, i]] });
  });

  useEffect(() => {
    if (open < 0) return;
    const key = (e) => {
      if (e.key === 'Escape') setOpen(-1);
      if (e.key === 'ArrowRight') setOpen((i) => Math.min((rows || []).length - 1, i + 1));
      if (e.key === 'ArrowLeft') setOpen((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, rows]);
  const cur = open >= 0 ? rows?.[open] : null;

  return (
    <DeskPage sub="照片" title="照片查詢">
      <div className="photo-filters">
        <select aria-label="棟別" className="select sm" value={b} onChange={(e) => setQ({ b: e.target.value, f: '' })}>
          <option value="">全部棟別</option>{cfg.buildings.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <select aria-label="樓層" className="select sm" value={f} disabled={!b} onChange={(e) => setQ({ f: e.target.value })}>
          <option value="">{b ? '全部樓層' : '先選棟別'}</option>{buildingFloors(B[b]).slice().reverse().map((x) => <option key={x}>{x}</option>)}
        </select>
        <select aria-label="類型" className="select sm" value={kind} onChange={(e) => setQ({ k: e.target.value === 'all' ? '' : e.target.value })}>
          {KIND.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select aria-label="期間" className="select sm" value={range} onChange={(e) => setQ({ r: e.target.value === 'all' ? '' : e.target.value })}>
          {RANGE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <span className="small muted">{rows ? `${rows.length}${more ? '+' : ''} 張` : ''}</span>
      </div>

      {rows === null && <div className="spinner">讀取中…</div>}
      {rows && !rows.length && <div className="card empty">沒有符合的照片</div>}
      {groups.map((g) => (
        <section key={g.date} className="stack" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8, alignItems: 'baseline' }}><b>{fmtDate(g.date)}</b><span className="tiny muted">{g.items.length} 張</span></div>
          <div className="photo-grid">
            {g.items.map(([p, i]) => (
              <figure key={p.id} onClick={() => setOpen(i)} style={{ cursor: 'zoom-in' }}>
                <img src={p.url} alt={cap(p)} loading="lazy" style={p.is_after ? { outline: '2px solid var(--green)', outlineOffset: 1 } : null} />
                <figcaption>{cap(p)}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
      {more && <button className="btn" style={{ alignSelf: 'center' }} onClick={() => load(rows.length)}>載入更多</button>}

      {cur && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="照片" onPointerDown={(e) => e.target === e.currentTarget && setOpen(-1)}>
          <button className="lb-close" aria-label="關閉" onClick={() => setOpen(-1)}>×</button>
          <img src={cur.url} alt={cap(cur)} />
          <div className="lb-bar">
            <button className="btn sm" disabled={open <= 0} onClick={() => setOpen(open - 1)}>‹ 上一張</button>
            <div className="grow small" style={{ textAlign: 'center' }}>{fmtDate(cur.log_date)}<br />{cap(cur)}</div>
            <button className="btn sm" disabled={open >= rows.length - 1} onClick={() => setOpen(open + 1)}>下一張 ›</button>
          </div>
        </div>
      )}
    </DeskPage>
  );
}
