import { useState } from 'react';
import { supabase } from '../lib/supabase';

export default function Login() {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg('');
    const fn = mode === 'login' ? supabase.auth.signInWithPassword : supabase.auth.signUp;
    const { data, error } = await fn.call(supabase.auth, { email, password });
    if (error) setMsg(error.message);
    else if (mode === 'signup' && !data.session) setMsg('註冊成功，請到信箱點確認信後再登入。');
    setBusy(false);
  };

  return (
    <div className="m-shell" style={{ justifyContent: 'center' }}>
      <form className="m-body" style={{ flex: 'none', padding: 24 }} onSubmit={submit}>
        <div>
          <div className="muted small">工地日誌</div>
          <h1 style={{ fontSize: 26 }}>{mode === 'login' ? '登入' : '註冊帳號'}</h1>
        </div>
        <label className="label">Email<input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="label">密碼<input className="input" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {msg && <div className={msg.includes('成功') ? 'banner' : 'error'}>{msg}</div>}
        <button className="btn primary big" disabled={busy}>{mode === 'login' ? '登入' : '註冊'}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setMsg(''); }}>
          {mode === 'login' ? '還沒有帳號？註冊' : '已經有帳號？登入'}
        </button>
      </form>
    </div>
  );
}
