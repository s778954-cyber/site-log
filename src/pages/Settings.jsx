import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackupCard, CompanyCard, LocationCard } from '../components/SettingsExtra';
import QRCode from 'qrcode';
import { supabase } from '../lib/supabase';
import { useProject } from '../lib/data';
import { toEmail } from '../lib/auth';
import { buildingFloors, ROOF_OPTIONS, roofLabel, scopeLabel } from '../lib/floors';
import { useDragSort } from '../lib/dragSort';
import { unitHint } from '../lib/units';
import { DeskPage } from '../components/Shell';
import MaterialForm from '../components/MaterialForm';

const sortBy = (list) => list.slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));

async function upd(table, id, patch) { const { error } = await supabase.from(table).update(patch).eq('id', id); if (error) alert(error.message); }
async function del(table, id, name) {
  if (!confirm(`確定刪除「${name}」？`)) return false;
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) { alert(error.message); return false; }
  return true;
}

function Head({ title, desc, editing, setEditing, canEdit }) {
  return (
    <div className="sec-head" style={{ alignItems: 'flex-start' }}>
      <div><div className="title">{title}</div>{desc && <div className="small muted" style={{ marginTop: 4 }}>{desc}</div>}</div>
      {canEdit && <button className="link" onClick={() => setEditing(!editing)}>{editing ? '完成' : '編輯'}</button>}
    </div>
  );
}

function AddRow({ label, onAdd }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState('');
  const submit = async () => { if (!v.trim()) return; await onAdd(v.trim()); setV(''); };
  if (!open) return <div style={{ padding: '10px 14px' }}><button className="btn dashed" style={{ width: '100%' }} onClick={() => setOpen(true)}>＋ {label}</button></div>;
  return (
    <div className="row" style={{ padding: '10px 14px' }}>
      <input className="input sm grow" autoFocus placeholder="名稱（按 Enter 可以連續新增）" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      <button className="btn sm primary" onClick={submit}>新增</button>
      <button className="btn sm" onClick={() => setOpen(false)}>完成</button>
    </div>
  );
}

const chipStyle = { background: 'var(--soft)', borderRadius: 8, padding: '7px 12px', fontSize: 15, display: 'inline-flex', gap: 6, alignItems: 'baseline', userSelect: 'none' };

// ---------- 工種、廠商 ----------
function SimpleList({ title, table, items, canEdit }) {
  const { pid, reload } = useProject();
  const [editing, setEditing] = useState(false);
  const drag = useDragSort(items, table, reload);
  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column' }}>
      <Head title={`${title}（${items.length}）`} editing={editing} setEditing={setEditing} canEdit={canEdit} />
      {!editing ? (
        <div className="pad row wrap" style={{ gap: 8 }}>
          {items.map((it) => <span key={it.id} {...(canEdit ? drag(it) : {})} style={{ ...chipStyle, ...(canEdit ? drag(it).style : {}) }}>{it.name}</span>)}
          {!items.length && <span className="muted">還沒有項目</span>}
        </div>
      ) : (
        <table className="t"><tbody>
          {items.map((it) => (
            <tr key={it.id}><td><div className="row">
              <input aria-label="名稱" className="input sm grow" defaultValue={it.name} onBlur={(e) => e.target.value && e.target.value !== it.name && upd(table, it.id, { name: e.target.value }).then(reload)} />
              <button className="btn sm danger" onClick={async () => (await del(table, it.id, it.name)) && reload()}>刪除</button>
            </div></td></tr>
          ))}
        </tbody></table>
      )}
      {canEdit && !editing && items.length > 1 && <div className="tiny muted" style={{ padding: '0 16px 4px' }}>拖移可以調整順序（手機下拉選單也會照這個順序）</div>}
      <div style={{ flex: 1 }} />
      {canEdit && <AddRow label={`新增${title}`} onAdd={async (name) => {
        const { error } = await supabase.from(table).insert({ project_id: pid, name, sort: items.length }); if (error) alert(error.message); reload();
      }} />}
    </section>
  );
}


