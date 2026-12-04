import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useProject } from '../lib/data';
import { usePending } from '../lib/offline';

export function useIsMobile() {
  const q = '(max-width: 899px)';
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const fn = () => setM(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  return m;
}

const IconHome = () => (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 21V9l8-5 8 5v12" /><path d="M9 21v-6h6v6" /></svg>);
const IconBox = () => (<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 7l9-4 9 4-9 4z" /><path d="M3 7v10l9 4 9-4V7" /></svg>);

export function PendingBanner() {
  const { count, error } = usePending();
  if (!count) return null;
  return (
    <div className="banner">
      {navigator.onLine ? `正在上傳 ${count} 筆記錄…` : `目前沒有網路，${count} 筆記錄已存在手機裡，有訊號會自動上傳`}
      {error && navigator.onLine && <div className="tiny" style={{ marginTop: 4 }}>上傳失敗：{error}（稍後會再試）</div>}
    </div>
  );
}

// 手機版外框：上方標題、下方「巡場記錄／材料進場」
export function MobileShell({ title, sub, left, right, action, children, tabs = true }) {
  const { pid } = useProject();
  return (
    <div className="m-shell">
      <header className="m-head">
        {left}
        <div className="grow">
          {sub && <div className="small muted">{sub}</div>}
          <div className="title" style={{ fontSize: 18 }}>{title}</div>
        </div>
        {right}
      </header>
      <main className="m-body">{children}</main>
      {(action || tabs) && (
        <div className="m-foot">
          {action && <div className="m-action">{action}</div>}
          {tabs && (
            <nav className="m-tabs">
              <NavLink to={`/p/${pid}/patrol`} className={({ isActive }) => (isActive ? 'on' : '')}><IconHome />巡場記錄</NavLink>
              <NavLink to={`/p/${pid}/material-in`} className={({ isActive }) => (isActive ? 'on' : '')}><IconBox />材料</NavLink>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}

export function BackButton({ to }) {
  const nav = useNavigate();
  return (
    <button aria-label="返回" className="link" style={{ width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => (to ? nav(to) : nav(-1))}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
    </button>
  );
}

// 電腦版的頁面：在手機上打開時改用手機外框
export function DeskPage({ sub, title, actions, children }) {
  const mobile = useIsMobile();
  if (mobile) {
    return (
      <MobileShell title={title} sub={sub} left={<BackButton />}>
        {actions && <div className="row wrap">{actions}</div>}
        {children}
      </MobileShell>
    );
  }
  return (
    <DesktopShell>
      <div className="d-head">
        <div><div className="sub">{sub}</div><h1>{title}</h1></div>
        {actions && <div className="row wrap">{actions}</div>}
      </div>
      {children}
    </DesktopShell>
  );
}

// 電腦版外框：左側選單
export function DesktopShell({ children }) {
  const { pid, cfg } = useProject();
  const nav = useNavigate();
  const [projects, setProjects] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [me, setMe] = useState('');
  const [openIssues, setOpenIssues] = useState(0);
  useEffect(() => {
    supabase.from('projects').select('id,name').order('created_at').then(({ data }) => setProjects(data || []));
    supabase.rpc('is_app_admin').then(({ data }) => setIsAdmin(!!data));
    supabase.auth.getUser().then(({ data }) => setMe(data.user?.user_metadata?.username || data.user?.email || ''));
  }, []);
  useEffect(() => {
    supabase.from('entries').select('id', { count: 'exact', head: true }).eq('project_id', pid).eq('kind', 'issue').neq('issue_status', 'done')
      .then(({ count }) => setOpenIssues(count || 0));
  }, [pid]);
  const groups = [
    ['記錄', [['daily', '每日日誌'], ['issues', '缺失追蹤'], ['materials', '物料']]],
    ['彙整', [['progress', '進度表'], ['weekly', '週報']]],
    ['設定', [['settings', '案場設定']]]
  ];
  const link = (k, label) => (
    <NavLink key={k} to={`/p/${pid}/${k}`} className={({ isActive }) => (isActive ? 'on' : '')}>
      {label}{k === 'issues' && openIssues > 0 && <span className="badge" aria-label={`${openIssues} 項未改善`}>{openIssues}</span>}
    </NavLink>
  );
  return (
    <div className="d-shell">
      <nav className="d-nav">
        <div className="brand"><i aria-hidden="true" />工地日誌</div>
        <select aria-label="切換案場" value={pid} onChange={(e) => (e.target.value === '__new' ? nav('/projects') : nav(`/p/${e.target.value}/daily`))}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          {!projects.length && cfg?.project && <option value={pid}>{cfg.project.name}</option>}
          <option value="__new">＋ 其他案場／新增</option>
        </select>
        {groups.map(([g, items]) => (
          <div key={g} style={{ display: 'contents' }}>
            <div className="grp">{g}</div>
            {items.map(([k, label]) => link(k, label))}
            {g === '設定' && isAdmin && link('admin', '帳號管理')}
          </div>
        ))}
        <div className="spacer" />
        <div className="me"><span>{me}</span><a href="#" onClick={(e) => { e.preventDefault(); supabase.auth.signOut(); }}>登出</a></div>
      </nav>
      <main className="d-main">{children}</main>
    </div>
  );
}
