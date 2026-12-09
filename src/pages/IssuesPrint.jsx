import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { signedUrls, supabase } from '../lib/supabase';
import { byId, issueLoc, issueSearchText, useProject } from '../lib/data';
import { vendorsOfTrade } from '../components/VendorPicker';
import { fmtShort, today } from '../lib/dates';
import ReportHead from '../components/ReportHead';

const STATUS = { open: '未處理', fixing: '改善中', done: '已改善' };
const floorNo = (f) => (f?.startsWith('B') ? -Number(f.slice(1)) || 0 : f === 'RF' ? 999 : parseInt(f, 10) || 500);

// 缺失單列印：照網址上的篩選條件印「目前畫面」，或印全部；可以每個工種一張
export default function IssuesPrint() {
  const { pid, cfg } = useProject();
  const B = byId(cfg.buildings); const T = byId(cfg.trades); const V = byId(cfg.vendors);
  const [sp] = useSearchParams();
  const s = sp.get('s') || 'active'; const fb = sp.get('b') || ''; const ft = sp.get('t') || ''; const fv = sp.get('v') || '';
  const from = sp.get('from') || ''; const to = sp.get('to') || ''; const q = (sp.get('q') || '').trim().toLowerCase();
  const splitRaw = sp.get('split'); const split = splitRaw === '0' || splitRaw === 'none' ? 'none' : splitRaw === 'vendor' ? 'vendor' : 'trade';
  const withPhotos = sp.get('photos') === '1';
  const [rows, setRows] = useState(null);
  const [photos, setPhotos] = useState({});

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('entries').select('*').eq('project_id', pid).eq('kind', 'issue');
      let list = (data || []).filter((i) =>
        (s === 'all' || (s === 'active' ? i.issue_status !== 'done' : i.issue_status === s)) &&
        (!fb || i.building_id === fb) && (!ft || (ft === 'none' ? !i.trade_id : i.trade_id === ft)) && (!fv || (fv === 'none' ? !i.vendor_id : i.vendor_id === fv)) &&
        (!from || i.log_date >= from) && (!to || i.log_date <= to) &&
        (!q || issueSearchText(i, B, T, V).includes(q.replace(/\s/g, '')) || issueSearchText(i, B, T, V).includes(q)));
      // 依位置排好：棟別 → 樓層 → 戶號，現場照順序走一圈就能複驗
      const bOrder = Object.fromEntries(cfg.buildings.map((b, i) => [b.id, i]));
      list.sort((a, b) => (bOrder[a.building_id] ?? 99) - (bOrder[b.building_id] ?? 99) || floorNo(a.floor) - floorNo(b.floor) || String(a.unit || '').localeCompare(String(b.unit || ''), 'zh-Hant', { numeric: true }) || a.log_date.localeCompare(b.log_date));
      setRows(list);
      if (withPhotos && list.length) {
        const { data: ph } = await supabase.from('photos').select('*').in('entry_id', list.map((x) => x.id));
        const urls = await signedUrls((ph || []).map((p) => p.path));
        const m = {}; (ph || []).forEach((p) => { (m[p.entry_id] = m[p.entry_id] || []).push({ ...p, url: urls[p.path] }); });
        setPhotos(m);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid, sp]);

  if (!rows) return <div className="spinner">讀取中…</div>;

  // 分組：每個工種一組（照案場設定的工種順序，未指派放最後）
  const groups = [];
  const order = [...cfg.trades.map((t) => t.id), ''];
  if (split === 'trade') {
    order.forEach((tid) => {
      const items = rows.filter((r) => (r.trade_id || '') === tid);
      if (items.length) groups.push({ key: tid || 'none', title: tid ? T[tid]?.name : '未指派', items, showVendor: items.some((r) => r.vendor_id) });
    });
  } else if (split === 'vendor') {
    // 一家廠商一張；同工種沒指定廠商的另外一張
    order.forEach((tid) => {
      const inTrade = rows.filter((r) => (r.trade_id || '') === tid);
      if (!inTrade.length) return;
      vendorsOfTrade(cfg, tid).forEach((v) => {
        const items = inTrade.filter((r) => r.vendor_id === v.id);
        if (items.length) groups.push({ key: v.id, title: v.name, sub: T[tid]?.name, items });
      });
      const rest = inTrade.filter((r) => !r.vendor_id || !V[r.vendor_id] || V[r.vendor_id].trade_id !== tid);
      if (rest.length) groups.push({ key: `${tid}-none`, title: tid ? T[tid]?.name : '未指派', sub: tid ? '未指定廠商' : '', items: rest });
    });
  } else groups.push({ key: 'all', title: ft ? (ft === 'none' ? '未指派' : T[ft]?.name) : '全部工種', items: rows, showTrade: true });

  const range = from || to ? `${from ? fmtShort(from) : '最早'}～${to ? fmtShort(to) : fmtShort(today())}` : '全部日期';
  const scope = { active: '未完成', done: '已改善', all: '全部狀態', open: '未處理', fixing: '改善中' }[s];
  const extra = [fv && fv !== 'none' && V[fv]?.name, fb && B[fb]?.name, q && `搜尋「${sp.get('q').trim()}」`].filter(Boolean).join('，');

  return (
    <div>
      <div className="report-bar no-print">
        <Link className="btn" to={`/p/${pid}/issues?${(() => { const n = new URLSearchParams(sp); n.delete('split'); n.delete('photos'); return n.toString(); })()}`}>‹ 回缺失追蹤</Link>
        <button className="btn primary" onClick={() => window.print()} disabled={!rows.length}>列印／存成 PDF</button>
        <span className="small muted" style={{ alignSelf: 'center' }}>共 {rows.length} 筆{split !== 'none' ? `，分成 ${groups.length} 張` : ''}</span>
      </div>
      {!rows.length && <div className="report"><div className="empty">沒有符合條件的缺失</div></div>}
      {groups.map((g, gi) => (
        <div key={g.key} className="report issue-sheet" style={gi ? { breakBefore: 'page' } : null}>
          <ReportHead title={`${g.title} 缺失單`} right={<>{g.sub && <><b style={{ color: 'var(--ink)' }}>{g.sub}</b><br /></>}{scope}，{range}{extra ? `，${extra}` : ''}<br />列印日期 {fmtShort(today())}</>} />
          <table className="t issue-table">
            <thead><tr>
              <th style={{ width: 36 }}>項次</th><th style={{ width: 88 }}>戶別／位置</th><th>缺失說明</th>
              {g.showTrade && <th style={{ width: 84 }}>工種／廠商</th>}
              {g.showVendor && <th style={{ width: 84 }}>廠商</th>}
              <th style={{ width: 78 }}>發現日</th><th style={{ width: 54 }}>狀態</th>
              {withPhotos && <th style={{ width: 86 }}>照片</th>}
              <th style={{ width: 56 }}>複驗</th>
            </tr></thead>
            <tbody>
              {g.items.map((i, n) => (
                <tr key={i.id}>
                  <td className="num">{n + 1}</td>
                  <td><b>{issueLoc(i, B)}</b></td>
                  <td className="desc">{i.content}</td>
                  {g.showTrade && <td>{T[i.trade_id]?.name || '未指派'}{i.vendor_id && V[i.vendor_id] ? <div className="tiny muted">{V[i.vendor_id].name}</div> : null}</td>}
                  {g.showVendor && <td>{V[i.vendor_id]?.name || '—'}</td>}
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtShort(i.log_date)}</td>
                  <td style={{ color: i.issue_status === 'done' ? '#166534' : i.issue_status === 'fixing' ? 'var(--yellow-ink)' : 'var(--red)', fontWeight: 500 }}>{STATUS[i.issue_status || 'open']}</td>
                  {withPhotos && <td>{(photos[i.id] || []).slice(0, 2).map((p) => <img key={p.id} src={p.url} alt={p.is_after ? '改善後' : '缺失'} style={{ display: 'block', width: 66, height: 50, objectFit: 'cover', borderRadius: 4, margin: '2px 0', outline: p.is_after ? '2px solid #166534' : 'none' }} />)}</td>}
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
          <div className="foot"><span>共 {g.items.length} 項。「複驗」欄留給現場確認時簽名或打勾</span><span>{cfg.project.name}</span></div>
        </div>
      ))}
    </div>
  );
}