// ---------- 工種與廠商：廠商掛在工種底下，一個工種可以有好幾家 ----------
function TradesVendors({ canEdit }) {
  const { pid, cfg, reload } = useProject();
  const trades = sortBy(cfg.trades);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(''); // 正在新增廠商的工種 id
  const [name, setName] = useState('');
  const drag = useDragSort(trades, 'trades', reload);
  const vendorsOf = (tid) => sortBy(cfg.vendors.filter((v) => v.trade_id === tid));
  const addVendor = async (tid) => {
    const n = name.trim(); if (!n) return;
    const { error } = await supabase.from('vendors').insert({ project_id: pid, name: n, trade_id: tid, sort: cfg.vendors.length });
    if (error) alert(error.message);
    setName(''); reload();
  };
  return (
    <section className="card">
      <Head title={`工種與廠商（${trades.length}）`} desc="一個工種可以有好幾家廠商。記錄時，有兩家以上的工種才需要選廠商；只有一家會自動帶入。" editing={editing} setEditing={setEditing} canEdit={canEdit} />
      <div className="tv-list">
        {trades.map((t) => {
          const vs = vendorsOf(t.id);
          return (
            <div key={t.id} className="tv-row" {...(canEdit && !editing ? drag(t) : {})} style={canEdit && !editing ? drag(t).style : null}>
              {editing ? (
                <div className="row" style={{ width: 200 }}>
                  <input aria-label="工種名稱" className="input sm grow" defaultValue={t.name} onBlur={(e) => e.target.value && e.target.value !== t.name && upd('trades', t.id, { name: e.target.value }).then(reload)} />
                  <button className="btn sm danger" onClick={async () => (await del('trades', t.id, t.name)) && reload()}>刪除</button>
                </div>
              ) : <b className="tv-trade">{t.name}</b>}
              <div className="row wrap grow" style={{ gap: 6 }}>
                {vs.map((v) => editing ? (
                  <span key={v.id} className="row" style={{ gap: 4 }}>
                    <input aria-label="廠商名稱" className="input sm" style={{ width: 130 }} defaultValue={v.name} onBlur={(e) => e.target.value && e.target.value !== v.name && upd('vendors', v.id, { name: e.target.value }).then(reload)} />
                    <button className="btn sm danger" style={{ padding: '0 8px' }} aria-label={`刪除${v.name}`} onClick={async () => (await del('vendors', v.id, v.name)) && reload()}>×</button>
                  </span>
                ) : <span key={v.id} className="tv-vendor">{v.name}</span>)}
                {!vs.length && !editing && <span className="tiny muted">沒有設定廠商</span>}
                {canEdit && !editing && (adding === t.id ? (
                  <span className="row" style={{ gap: 4, flex: '1 1 240px', minWidth: 0 }}>
                    <input className="input sm" style={{ flex: 1, minWidth: 0 }} autoFocus placeholder="廠商名稱" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addVendor(t.id); if (e.key === 'Escape') setAdding(''); }} />
                    <button className="btn sm primary" onClick={() => addVendor(t.id)}>新增</button>
                    <button className="btn sm" onClick={() => { setAdding(''); setName(''); }}>完成</button>
                  </span>
                ) : <button className="link small" style={{ padding: '2px 4px' }} onClick={() => { setAdding(t.id); setName(''); }}>＋ 廠商</button>)}
              </div>
            </div>
          );
        })}
        {!trades.length && <div className="muted pad">還沒有工種</div>}
      </div>
      {canEdit && !editing && trades.length > 1 && <div className="tiny muted" style={{ padding: '0 16px 4px' }}>拖移工種可以調整順序</div>}
      {canEdit && <AddRow label="新增工種" onAdd={async (n) => {
        const { error } = await supabase.from('trades').insert({ project_id: pid, name: n, sort: trades.length }); if (error) alert(error.message); reload();
      }} />}
    </section>
  );
}

