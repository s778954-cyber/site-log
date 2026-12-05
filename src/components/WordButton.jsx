import { useState } from 'react';
import { downloadWord } from '../lib/report';

// 下載 Word：要把照片一張張包進檔案，照片多時要等幾秒
export default function WordButton({ target, filename }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async () => {
    setBusy(true); setErr('');
    try { await downloadWord(target.current, filename); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <>
      <button className="btn" disabled={busy} onClick={run}>{busy ? '整理照片中…' : '下載 Word'}</button>
      {err && <span className="small" style={{ color: 'var(--red)' }}>{err}</span>}
    </>
  );
}
