import { useState } from 'react';
import { signIn, signUp } from '../lib/auth';

export default function Login() {
  const [mode, setMode] = useState(() => (localStorage.getItem('pending-join') || /#\/join\//.test(window.location.hash) ? 'signup' : 'login'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setMsg('');
    if (mode === 'signup' && password !== password2) { setMsg('兩次輸入的密碼不一樣'); return; }
    setBusy(true);
    try {
      if (mode === 'login') await signIn(username, password);
      else await signUp(username, password);
    } catch (err) { setMsg(err.message); }
    setBusy(false);
  };

  return (
    <div className="m-shell" style={{ justifyContent: 'center' }}>
      <form className="m-body" style={{ flex: 'none', padding: 24 }} onSubmit={submit}>
        <div>
          <div className="muted small">工地日誌</div>
          <h1 style={{ fontSize: 26 }}>{mode === 'login' ? '登入' : '建立帳號'}</h1>
        </div>
        <label className="label">帳號
          <input className="input" autoComplete="username" autoCapitalize="none" placeholder="中文或英文，2～20 個字" required value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label className="label">密碼
          <input className="input" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required placeholder="至少 6 個字" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {mode === 'signup' && (
          <label className="label">再輸入一次密碼
            <input className="input" type="password" autoComplete="new-password" minLength={6} required value={password2} onChange={(e) => setPassword2(e.target.value)} />
          </label>
        )}
        {localStorage.getItem('pending-join') && <div className="banner">你收到一個案場邀請。登入或建立帳號後，就會自動加入。</div>}
        {msg && <div className="error">{msg}</div>}
        <button className="btn primary big" disabled={busy}>{busy ? '請稍候…' : mode === 'login' ? '登入' : '建立帳號並登入'}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setMsg(''); }}>
          {mode === 'login' ? '還沒有帳號？建立帳號' : '已經有帳號？登入'}
        </button>
        {mode === 'login' && <div className="tiny muted" style={{ textAlign: 'center' }}>忘記密碼請聯絡系統管理者重設</div>}
      </form>
    </div>
  );
}
