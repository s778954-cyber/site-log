import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { supabase } from '../lib/supabase';
import { useProject } from '../lib/data';
import { toEmail } from '../lib/auth';
import { buildingFloors, ROOF_OPTIONS, roofLabel, scopeLabel } from '../lib/floors';
import { useDragSort } from '../lib/dragSort';
import { unitHint } from '../lib/units';
import { DeskPage } from '../components/Shell';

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
    <section className="card">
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
      {canEdit && <AddRow label={`新增${title}`} onAdd={async (name) => {
        const { error } = await supabase.from(table).insert({ project_id: pid, name, sort: items.length }); if (error) alert(error.message); reload();
      }} />}
    </section>
  );
}

// ---------- 材料：單位、小單位換算、安全庫存 ----------
function MaterialList({ items, canEdit }) {
  const { pid, reload } = useProject();
  const [editing, setEditing] = useState(false);
  const set = (it, k, v) => upd('materials', it.id, { [k]: v }).then(reload);
  const num = (v) => (v === '' ? null : Number(v));
  return (
    <section className="card">
      <Head title={`材料（${items.length}）`} editing={editing} setEditing={setEditing} canEdit={canEdit} />
      {!editing ? (
        <div className="pad row wrap" style={{ gap: 8 }}>
          {items.map((m) => (
            <span key={m.id} style={chipStyle}>{m.name}<span className="tiny muted">／{m.unit}{unitHint(m) && `，${unitHint(m)}`}</span></span>
          ))}
          {!items.length && <span className="muted">還沒有項目</span>}
        </div>
      ) : (
        <div className="table-wrap"><table className="t" style={{ minWidth: 620 }}>
          <thead><tr><th>名稱</th><th>單位</th><th>小單位</th><th>1 單位約幾個</th><th>安全庫存</th><th /></tr></thead>
          <tbody>
            {items.map((m) => (
              <tr key={m.id}>
                <td><input aria-label="名稱" className="input sm" style={{ width: 110 }} defaultValue={m.name} onBlur={(e) => e.target.value && e.target.value !== m.name && set(m, 'name', e.target.value)} /></td>
                <td><input aria-label="單位" className="input sm" style={{ width: 60 }} defaultValue={m.unit} onBlur={(e) => e.target.value && e.target.value !== m.unit && set(m, 'unit', e.target.value)} /></td>
                <td><input aria-label="小單位" className="input sm" style={{ width: 60 }} placeholder="例：片" defaultValue={m.sub_unit || ''} onBlur={(e) => e.target.value !== (m.sub_unit || '') && set(m, 'sub_unit', e.target.value || null)} /></td>
                <td><input aria-label="每單位數量" className="input sm" style={{ width: 80 }} inputMode="decimal" placeholder="例：40" defaultValue={m.per_unit ?? ''} onBlur={(e) => String(m.per_unit ?? '') !== e.target.value && set(m, 'per_unit', num(e.target.value))} /></td>
                <td><input aria-label="安全庫存" className="input sm" style={{ width: 80 }} inputMode="decimal" defaultValue={m.safety_stock ?? ''} onBlur={(e) => String(m.safety_stock ?? '') !== e.target.value && set(m, 'safety_stock', num(e.target.value))} /></td>
                <td><button className="btn sm danger" onClick={async () => (await del('materials', m.id, m.name)) && reload()}>刪除</button></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {editing && <div className="tiny muted" style={{ padding: '8px 16px' }}>像二丁掛、磁磚這種「1 箱有幾片」的材料，填小單位「片」和大約片數；每批進場可以再改實際片數。水泥這類不用填。</div>}
      {canEdit && <AddRow label="新增材料" onAdd={async (name) => {
        const { error } = await supabase.from('materials').insert({ project_id: pid, name, unit: '個' }); if (error) alert(error.message); setEditing(true); reload();
      }} />}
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

export default function Settings() {
  const { cfg, reload } = useProject();
  const canEdit = cfg.role !== 'viewer';
  const p = cfg.project;
  const save = async (patch) => { const { error } = await supabase.from('projects').update(patch).eq('id', p.id); if (error) alert(error.message); reload(); };
  const sortBy = (list) => list.slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  return (
    <DeskPage sub="案場設定" title={p.name}>
      <section className="card pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <label className="label">案場名稱<input className="input" disabled={!canEdit} defaultValue={p.name} onBlur={(e) => e.target.value && e.target.value !== p.name && save({ name: e.target.value })} /></label>
        <label className="label">開工日<input className="input" type="date" disabled={!canEdit} defaultValue={p.start_date || ''} onBlur={(e) => save({ start_date: e.target.value || null })} /></label>
        <label className="label">預計完工日<input className="input" type="date" disabled={!canEdit} defaultValue={p.end_date || ''} onBlur={(e) => save({ end_date: e.target.value || null })} /></label>
      </section>
      <Buildings canEdit={canEdit} />
      <Stages canEdit={canEdit} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20, alignItems: 'start' }}>
        <SimpleList title="工種" table="trades" items={sortBy(cfg.trades)} canEdit={canEdit} />
        <MaterialList items={cfg.materials} canEdit={canEdit} />
        <SimpleList title="廠商" table="vendors" items={sortBy(cfg.vendors)} canEdit={canEdit} />
      </div>
      <Members isOwner={cfg.role === 'owner'} />
    </DeskPage>
  );
}