// ---------- 材料：點一下就能修改 ----------
function MaterialList({ items, canEdit }) {
  const { pid, reload } = useProject();
  const [open, setOpen] = useState(null); // null／'new'／材料 id
  const done = () => { setOpen(null); reload(); };
  return (
    <section className="card">
      <div className="sec-head"><div><div className="title">材料（{items.length}）</div>{canEdit && <div className="small muted" style={{ marginTop: 4 }}>點材料可以修改</div>}</div></div>
      <div className="pad stack">
        <div className="row wrap" style={{ gap: 8 }}>
          {items.map((m) => (
            <button key={m.id} type="button" disabled={!canEdit} onClick={() => setOpen(open === m.id ? null : m.id)}
              style={{ ...chipStyle, border: open === m.id ? '2px solid var(--navy)' : 'none', cursor: canEdit ? 'pointer' : 'default' }}>
              {m.name}<span className="tiny muted">{unitHint(m)}</span>
            </button>
          ))}
          {!items.length && <span className="muted">還沒有項目</span>}
        </div>
        {open && open !== 'new' && <MaterialForm key={open} pid={pid} mat={items.find((m) => m.id === open)} onDone={done} onCancel={() => setOpen(null)} />}
        {open === 'new' && <MaterialForm pid={pid} onDone={done} onCancel={() => setOpen(null)} />}
        {canEdit && open !== 'new' && <button className="btn dashed" onClick={() => setOpen('new')}>＋ 新增材料</button>}
      </div>
    </section>
  );
}

