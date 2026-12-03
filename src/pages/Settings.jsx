import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useProject } from '../lib/data';
import { toEmail } from '../lib/auth';
import { DeskPage } from '../components/Shell';

async function upd(table, id, patch) { const { error } = await supabase.from(table).update(patch).eq('id', id); if (error) alert(error.message); }
async function del(table, id, name) {
  if (!confirm(`確定刪除「${name}」？`)) return false;
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) { alert(error.message); return false; }
  return true;
}

// 區塊標題：右邊一個「編輯／完成」
function Head({ title, desc, editing, setEditing, canEdit }) {
  return (
    <div className="sec-head" style={{ alignItems: 'flex-start' }}>
      <div><div className="title">{title}</div>{desc && <div className="small muted" style={{ marginTop: 4 }}>{desc}</div>}</div>
      {canEdit && <button className="link" onClick={() => setEditing(!editing)}>{editing ? '完成' : '編輯'}</button>}
    </div>
  );
}

function AddRow({ label, onAdd, extra }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState('');
  const [x, setX] = useState('');
  const submit = async () => { if (!v.trim()) return; await onAdd(v.trim(), x.trim()); setV(''); setX(''); setOpen(false); };
  if (!open) return <div style={{ padding: '10px 14px' }}><button className="btn dashed" style={{ width: '100%' }} onClick={() => setOpen(true)}>＋ {label}</button></div>;
  return (
    <div className="row" style={{ padding: '10px 14px' }}>
      <input className="input sm grow" autoFocus placeholder="名稱" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
      {extra && <input className="input sm" style={{ width: 100 }} placeholder={extra} value={x} onChange={(e) => setX(e.target.value)} />}
      <button className="btn sm primary" onClick={submit}>新增</button>
      <button className="btn sm" onClick={() => setOpen(false)}>取消</button>
    </div>
  );
}

// 工種、材料、廠商共用的清單
function ListSection({ title, table, items, extraKey, extraLabel, numberKey, numberLabel, canEdit }) {
  const { pid, reload } = useProject();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});
  const val = (it, k) => (draft[it.id]?.[k] ?? it[k] ?? '');
  const change = (it, k, v) => setDraft({ ...draft, [it.id]: { ...draft[it.id], [k]: v } });
  const commit = async (it, k) => {
    const v = draft[it.id]?.[k]; if (v === undefined || v === it[k]) return;
    await upd(table, it.id, { [k]: k === numberKey ? (v === '' ? null : Number(v)) : v }); reload();
  };
  return (
    <section className="card">
      <Head title={title} editing={editing} setEditing={setEditing} canEdit={canEdit} />
      <table className="t">
        <tbody>
          {items.map((it) => (
            <tr key={it.id}>
              {!editing ? (
                <td>{it.name}{extraKey && <span className="small muted">　／{it[extraKey]}</span>}{numberKey && it[numberKey] != null && <span className="tiny muted">　{numberLabel} {it[numberKey]}</span>}</td>
              ) : (
                <td>
                  <div className="row">
                    <input aria-label="名稱" className="input sm grow" value={val(it, 'name')} onChange={(e) => change(it, 'name', e.target.value)} onBlur={() => commit(it, 'name')} />
                    {extraKey && <input aria-label={extraLabel} className="input sm" style={{ width: 70 }} value={val(it, extraKey)} onChange={(e) => change(it, extraKey, e.target.value)} onBlur={() => commit(it, extraKey)} />}
                    {numberKey && <input aria-label={numberLabel} placeholder={numberLabel} className="input sm" style={{ width: 90 }} inputMode="decimal" value={val(it, numberKey)} onChange={(e) => change(it, numberKey, e.target.value)} onBlur={() => commit(it, numberKey)} />}
                    <button className="btn sm danger" onClick={async () => (await del(table, it.id, it.name)) && reload()}>刪除</button>
                  </div>
                </td>
              )}
            </tr>
          ))}
          {!items.length && <tr><td className="muted">還沒有項目</td></tr>}
        </tbody>
      </table>
      {canEdit && <AddRow label={`新增${title}`} extra={extraKey ? extraLabel : null} onAdd={async (name, x) => {
        const row = { project_id: pid, name }; if (extraKey) row[extraKey] = x || '個';
        if (table === 'trades') row.sort = items.length;
        const { error } = await supabase.from(table).insert(row); if (error) alert(error.message); reload();
      }} />}
    </section>
  );
}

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
          <thead><tr><th>棟別</th><th>地下層</th><th>地上層</th><th>屋突層</th>{editing && <th />}</tr></thead>
          <tbody>
            {cfg.buildings.map((b) => (
              <tr key={b.id}>
                {!editing ? (
                  <>
                    <td style={{ fontSize: 18, fontWeight: 700 }}>{b.name}</td>
                    <td>{b.basement ? `B${b.basement}` : '無'}</td>
                    <td>{b.floors}F</td>
                    <td>{b.roof || '無'}</td>
                  </>
                ) : (
                  <>
                    <td><input aria-label="棟名" className="input sm" style={{ width: 110 }} defaultValue={b.name} onBlur={(e) => e.target.value !== b.name && set(b, { name: e.target.value })} /></td>
                    <td><select aria-label="地下層" className="select sm" style={{ width: 90 }} value={b.basement} onChange={(e) => set(b, { basement: Number(e.target.value) })}>{nums(8).map((n) => <option key={n} value={n}>{n ? `B${n}` : '無'}</option>)}</select></td>
                    <td><select aria-label="地上層" className="select sm" style={{ width: 90 }} value={b.floors} onChange={(e) => set(b, { floors: Number(e.target.value) })}>{nums(60).slice(1).map((n) => <option key={n} value={n}>{n}F</option>)}</select></td>
                    <td><input aria-label="屋突層" className="input sm" style={{ width: 120 }} placeholder="例如 R1,RF" defaultValue={b.roof} onBlur={(e) => e.target.value !== b.roof && set(b, { roof: e.target.value })} /></td>
                    <td><button className="btn sm danger" onClick={async () => (await del('buildings', b.id, b.name)) && reload()}>刪除</button></td>
                  </>
                )}
              </tr>
            ))}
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

