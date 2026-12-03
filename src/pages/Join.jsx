import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';

// 打開邀請連結：顯示案場名稱，按一下加入
export default function Join() {
  const { token } = useParams();
  const nav = useNavigate();
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    localStorage.removeItem('pending-join');
    supabase.rpc('invite_info', { t: token }).then(({ data, error }) => {
      if (error) setErr(error.message);
      else if (!data?.length) setErr('邀請連結無效，請向案場建立者要新的連結');
      else if (data[0].expired) setErr('邀請連結已過期，請向案場建立者要新的連結');
      else setInfo(data[0]);
    });
  }, [token]);

  const join = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('join_project', { t: token });
    if (error) { setErr(error.message); setBusy(false); return; }
    localStorage.setItem('last-project', data);
    nav(`/p/${data}`, { replace: true });
  };

  return (
    <div className="m-shell" style={{ justifyContent: 'center' }}>
      <div className="m-body" style={{ flex: 'none', padding: 24 }}>
        <div className="muted small">工地日誌</div>
        <h1 style={{ fontSize: 24 }}>加入案場</h1>
        {err && <div className="error">{err}</div>}
        {!err && !info && <div className="spinner">讀取中…</div>}
        {info && (
          <>
            <div className="card pad stack" style={{ gap: 6 }}>
              <div className="small muted">你被邀請加入</div>
              <div className="title">{info.project_name}</div>
              <div className="small muted">權限：{info.role === 'viewer' ? '只能看' : '可記錄'}</div>
            </div>
            <button className="btn primary big" disabled={busy} onClick={join}>加入案場</button>
          </>
        )}
        <button className="link" onClick={() => nav('/projects')}>回到我的案場</button>
      </div>
    </div>
  );
}
