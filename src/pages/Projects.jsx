import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

// 案場清單：選一個進入，或新增案場
export default function Projects({ autoOpen = false }) {
  const [list, setList] = useState(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const nav = useNavigate();

  useEffect(() => {
    supabase.from('projects').select('id,name').order('created_at').then(({ data, error }) => {
      if (error) setErr(error.message);
      setList(data || []);
    });
  }, []);

  const last = localStorage.getItem('last-project');
  if (autoOpen && list && last && list.some((p) => p.id === last)) return <Navigate to={`/p/${last}`} replace />;
  if (autoOpen && list && list.length === 1) return <Navigate to={`/p/${list[0].id}`} replace />;

  const open = (id) => { localStorage.setItem('last-project', id); nav(`/p/${id}`); };

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    const { data, error } = await supabase.from('projects').insert({ name: name.trim() }).select().single();
    if (error) { setErr(error.message); return; }
    // 預設工種與兩個施工階段，之後可在案場設定修改
    const trades = ['水電', '泥作', '油漆', '防水', '磁磚', '木工', '鋼筋', '模板', '混凝土', '鷹架', '雜工', '清潔'];
    await supabase.from('trades').insert(trades.map((t, i) => ({ project_id: data.id, name: t, sort: i })));
    const { data: st } = await supabase.from('stages').insert([
      { project_id: data.id, name: '結構體階段', sort: 0, is_current: false },
      { project_id: data.id, name: '裝修階段', sort: 1, is_current: true }
    ]).select();
    if (st) {
      const s1 = st.find((s) => s.sort === 0).id; const s2 = st.find((s) => s.sort === 1).id;
      const t1 = ['放樣', '鋼筋', '模板', '灌漿', '拆模'].map((n, i) => ({ project_id: data.id, stage_id: s1, name: n, sort: i }));
      const t2 = ['水電配管', '粉刷', '磁磚', '天花板', '油漆'].map((n, i) => ({ project_id: data.id, stage_id: s2, name: n, sort: i }));
      await supabase.from('stage_tasks').insert([...t1, ...t2]);
    }
    localStorage.setItem('last-project', data.id);
    nav(`/p/${data.id}/settings`);
  };

  return (
    <div className="m-shell">
      <header className="m-head"><div className="grow"><div className="tiny muted">工地日誌</div><div className="title">選擇案場</div></div>
        <button className="link" onClick={() => supabase.auth.signOut()}>登出</button></header>
      <main className="m-body">
        {err && <div className="error">{err}</div>}
        {list === null && <div className="spinner">讀取中…</div>}
        {list?.map((p) => (
          <button key={p.id} className="entry" style={{ textAlign: 'left' }} onClick={() => open(p.id)}>
            <div className="grow title" style={{ fontSize: 16 }}>{p.name}</div><span className="muted">›</span>
          </button>
        ))}
        {list && !list.length && <div className="muted small">還沒有案場。新增一個，或請案場建立者用你的 Email 邀請你。</div>}
        <form className="card pad stack" onSubmit={create}>
          <div className="bold">新增案場</div>
          <input className="input" placeholder="案場名稱" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn primary">建立並前往設定</button>
        </form>
      </main>
    </div>
  );
}
