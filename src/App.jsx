import { useEffect, useState } from 'react';
import { HashRouter, Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom';
import { configured, supabase } from './lib/supabase';
import { ProjectCtx, useProjectConfig } from './lib/data';
import { flush } from './lib/offline';
import { useIsMobile } from './components/Shell';
import Login from './pages/Login';
import Projects from './pages/Projects';
import Patrol from './pages/Patrol';
import RecordForm from './pages/RecordForm';
import MaterialIn from './pages/MaterialIn';
import Daily from './pages/Daily';
import DailyReport from './pages/DailyReport';
import WeeklyReport from './pages/WeeklyReport';
import Issues from './pages/Issues';
import Materials from './pages/Materials';
import Progress from './pages/Progress';
import Settings from './pages/Settings';
import Admin from './pages/Admin';
import Join from './pages/Join';
import Photos from './pages/Photos';
import More from './pages/More';
import IssuesPrint from './pages/IssuesPrint';
import Inspections from './pages/Inspections';

function ProjectLayout() {
  const { pid } = useParams();
  const { cfg, reload, error } = useProjectConfig(pid);
  useEffect(() => { localStorage.setItem('last-project', pid); }, [pid]);
  if (!cfg) return <div className="spinner">{error ? `讀取失敗：${error}` : '讀取中…'}</div>;
  return (
    <ProjectCtx.Provider value={{ pid, cfg, reload }}>
      <Outlet />
    </ProjectCtx.Provider>
  );
}

function Home() {
  const mobile = useIsMobile();
  return <Navigate to={mobile ? 'patrol' : 'daily'} replace />;
}

export default function App() {
  const [session, setSession] = useState(undefined);

  useEffect(() => {
    const m = window.location.hash.match(/^#\/join\/([\w-]+)/);
    if (m) localStorage.setItem('pending-join', m[1]);
  }, []);

  useEffect(() => {
    if (!session) return;
    const t = localStorage.getItem('pending-join');
    if (t && !window.location.hash.startsWith('#/join/')) window.location.hash = `#/join/${t}`;
  }, [session]);

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    flush();
    return () => data.subscription.unsubscribe();
  }, []);

  if (!configured) {
    return (
      <div className="m-shell"><div className="m-body">
        <div className="error">還沒設定 Supabase。請把 .env.example 複製成 .env，填入專案網址和金鑰後重新啟動。</div>
      </div></div>
    );
  }
  if (session === undefined) return <div className="spinner">讀取中…</div>;

  return (
    <HashRouter>
      {!session ? (
        <Routes><Route path="*" element={<Login />} /></Routes>
      ) : (
        <Routes>
          <Route path="/projects" element={<Projects />} />
          <Route path="/join/:token" element={<Join />} />
          <Route path="/p/:pid" element={<ProjectLayout />}>
            <Route index element={<Home />} />
            <Route path="patrol" element={<Patrol />} />
            <Route path="patrol/:date" element={<Patrol />} />
            <Route path="record/new" element={<RecordForm />} />
            <Route path="record/:id" element={<RecordForm />} />
            <Route path="material-in" element={<MaterialIn />} />
            <Route path="daily" element={<Daily />} />
            <Route path="daily/:date" element={<Daily />} />
            <Route path="report/daily/:date" element={<DailyReport />} />
            <Route path="weekly" element={<WeeklyReport />} />
            <Route path="weekly/:date" element={<WeeklyReport />} />
            <Route path="issues" element={<Issues />} />
            <Route path="materials" element={<Materials />} />
            <Route path="progress" element={<Progress />} />
            <Route path="settings" element={<Settings />} />
            <Route path="admin" element={<Admin />} />
            <Route path="photos" element={<Photos />} />
            <Route path="more" element={<More />} />
            <Route path="issues/print" element={<IssuesPrint />} />
            <Route path="inspections" element={<Inspections />} />
          </Route>
          <Route path="*" element={<Projects autoOpen />} />
        </Routes>
      )}
    </HashRouter>
  );
}
