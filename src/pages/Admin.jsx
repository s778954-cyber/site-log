import { useEffect, useState } from 'react';
import { adminList, adminReset } from '../lib/auth';
import { fmtShort } from '../lib/dates';
import { DeskPage } from '../components/Shell';

// 系統管理：只有系統管理者看得到，可以幫任何人重設密碼
export default function Admin() {
  const [users, setUsers] = useState(null);
  const [err, setErr] = useState('');
  const [pw, setPw] = useState({});
  const [done, setDone] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => { adminList().then((d) => setUsers(d.users)).catch((e) => setErr(e.message)); }, []);

  const reset = async (u) => {
    setErr(''); setDone('');
    try { await adminReset(u.id, pw[u.id] || ''); setDone(`已把「${u.username}」的密碼改成：${pw[u.id]}`); setPw({ ...pw, [u.id]: '' }); }
    catch (e) { setErr(e.message); }
  };

  const shown = (users || []).filter((u) => !q || u.username.includes(q));

  return (
    <DeskPage sub="系統管理" title="帳號管理" actions={<input className="input sm" style={{ width: 200 }} placeholder="搜尋帳號" value={q} onChange={(e) => setQ(e.target.value)} />}>
      {err && <div className="error">{err}</div>}
      {done && <div className="banner">{done}（請把新密碼告訴對方）</div>}
      {users === null && !err ? <div className="spinner">讀取中…</div> : (
        <div className="card table-wrap">
          <table className="t" style={{ minWidth: 640 }}>
            <thead><tr><th>帳號</th><th>建立日期</th><th>最近登入</th><th>重設密碼</th></tr></thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id}>
                  <td><b>{u.username}</b></td>
                  <td className="muted">{u.created_at ? fmtShort(u.created_at.slice(0, 10)) : '—'}</td>
                  <td className="muted">{u.last_sign_in_at ? fmtShort(u.last_sign_in_at.slice(0, 10)) : '還沒登入過'}</td>
                  <td><div className="row">
                    <input aria-label={`${u.username}的新密碼`} className="input sm" style={{ width: 150 }} placeholder="新密碼（6 字以上）" value={pw[u.id] || ''} onChange={(e) => setPw({ ...pw, [u.id]: e.target.value })} />
                    <button className="btn sm soft" disabled={(pw[u.id] || '').length < 6} onClick={() => reset(u)}>重設</button>
                  </div></td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={4} className="empty">沒有帳號</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </DeskPage>
  );
}