function Stages({ canEdit }) {
  const { pid, cfg, reload } = useProject();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(null);
  const [name, setName] = useState('');
  const addTask = async (stageId) => {
    if (!name.trim()) return;
    const n = cfg.tasks.filter((t) => t.stage_id === stageId).length;
    const { error } = await supabase.from('stage_tasks').insert({ project_id: pid, stage_id: stageId, name: name.trim(), sort: n });
    if (error) alert(error.message); setName(''); setAdding(null); reload();
  };
  const setCurrent = async (s) => {
    await supabase.from('stages').update({ is_current: false }).eq('project_id', pid);
    await upd('stages', s.id, { is_current: true }); reload();
  };
  return (
    <section className="card">
      <Head title="每一層樓要完成哪些工作？" desc="依施工階段列出要做的工作，每項可以設定哪幾層要做。列好之後，就能在「進度表」用點選的方式追蹤每層樓做到哪裡。" editing={editing} setEditing={setEditing} canEdit={canEdit} />
      <div className="stack pad">
        {cfg.stages.map((s) => {
          const tasks = cfg.tasks.filter((t) => t.stage_id === s.id);
          return (
            <div key={s.id} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 14 }} className="stack">
              <div className="row between wrap">
                {!editing
                  ? <div className="bold" style={{ fontSize: 16 }}>{s.name}{s.is_current && <span className="tag navy" style={{ marginLeft: 8 }}>目前階段</span>}</div>
                  : <div className="row"><input aria-label="階段名稱" className="input sm" style={{ width: 160 }} defaultValue={s.name} onBlur={(e) => e.target.value !== s.name && upd('stages', s.id, { name: e.target.value }).then(reload)} />
                    {!s.is_current && <button className="btn sm" onClick={() => setCurrent(s)}>設為目前階段</button>}
                    <button className="btn sm danger" onClick={async () => (await del('stages', s.id, s.name)) && reload()}>刪除階段</button></div>}
              </div>
              {!editing ? (
                <div className="row wrap">
                  {tasks.map((t, i) => (
                    <span key={t.id} className="row" style={{ background: 'var(--soft)', borderRadius: 10, padding: '8px 14px', gap: 8, alignItems: 'baseline' }}>
                      <b style={{ color: 'var(--navy)' }}>{i + 1}</b>{t.name}{t.floors && <span className="tiny muted">{t.floors}</span>}
                    </span>
                  ))}
                  {canEdit && (adding === s.id ? (
                    <span className="row"><input className="input sm" autoFocus placeholder="工作名稱" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTask(s.id)} /><button className="btn sm primary" onClick={() => addTask(s.id)}>新增</button><button className="btn sm" onClick={() => setAdding(null)}>取消</button></span>
                  ) : <button className="btn sm dashed" onClick={() => { setAdding(s.id); setName(''); }}>＋ 加一項工作</button>)}
                </div>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  {tasks.map((t) => (
                    <div key={t.id} className="row wrap">
                      <input aria-label="工作名稱" className="input sm" style={{ width: 160 }} defaultValue={t.name} onBlur={(e) => e.target.value !== t.name && upd('stage_tasks', t.id, { name: e.target.value }).then(reload)} />
                      <input aria-label="哪幾層要做" className="input sm" style={{ width: 220 }} placeholder="全部樓層（或填 1F~15F、RF）" defaultValue={t.floors || ''} onBlur={(e) => e.target.value !== (t.floors || '') && upd('stage_tasks', t.id, { floors: e.target.value || null }).then(reload)} />
                      <button className="btn sm danger" onClick={async () => (await del('stage_tasks', t.id, t.name)) && reload()}>刪除</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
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

function Members({ isOwner }) {
  const { pid } = useProject();
  const [list, setList] = useState([]);
  const [email, setEmail] = useState(''); const [role, setRole] = useState('editor'); const [msg, setMsg] = useState('');
  const load = () => supabase.rpc('list_members', { p: pid }).then(({ data }) => setList(data || []));
  useEffect(() => { load(); }, [pid]);
  const invite = async () => {
    const target = toEmail(email);
    if (!target) { setMsg('請輸入正確的帳號'); return; }
    const { data, error } = await supabase.rpc('add_member', { p: pid, member_email: target, member_role: role });
    setMsg(error ? error.message : data === 'ok' ? `已加入 ${email}` : data); if (data === 'ok') { setEmail(''); load(); }
  };
  const R = { owner: '建立者', editor: '可記錄', viewer: '只能看' };
  return (
    <section className="card">
      <div className="sec-head"><div className="title">成員</div></div>
      <table className="t"><tbody>{list.map((m) => <tr key={m.user_id}><td>{m.email}</td><td className="muted">{R[m.role]}</td></tr>)}</tbody></table>
      {isOwner && (
        <div className="stack pad" style={{ gap: 8 }}>
          <div className="row wrap">
            <input className="input sm grow" placeholder="對方的帳號" value={email} onChange={(e) => setEmail(e.target.value)} />
            <select className="select sm" style={{ width: 110 }} value={role} onChange={(e) => setRole(e.target.value)}><option value="editor">可記錄</option><option value="viewer">只能看</option></select>
            <button className="btn sm primary" onClick={invite}>邀請</button>
          </div>
          {msg && <div className="small muted">{msg}</div>}
          <div className="tiny muted">對方要先用這個網址建立帳號，才能被邀請。</div>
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
  return (
    <DeskPage sub="案場設定" title={p.name}>
      <section className="card pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        <label className="label">案場名稱<input className="input" disabled={!canEdit} defaultValue={p.name} onBlur={(e) => e.target.value && e.target.value !== p.name && save({ name: e.target.value })} /></label>
        <label className="label">開工日<input className="input" type="date" disabled={!canEdit} defaultValue={p.start_date || ''} onBlur={(e) => save({ start_date: e.target.value || null })} /></label>
        <label className="label">預計完工日<input className="input" type="date" disabled={!canEdit} defaultValue={p.end_date || ''} onBlur={(e) => save({ end_date: e.target.value || null })} /></label>
      </section>
      <Buildings canEdit={canEdit} />
      <Stages canEdit={canEdit} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20, alignItems: 'start' }}>
        <ListSection title="工種" table="trades" items={cfg.trades} canEdit={canEdit} />
        <ListSection title="材料" table="materials" items={cfg.materials} extraKey="unit" extraLabel="單位" numberKey="safety_stock" numberLabel="安全庫存" canEdit={canEdit} />
        <ListSection title="廠商" table="vendors" items={cfg.vendors} canEdit={canEdit} />
      </div>
      <Members isOwner={cfg.role === 'owner'} />
    </DeskPage>
  );
}