// ---------- 棟別與樓層 ----------
function Buildings({ canEdit }) {
  const { pid, cfg, reload } = useProject();
  const [editing, setEditing] = useState(false);
  const nums = (n) => Array.from({ length: n + 1 }, (_, i) => i);
  const set = async (b, patch) => { await upd('buildings', b.id, patch); reload(); };
  return (
    <section className="card">
      <Head title="棟別與樓層" editing={editing} setEditing={setEditing} canEdit={canEdit} />
      <div className="table-wrap">
        <table className="t" style={{ fontSize: 16, minWidth: 560 }}>
          <thead><tr><th>棟別</th><th>地下層</th><th>地上層</th><th>屋頂／屋突</th>{editing && <th />}</tr></thead>
          <tbody>
            {cfg.buildings.map((b) => {
              const roofOpts = ROOF_OPTIONS.some((o) => o.value === (b.roof || '')) ? ROOF_OPTIONS : [...ROOF_OPTIONS, { value: b.roof, label: b.roof }];
              return (
                <tr key={b.id}>
                  {!editing ? (
                    <>
                      <td style={{ fontSize: 18, fontWeight: 700 }}>{b.name}</td>
                      <td>{b.basement ? `B${b.basement}～B1` : '無'}</td>
                      <td>1F～{b.floors}F</td>
                      <td>{roofLabel(b.roof)}</td>
                    </>
                  ) : (
                    <>
                      <td><input aria-label="棟名" className="input sm" style={{ width: 110 }} defaultValue={b.name} onBlur={(e) => e.target.value && e.target.value !== b.name && set(b, { name: e.target.value })} /></td>
                      <td><select aria-label="地下層" className="select sm" style={{ width: 110 }} value={b.basement} onChange={(e) => set(b, { basement: Number(e.target.value) })}>{nums(8).map((n) => <option key={n} value={n}>{n ? `B${n}～B1` : '無'}</option>)}</select></td>
                      <td><select aria-label="地上層" className="select sm" style={{ width: 110 }} value={b.floors} onChange={(e) => set(b, { floors: Number(e.target.value) })}>{nums(60).slice(1).map((n) => <option key={n} value={n}>1F～{n}F</option>)}</select></td>
                      <td><select aria-label="屋頂與屋突層" className="select sm" style={{ width: 190 }} value={b.roof || ''} onChange={(e) => set(b, { roof: e.target.value })}>{roofOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td>
                      <td><button className="btn sm danger" onClick={async () => (await del('buildings', b.id, b.name)) && reload()}>刪除</button></td>
                    </>
                  )}
                </tr>
              );
            })}
            {!cfg.buildings.length && <tr><td colSpan={4} className="muted">還沒有棟別</td></tr>}
          </tbody>
        </table>
      </div>
      {canEdit && <AddRow label="新增棟別" onAdd={async (name) => {
        const { error } = await supabase.from('buildings').insert({ project_id: pid, name, basement: 0, floors: 10, roof: 'RF', sort: cfg.buildings.length });
        if (error) alert(error.message); setEditing(true); reload();
      }} />}
    </section>
  );
}

// 每項工作「哪幾層要做」：每棟各自選範圍
function ScopeEditor({ task, buildings, onClose }) {
  const { reload } = useProject();
  const [scope, setScope] = useState(() => ({ ...(task.scope || {}) }));
  const setB = (bid, v) => setScope((s) => { const n = { ...s }; if (v === null) delete n[bid]; else n[bid] = v; return n; });
  const save = async () => { await upd('stage_tasks', task.id, { scope: Object.keys(scope).length ? scope : null, floors: null }); reload(); onClose(); };
  return (
    <div style={{ border: '1px solid var(--line2)', borderRadius: 10, padding: 12, background: 'var(--soft2)' }} className="stack">
      <div className="bold">「{task.name}」哪幾層要做？</div>
      {buildings.map((b) => {
        const floors = buildingFloors(b);
        const s = scope[b.id];
        const mode = !s ? 'all' : s.none ? 'none' : 'range';
        return (
          <div key={b.id} className="row wrap">
            <b style={{ width: 70 }}>{b.name}</b>
            <select aria-label={`${b.name}範圍`} className="select sm" style={{ width: 120 }} value={mode} onChange={(e) => {
              const m = e.target.value;
              setB(b.id, m === 'all' ? null : m === 'none' ? { none: true } : { from: floors.find((f) => f === '1F') || floors[0], to: floors.filter((f) => /^\d+F$/.test(f)).pop() || floors[floors.length - 1] });
            }}>
              <option value="all">全部樓層</option><option value="range">指定範圍</option><option value="none">這棟不用做</option>
            </select>
            {mode === 'range' && (
              <>
                <select aria-label="從" className="select sm" style={{ width: 90 }} value={s.from} onChange={(e) => setB(b.id, { ...s, from: e.target.value })}>{floors.map((f) => <option key={f}>{f}</option>)}</select>
                <span className="muted">到</span>
                <select aria-label="到" className="select sm" style={{ width: 90 }} value={s.to} onChange={(e) => setB(b.id, { ...s, to: e.target.value })}>{floors.map((f) => <option key={f}>{f}</option>)}</select>
              </>
            )}
          </div>
        );
      })}
      <div className="row"><button className="btn sm primary" onClick={save}>儲存</button><button className="btn sm" onClick={onClose}>取消</button></div>
    </div>
  );
}

function StageBlock({ s, editing, canEdit }) {
  const { pid, cfg, reload } = useProject();
  const tasks = cfg.tasks.filter((t) => t.stage_id === s.id);
  const drag = useDragSort(tasks, 'stage_tasks', reload);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [scopeOf, setScopeOf] = useState(null);

  const addTask = async () => {
    if (!name.trim()) return;
    const { error } = await supabase.from('stage_tasks').insert({ project_id: pid, stage_id: s.id, name: name.trim(), sort: tasks.length });
    if (error) alert(error.message); setName(''); reload();
  };
  const setCurrent = async () => {
    await supabase.from('stages').update({ is_current: false }).eq('project_id', pid);
    await upd('stages', s.id, { is_current: true }); reload();
  };

  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 14 }} className="stack">
      <div className="row between wrap">
        {!editing
          ? <div className="bold" style={{ fontSize: 16 }}>{s.name}{s.is_current && <span className="tag navy" style={{ marginLeft: 8 }}>目前階段</span>}</div>
          : <div className="row"><input aria-label="階段名稱" className="input sm" style={{ width: 160 }} defaultValue={s.name} onBlur={(e) => e.target.value !== s.name && upd('stages', s.id, { name: e.target.value }).then(reload)} />
            {!s.is_current && <button className="btn sm" onClick={setCurrent}>設為目前階段</button>}
            <button className="btn sm danger" onClick={async () => (await del('stages', s.id, s.name)) && reload()}>刪除階段</button></div>}
      </div>
      {!editing ? (
        <div className="row wrap" style={{ gap: 8 }}>
          {tasks.map((t, i) => {
            const label = scopeLabel(t, cfg.buildings);
            const d = canEdit ? drag(t) : {};
            return (
              <span key={t.id} {...d} style={{ ...chipStyle, padding: '8px 14px', ...(d.style || {}) }}>
                <b style={{ color: 'var(--navy)' }}>{i + 1}</b>{t.name}{label && <span className="tiny muted">{label}</span>}
              </span>
            );
          })}
          {canEdit && (adding ? (
            <span className="row"><input className="input sm" autoFocus placeholder="工作名稱（Enter 連續新增）" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTask()} /><button className="btn sm primary" onClick={addTask}>新增</button><button className="btn sm" onClick={() => setAdding(false)}>完成</button></span>
          ) : <button className="btn sm dashed" onClick={() => { setAdding(true); setName(''); }}>＋ 加一項工作</button>)}
        </div>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          {tasks.map((t) => (
            <div key={t.id} className="stack" style={{ gap: 6 }}>
              <div className="row wrap">
                <input aria-label="工作名稱" className="input sm" style={{ width: 160 }} defaultValue={t.name} onBlur={(e) => e.target.value && e.target.value !== t.name && upd('stage_tasks', t.id, { name: e.target.value }).then(reload)} />
                <button className="btn sm" style={{ minWidth: 200, justifyContent: 'space-between' }} onClick={() => setScopeOf(scopeOf === t.id ? null : t.id)}>
                  <span>{scopeLabel(t, cfg.buildings) || '全部樓層'}</span><span className="muted">▾</span>
                </button>
                <button className="btn sm danger" onClick={async () => (await del('stage_tasks', t.id, t.name)) && reload()}>刪除</button>
              </div>
              {scopeOf === t.id && <ScopeEditor task={t} buildings={cfg.buildings} onClose={() => setScopeOf(null)} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Stages({ canEdit }) {
  const { pid, cfg, reload } = useProject();
  const [editing, setEditing] = useState(false);
  return (
    <section className="card">
      <Head title="每一層樓要完成哪些工作？" desc="依施工階段列出要做的工作。列好之後，就能在「進度表」用點選的方式追蹤每層樓做到哪裡。拖移工作可以調整順序；按「編輯」可以設定每棟要做哪幾層。" editing={editing} setEditing={setEditing} canEdit={canEdit} />
      <div className="stack pad">
        {cfg.stages.map((s) => <StageBlock key={s.id} s={s} editing={editing} canEdit={canEdit} />)}
        <div className="row between wrap">
          <div className="small muted">工作旁的小字是「哪幾層要做」，沒寫就是全部樓層。不用做的樓層，進度表會顯示灰色、不算進 %。</div>
          {canEdit && <AddStage pid={pid} n={cfg.stages.length} reload={reload} />}
        </div>
      </div>
    </section>
  );
}

function AddStage({ pid, n, reload }) {
  const [open, setOpen] = useState(false); const [v, setV] = useState('');
  if (!open) return <button className="btn dashed" onClick={() => setOpen(true)}>＋ 加一個施工階段</button>;
  return (
    <div className="row">
      <input className="input sm" autoFocus placeholder="例如：基礎開挖階段" value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn sm primary" onClick={async () => { if (!v.trim()) return; await supabase.from('stages').insert({ project_id: pid, name: v.trim(), sort: n }); setV(''); setOpen(false); reload(); }}>新增</button>
      <button className="btn sm" onClick={() => setOpen(false)}>取消</button>
    </div>
  );
}

// ---------- 成員：邀請連結＋QR Code，或輸入帳號 ----------
function InviteLink({ pid, role, label }) {
  const [link, setLink] = useState('');
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const make = async () => {
    const { data, error } = await supabase.rpc('create_invite', { p: pid, invite_role: role });
    if (error) { alert(error.message); return; }
    const url = `${window.location.origin}${window.location.pathname}#/join/${data}`;
    setLink(url); setQr(await QRCode.toDataURL(url, { width: 220, margin: 1 }));
  };
  const copy = async () => { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 14, flex: '1 1 280px' }} className="stack">
      <div className="row between"><b>{label}</b><button className="btn sm soft" onClick={make}>{link ? '重新產生' : '產生邀請連結'}</button></div>
      {link && (
        <div className="row wrap" style={{ alignItems: 'flex-start' }}>
          <img src={qr} alt="邀請 QR Code" style={{ width: 140, height: 140, borderRadius: 8, border: '1px solid var(--line)' }} />
          <div className="stack grow" style={{ gap: 8, minWidth: 160 }}>
            <div className="tiny muted" style={{ wordBreak: 'break-all' }}>{link}</div>
            <button className="btn sm primary" onClick={copy}>{copied ? '已複製' : '複製連結'}</button>
            <a className="btn sm" href={qr} download={`邀請_${label}.png`}>下載 QR Code</a>
            <div className="tiny muted">14 天內有效。重新產生後，舊連結就不能用。</div>
          </div>
        </div>
      )}
    </div>
  );
}

function Members({ isOwner }) {
  const { pid } = useProject();
  const [list, setList] = useState([]);
  const [account, setAccount] = useState(''); const [role, setRole] = useState('editor'); const [msg, setMsg] = useState('');
  const load = () => supabase.rpc('list_members', { p: pid }).then(({ data }) => setList(data || []));
  useEffect(() => { load(); }, [pid]);
  const invite = async () => {
    const target = toEmail(account);
    if (!target) { setMsg('請輸入正確的帳號'); return; }
    const { data, error } = await supabase.rpc('add_member', { p: pid, member_email: target, member_role: role });
    setMsg(error ? error.message : data === 'ok' ? `已加入 ${account}` : data); if (data === 'ok') { setAccount(''); load(); }
  };
  const R = { owner: '建立者', editor: '可記錄', viewer: '只能看' };
  return (
    <section className="card">
      <div className="sec-head"><div className="title">成員（{list.length}）</div></div>
      <div className="pad row wrap" style={{ gap: 8 }}>
        {list.map((m) => <span key={m.user_id} style={chipStyle}>{m.email}<span className="tiny muted">{R[m.role]}</span></span>)}
      </div>
      {isOwner && (
        <div className="stack pad" style={{ gap: 12, paddingTop: 0 }}>
          <div className="small muted">把連結傳到 LINE，或讓對方用手機掃 QR Code。對方建立帳號後會自動加入這個案場。</div>
          <div className="row wrap" style={{ alignItems: 'stretch', gap: 12 }}>
            <InviteLink pid={pid} role="editor" label="可記錄" />
            <InviteLink pid={pid} role="viewer" label="只能看" />
          </div>
          <details>
            <summary className="small" style={{ cursor: 'pointer', color: 'var(--navy)' }}>對方已經有帳號？直接輸入帳號加入</summary>
            <div className="row wrap" style={{ marginTop: 8 }}>
              <input className="input sm grow" placeholder="對方的帳號" value={account} onChange={(e) => setAccount(e.target.value)} />
              <select className="select sm" style={{ width: 110 }} value={role} onChange={(e) => setRole(e.target.value)}><option value="editor">可記錄</option><option value="viewer">只能看</option></select>
              <button className="btn sm primary" onClick={invite}>加入</button>
            </div>
            {msg && <div className="small muted" style={{ marginTop: 6 }}>{msg}</div>}
          </details>
        </div>
      )}
    </section>
  );
}


// 刪除整個案場：要輸入「刪除」兩個字才按得下去
async function removeProjectPhotos(pid) {
  const bucket = supabase.storage.from('photos');
  const listAll = async (path) => {
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await bucket.list(path, { limit: 1000, offset });
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  };
  const top = await listAll(pid);
  const folders = top.filter((x) => !x.id); // 依日期分的資料夾
  const files = top.filter((x) => x.id).map((x) => `${pid}/${x.name}`);
  for (const f of folders) (await listAll(`${pid}/${f.name}`)).filter((x) => x.id).forEach((x) => files.push(`${pid}/${f.name}/${x.name}`));
  for (let i = 0; i < files.length; i += 100) {
    const { error } = await bucket.remove(files.slice(i, i + 100));
    if (error) throw error;
  }
  return files.length;
}

function DeleteProject({ project }) {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const ok = text.trim() === '刪除';
  const run = async () => {
    if (!ok) return;
    setBusy(true); setMsg('正在刪除照片…');
    try {
      await removeProjectPhotos(project.id);
      setMsg('正在刪除資料…');
      const { data, error } = await supabase.rpc('delete_project', { p: project.id, confirm_text: '刪除' });
      if (error) throw error;
      if (data !== 'ok') throw new Error(data);
      localStorage.removeItem(`cfg:${project.id}`);
      if (localStorage.getItem('last-project') === project.id) localStorage.removeItem('last-project');
      nav('/projects', { replace: true });
    } catch (e) { setMsg(`刪除失敗：${e.message}`); setBusy(false); }
  };
  return (
    <section className="danger-zone">
      <div className="sec-head">
        <div>
          <div className="title" style={{ color: 'var(--red)' }}>刪除這個案場</div>
          <div className="small muted" style={{ marginTop: 4 }}>所有記錄、照片、日報、物料、進度和成員都會一起刪除，無法復原。</div>
        </div>
        {!open && <button className="btn danger" onClick={() => setOpen(true)}>刪除案場…</button>}
      </div>
      {open && (
        <div className="pad stack" style={{ gap: 10, maxWidth: 520 }}>
          <label className="label">確定要刪除「{project.name}」的話，請在下面輸入「刪除」兩個字
            <input className="input" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="刪除" disabled={busy} />
          </label>
          <div className="row">
            <button className="btn danger solid" disabled={!ok || busy} onClick={run}>{busy ? '刪除中…' : '永久刪除這個案場'}</button>
            <button className="btn" disabled={busy} onClick={() => { setOpen(false); setText(''); setMsg(''); }}>取消</button>
          </div>
          {msg && <div className={msg.startsWith('刪除失敗') ? 'error' : 'small muted'}>{msg}</div>}
        </div>
      )}
    </section>
  );
}

export default function Settings() {
  const { cfg, reload } = useProject();
  const canEdit = cfg.role !== 'viewer';
  const p = cfg.project;
  const save = async (patch) => { const { error } = await supabase.from('projects').update(patch).eq('id', p.id); if (error) alert(error.message); await reload(); };
  return (
    <DeskPage sub="案場設定" title={p.name}>
      <section className="card pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <label className="label">案場名稱<input className="input" disabled={!canEdit} defaultValue={p.name} onBlur={(e) => e.target.value && e.target.value !== p.name && save({ name: e.target.value })} /></label>
        <label className="label">開工日<input className="input" type="date" disabled={!canEdit} defaultValue={p.start_date || ''} onChange={(e) => save({ start_date: e.target.value || null })} /></label>
        <label className="label">預計完工日<input className="input" type="date" disabled={!canEdit} defaultValue={p.end_date || ''} onChange={(e) => save({ end_date: e.target.value || null })} /></label>
      </section>
      <div className="pair">
        <CompanyCard canEdit={canEdit} save={save} />
        <LocationCard canEdit={canEdit} save={save} />
      </div>
      <Buildings canEdit={canEdit} />
      <Stages canEdit={canEdit} />
      <TradesVendors canEdit={canEdit} />
      <SimpleList title="材料廠商" table="vendors" items={sortBy(cfg.vendors.filter((v) => !v.trade_id))} canEdit={canEdit} />
      <MaterialList items={cfg.materials} canEdit={canEdit} />
      <Members isOwner={cfg.role === 'owner'} />
      <BackupCard />
      {cfg.role === 'owner' && <DeleteProject project={p} />}
    </DeskPage>
  );
}
